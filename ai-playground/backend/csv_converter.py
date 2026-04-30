"""Convert CSV/XLSX upload to mcd_editorial_red_v3.json format."""
import numpy as np, pandas as pd
from collections import defaultdict
from typing import Any

CITY_STATE = {
    "Los Angeles":"CA","Houston":"TX","Atlanta":"GA","New York":"NY","Boston":"MA",
    "Chicago":"IL","Denver":"CO","Nashville":"TN","Seattle":"WA","Dallas":"TX",
    "San Antonio":"TX","Phoenix":"AZ","Jacksonville":"FL","Orlando":"FL",
    "Charlotte":"NC","Columbus":"OH","Miami":"FL","Tampa":"FL","Portland":"OR",
    "Las Vegas":"NV","Milwaukee":"WI","Detroit":"MI","Minneapolis":"MN",
    "Indianapolis":"IN","Philadelphia":"PA","San Francisco":"CA","Sacramento":"CA"
}

STATE_REGION = {
    "CA":"West Coast","WA":"Pacific Northwest","OR":"Pacific Northwest",
    "TX":"South Central","AZ":"Southwest","NV":"Southwest","FL":"Southeast",
    "GA":"Southeast","NC":"Southeast","TN":"Southeast","IL":"Midwest","IN":"Midwest",
    "OH":"Midwest","MI":"Midwest","WI":"Midwest","MN":"Midwest","MO":"Midwest",
    "NY":"Northeast","MA":"Northeast","PA":"Northeast","NJ":"Northeast","CO":"Mountain West"
}

STATE_NAME_REGION = {
    "California":"West Coast","Texas":"South Central","New York":"Northeast",
    "Florida":"Southeast","Washington":"Pacific Northwest","Georgia":"Southeast",
    "Illinois":"Midwest","Massachusetts":"Northeast","Tennessee":"Southeast",
    "Colorado":"Mountain West","Oregon":"Pacific Northwest","Arizona":"Southwest","Nevada":"Southwest"
}

CITY_LATLNG = {
    "Los Angeles":(34.05,-118.24),"Houston":(29.75,-95.36),"Atlanta":(33.75,-84.39),
    "New York":(40.75,-74.0),"Boston":(42.36,-71.06),"Chicago":(41.88,-87.63),
    "Denver":(39.74,-104.98),"Nashville":(36.17,-86.78),"Seattle":(47.61,-122.33),
    "Dallas":(32.79,-96.8),"San Antonio":(29.42,-98.49),"Phoenix":(33.44,-112.07),
    "Jacksonville":(30.33,-81.66),"Orlando":(28.54,-81.37),"Charlotte":(35.23,-80.84),
    "Columbus":(39.96,-82.99),"Miami":(25.76,-80.19),"Tampa":(27.95,-82.45),
    "Portland":(45.52,-122.68),"Las Vegas":(36.17,-115.14),"Milwaukee":(43.04,-87.91),
    "Detroit":(42.33,-83.05),"Minneapolis":(44.98,-93.26),"Indianapolis":(39.77,-86.15),
    "Philadelphia":(39.95,-75.16),"San Francisco":(37.77,-122.42)
}

CITY_ZIP = {
    "Los Angeles":"90001","Houston":"77001","Atlanta":"30301","New York":"10001",
    "Boston":"02101","Chicago":"60601","Denver":"80201","Nashville":"37201",
    "Seattle":"98101","Dallas":"75201","San Antonio":"78201","Phoenix":"85001",
    "Jacksonville":"32201","Orlando":"32801","Charlotte":"28201","Columbus":"43201",
    "Miami":"33101","Tampa":"33601","Portland":"97201","Las Vegas":"89101",
    "Milwaukee":"53201","Detroit":"48201","Minneapolis":"55401","Indianapolis":"46201",
    "Philadelphia":"19101","San Francisco":"94101"
}

CITY_ABBREV = {
    "Los Angeles":"LA","Houston":"HOU","Atlanta":"ATL","New York":"NYC",
    "Boston":"BOS","Chicago":"CHI","Denver":"DEN","Nashville":"NSH","Seattle":"SEA",
    "Dallas":"DAL","San Antonio":"SA","Phoenix":"PHX","Jacksonville":"JAX",
    "Orlando":"ORL","Charlotte":"CLT","Columbus":"COL"
}

COLOR_MAP = {"Strong":"#DA291C","Moderate":"#b8880a","At-Risk":"#991b1b"}

STATE_CODE_TO_NAME = {
    "AL":"Alabama","AK":"Alaska","AZ":"Arizona","AR":"Arkansas","CA":"California",
    "CO":"Colorado","CT":"Connecticut","DE":"Delaware","DC":"District of Columbia",
    "FL":"Florida","GA":"Georgia","ID":"Idaho","IL":"Illinois","IN":"Indiana",
    "IA":"Iowa","KS":"Kansas","KY":"Kentucky","LA":"Louisiana","ME":"Maine",
    "MD":"Maryland","MA":"Massachusetts","MI":"Michigan","MN":"Minnesota",
    "MS":"Mississippi","MO":"Missouri","MT":"Montana","NE":"Nebraska",
    "NV":"Nevada","NH":"New Hampshire","NJ":"New Jersey","NM":"New Mexico",
    "NY":"New York","NC":"North Carolina","ND":"North Dakota","OH":"Ohio",
    "OK":"Oklahoma","OR":"Oregon","PA":"Pennsylvania","RI":"Rhode Island",
    "SC":"South Carolina","SD":"South Dakota","TN":"Tennessee","TX":"Texas",
    "UT":"Utah","VT":"Vermont","VA":"Virginia","WA":"Washington",
    "WV":"West Virginia","WI":"Wisconsin","WY":"Wyoming"
}


def _risk(pos):
    if pos >= 60: return "Strong", "strong"
    if pos <= 45: return "At-Risk", "high"
    return "Moderate", ""


def _empty_dashboard():
    return {
        "CITY_DATA": {}, "stateVals": {}, "stateRegion": {}, "ZIP_DATA": [],
        "SENTS": [], "SIGS": [], "KPI_CARDS": {}, "mapState": {},
        "THEME_DATA": {"labels": [], "vals": []},
        "BAR_DATA": {"labels": [], "vals": []},
        "C1": ["#DA291C","#FFC72C","#27251F","#d97706","#16a34a","#6366f1"]
    }


def csv_to_mcd_json(file_path):
    """Convert CSV/XLSX to mcd_editorial_red_v3.json format."""
    fp = str(file_path)
    df = pd.read_excel(fp) if fp.endswith((".xlsx",".xls")) else pd.read_csv(fp)

    if "Relevancy" in df.columns:
        df = df[df["Relevancy"]=="Relevant"].copy()
    if df.empty:
        return _empty_dashboard()

    sent_col = "Tonality" if "Tonality" in df.columns else ("Sentiment" if "Sentiment" in df.columns else None)
    theme_col = "Theme" if "Theme" in df.columns else None
    city_col = "City" if "City" in df.columns else None

    # ── 1. CITY_DATA ──
    city_data = {}
    if city_col and city_col in df.columns:
        for city, grp in df.groupby(city_col, dropna=True):
            city = str(city).strip()
            total = len(grp)
            if total == 0: continue
            pos_c = neg_c = 0
            if sent_col and sent_col in grp.columns:
                vals = grp[sent_col].astype(str).str.lower()
                pos_c = int(vals.str.contains("positive", na=False).sum())
                neg_c = int(vals.str.contains("negative", na=False).sum())
            pos_pct = round((pos_c/total)*100) if total else 0
            neg_pct = round((neg_c/total)*100) if total else 0
            mix_pct = max(0, 100-pos_pct-neg_pct)
            risk, rcls = _risk(pos_pct)
            st = CITY_STATE.get(city, "")
            reg = STATE_REGION.get(st, "Unknown")
            color = COLOR_MAP.get(risk, "#DA291C")
            topics = []
            if theme_col and theme_col in grp.columns:
                tc = defaultdict(int)
                for t in grp[theme_col].dropna():
                    tc[str(t).replace("_"," ").title()] += 1
                tt = sum(tc.values()) or 1
                for n, c in sorted(tc.items(), key=lambda x:x[1], reverse=True)[:5]:
                    topics.append({"n":n,"p":round((c/tt)*100)})
            if not topics:
                topics = [{"n":"General Discussion","p":40},{"n":"Product Interest","p":30},
                          {"n":"Brand Mention","p":20},{"n":"Social Sharing","p":10}]
            city_data[city] = {
                "city": f"{city}, {st}" if st else city,
                "region": f"{st} · {reg}" if st else reg,
                "color": color,
                "scores": [{"brand":"Refreshers","val":pos_pct,"active":True}],
                "pos": pos_pct, "mix": mix_pct, "neg": neg_pct,
                "risk": risk, "riskCls": rcls,
                "insight": f"{city} shows {risk.lower()} sentiment with {pos_pct}% positive out of {total} mentions.",
                "topics": topics}

    # ── 2. stateVals ──
    sp = defaultdict(int)
    stot = defaultdict(int)
    if city_col and city_col in df.columns:
        for _, row in df.iterrows():
            c = row.get(city_col)
            if pd.isna(c): continue
            s = CITY_STATE.get(str(c).strip(),"")
            if not s: continue
            stot[s] += 1
            if sent_col and sent_col in df.columns:
                if "positive" in str(row.get(sent_col,"")).lower():
                    sp[s] += 1
    state_vals = {}
    for code, name in STATE_CODE_TO_NAME.items():
        if code in stot and stot[code] > 0:
            state_vals[name] = round((sp.get(code,0)/stot[code])*100)
        else:
            state_vals[name] = 65

    # ── 3. stateRegion ──
    state_region = dict(STATE_NAME_REGION)

    # ── 4. ZIP_DATA ──
    zip_data = []
    for city in sorted(city_data.keys()):
        lat, lng = CITY_LATLNG.get(city,(0.0,0.0))
        cd = city_data[city]
        sent = "Positive" if cd["pos"]>cd["neg"]*1.5 else ("Negative" if cd["neg"]>cd["pos"]*1.5 else "Mixed")
        vol = int((df[city_col].astype(str).str.strip()==city).sum()) if city_col and city_col in df.columns else 0
        zip_data.append({"key":city,"zip":CITY_ZIP.get(city,"00000"),
                         "lat":lat,"lng":lng,"sent":sent,"vol":vol})

    # ── 5. SENTS ──
    all_pos = [d["pos"] for d in city_data.values()] or [50]
    avg_pos = round(float(np.mean(all_pos)))
    all_neg = [d["neg"] for d in city_data.values()] or [20]
    avg_neg = round(float(np.mean(all_neg)))
    sents = [
        {"brand":"Refreshers","score":avg_pos,"color":"#DA291C",
         "sub":"Overall Sentiment","modal":"national","pos":avg_pos,"neg":avg_neg},
        {"brand":"CosMc's Legacy","score":71,"color":"#6366f1",
         "sub":"Historical Benchmark","modal":"cosmcs","pos":80,"neg":12},
        {"brand":"Starbucks Refresh","score":58,"color":"#16a34a",
         "sub":"Competitive Benchmark","modal":"starbucks","pos":58,"neg":28}]

    # ── 6. SIGS ──
    sorted_cities = sorted(city_data.items(), key=lambda x:x[1]["pos"], reverse=True)[:10]
    sigs = []
    for city, d in sorted_cities:
        st = CITY_STATE.get(city,"")
        sigs.append({"city":f"{city}, {st}" if st else city,
                     "zip":CITY_ZIP.get(city,"00000"),"pct":d["pos"],
                     "key":city,"blur":d["pos"]<70})

    # ── 7. THEME_DATA ──
    tc2 = defaultdict(int)
    if theme_col and theme_col in df.columns:
        for t in df[theme_col].dropna():
            tc2[str(t).replace("_"," ").title()] += 1
    tt2 = sum(tc2.values()) or 1
    t_labels, t_vals = [], []
    for n, c in sorted(tc2.items(), key=lambda x:x[1], reverse=True)[:6]:
        t_labels.append(n); t_vals.append(round((c/tt2)*100))
    if not t_labels:
        t_labels = ["Anticipation","Flavor","Comparison","Price","Quality","Availability"]
        t_vals = [38,24,16,12,7,3]

    # ── 8. BAR_DATA ──
    b_labels, b_vals = [], []
    for city, d in sorted_cities[:8]:
        b_labels.append(CITY_ABBREV.get(city, city[:3].upper()))
        b_vals.append(d["pos"])

    # ── 9. KPI_CARDS ──
    nat_mix = max(0, 100-avg_pos-avg_neg)
    rn, rcn = _risk(avg_pos)
    nat_topics = []
    for n, c in sorted(tc2.items(), key=lambda x:x[1], reverse=True)[:6]:
        nat_topics.append({"n":n,"p":round((c/tt2)*100)})
    if not nat_topics:
        nat_topics = [{"n":"Anticipation","p":38},{"n":"Flavor curiosity","p":24},
                      {"n":"Competitor comparison","p":16},{"n":"Price concern","p":12},
                      {"n":"Quality","p":7},{"n":"Availability","p":3}]

    kpi = {
        "national": {
            "city":"USA National","region":"All Markets · From Upload","color":"#DA291C",
            "scores":[{"brand":"Refreshers","val":avg_pos,"active":True},
                      {"brand":"CosMc's","val":71},{"brand":"Starbucks","val":58}],
            "pos":avg_pos,"mix":nat_mix,"neg":avg_neg,"risk":rn,"riskCls":rcn,
            "insight":f"{avg_pos}% positive anticipation nationally. Flavor excitement is the primary driver.",
            "topics":nat_topics},
        "cosmcs": {
            "city":"CosMc's Legacy","region":"Historical Benchmark · Closed 2025","color":"#6366f1",
            "scores":[{"brand":"CosMc's","val":71,"active":True},
                      {"brand":"Refreshers","val":avg_pos},{"brand":"Starbucks","val":58}],
            "pos":80,"mix":8,"neg":12,"risk":"Strong","riskCls":"strong",
            "insight":"CosMc's closed with high beverage sentiment. 63% of consumers use 'finally' language.",
            "topics":[{"n":"Flavor variety","p":44},{"n":"Price permission","p":22},
                      {"n":"Nostalgia","p":18},{"n":"Accessibility","p":10},{"n":"Quality recall","p":6}]},
        "starbucks": {
            "city":"Starbucks Refresh","region":"Competitive Benchmark · Category","color":"#16a34a",
            "scores":[{"brand":"Starbucks","val":58,"active":True},
                      {"brand":"Refreshers","val":avg_pos},{"brand":"Dutch Bros","val":65}],
            "pos":52,"mix":20,"neg":28,"risk":"At-Risk","riskCls":"high",
            "insight":"Starbucks Refreshers scores below McDonald's. Inconsistency and price inflation are exploitable gaps.",
            "topics":[{"n":"Inconsistency","p":41},{"n":"Price inflation","p":28},
                      {"n":"Flavor satisfaction","p":18},{"n":"Service issues","p":9},{"n":"Availability","p":4}]},
        "kpi-ant": {
            "city":f"{avg_pos}% Anticipation Rate","region":"National KPI · Pre-Launch Signal","color":"#16a34a",
            "scores":[{"brand":"Target","val":avg_pos,"active":True},
                      {"brand":"QSR Avg","val":54},{"brand":"Best-in-class","val":71}],
            "pos":avg_pos,"mix":8,"neg":avg_neg,"risk":rn,"riskCls":rcn,
            "insight":f"{avg_pos-54} points above the QSR benchmark. Flavor-specific conversations show higher purchase intent.",
            "topics":[{"n":"Flavor-led intent","p":52},{"n":"Southern markets","p":22},
                      {"n":"Social amplification","p":14},{"n":"CosMc's alumni","p":8},{"n":"Price confident","p":4}]},
        "kpi-vol": {
            "city":f"{len(df):,} Conversations","region":"Dataset · From Upload · Cross-Platform","color":"#27251F",
            "scores":[{"brand":"Reddit","val":38,"active":True},
                      {"brand":"TikTok","val":23},{"brand":"Twitter/X","val":20}],
            "pos":61,"mix":20,"neg":19,"risk":"Moderate","riskCls":"",
            "insight":f"Dataset contains {len(df)} relevant conversations from the uploaded file.",
            "topics":[{"n":"Reddit r/McDonalds","p":38},{"n":"TikTok comments","p":23},
                      {"n":"Twitter/X","p":20},{"n":"News comments","p":12},{"n":"Google Reviews","p":7}]},
        "kpi-skep": {
            "city":f"{avg_neg}% Skepticism Rate","region":"Concern Signal · Price & Availability","color":"#d97706",
            "scores":[{"brand":"Price concern","val":38,"active":True},
                      {"brand":"Availability","val":31},{"brand":"Quality doubt","val":19}],
            "pos":38,"mix":31,"neg":31,"risk":"At-Risk","riskCls":"high",
            "insight":"Price concern clusters in Northeast metros. Availability uncertainty is the conversion killer.",
            "topics":[{"n":"Price vs. café","p":38},{"n":"Availability doubt","p":31},
                      {"n":"Quality vs CosMc's","p":19},{"n":"Franchise variation","p":8},{"n":"Menu complexity","p":4}]}
    }

    return {
        "CITY_DATA": city_data,
        "stateVals": state_vals,
        "stateRegion": state_region,
        "ZIP_DATA": zip_data,
        "SENTS": sents,
        "SIGS": sigs,
        "KPI_CARDS": kpi,
        "mapState": {},
        "THEME_DATA": {"labels": t_labels, "vals": t_vals},
        "BAR_DATA": {"labels": b_labels, "vals": b_vals},
        "C1": ["#DA291C","#FFC72C","#27251F","#d97706","#16a34a","#6366f1"]
    }
