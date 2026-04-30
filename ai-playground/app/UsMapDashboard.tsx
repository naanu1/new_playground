"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { feature } from "topojson-client";

type Score = { brand: string; val: number; active?: boolean };
type Topic = { n: string; p: number };
type ModalData = {
  city: string;
  region: string;
  color: string;
  scores: Score[];
  pos: number;
  mix: number;
  neg: number;
  risk: string;
  riskCls?: string;
  insight: string;
  topics: Topic[];
};
type ZipDatum = { key: string; zip: string; lat: number; lng: number; sent: string; vol: number };

export type DashboardData = {
  CITY_DATA: Record<string, ModalData>;
  stateVals: Record<string, number>;
  stateRegion: Record<string, string>;
  ZIP_DATA: ZipDatum[];
  SENTS: Array<{ brand: string; score: number; color: string; sub: string; modal: string; pos: number; neg: number }>;
  SIGS: Array<{ city: string; zip: string; pct: number; key: string; blur?: boolean }>;
  KPI_CARDS: Record<string, ModalData>;
  THEME_DATA: { labels: string[]; vals: number[] };
  BAR_DATA: { labels: string[]; vals: number[] };
  C1: string[];
};

type Tooltip = { x: number; y: number; data: ModalData } | null;

function dotColor(sent: string) {
  if (sent === "Positive") return "#16a34a";
  if (sent === "Negative") return "#DA291C";
  return "#d97706";
}

function stateColor(value: number) {
  if (value >= 70) return "rgba(22,163,74,0.18)";
  if (value >= 60) return "rgba(245,158,11,0.15)";
  return "rgba(218,41,28,0.15)";
}

export default function UsMapDashboard({ data, compact = false }: { data: DashboardData; compact?: boolean }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<d3.Selection<SVGSVGElement, unknown, null, undefined> | null>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [filter, setFilter] = useState("All");
  const [tooltip, setTooltip] = useState<Tooltip>(null);
  const [activeModal, setActiveModal] = useState<ModalData | null>(null);

  const openModal = useCallback((key: string) => setActiveModal(resolveModal(data, key)), [data]);
  const donut = useMemo(() => conic(data.THEME_DATA.vals, data.C1), [data]);

  useEffect(() => {
    const container = mapRef.current;
    if (!container) return;
    container.innerHTML = "";
    const width = container.clientWidth || 720;
    const height = container.clientHeight || 430;
    const svg = d3.select(container).append("svg").attr("width", "100%").attr("height", "100%").attr("viewBox", `0 0 ${width} ${height}`);
    const group = svg.append("g");
    const projection = d3.geoAlbersUsa().scale(width * 1.28).translate([width / 2, height / 2]);
    const path = d3.geoPath(projection);
    const zoom = d3.zoom<SVGSVGElement, unknown>().scaleExtent([0.7, 8]).on("zoom", (event) => group.attr("transform", event.transform));
    svg.call(zoom);
    svgRef.current = svg;
    zoomRef.current = zoom;

    fetch("/states-10m.json")
      .then((res) => res.json())
      .then((us) => {
        const states = feature(us, us.objects.states) as unknown as { features: Array<{ properties: { name: string } }> };
        group
          .selectAll(".state-path")
          .data(states.features)
          .join("path")
          .attr("class", "state-path")
          .attr("d", path as never)
          .attr("fill", (d) => stateColor(data.stateVals[d.properties.name] || 60))
          .attr("stroke", "#fff")
          .attr("stroke-width", 0.8)
          .on("mousemove", (event, d) => setTooltipAt(event, container, resolveModal(data, d.properties.name), setTooltip))
          .on("mouseleave", () => setTooltip(null))
          .on("click", (_event, d) => openModal(d.properties.name));

        drawDots(group, projection, container, data, filter, setTooltip, openModal);
      });

    return () => {
      container.innerHTML = "";
    };
  }, [data, filter, openModal]);

  function zoomBy(value: number) {
    if (svgRef.current && zoomRef.current) svgRef.current.call(zoomRef.current.scaleBy, value);
  }

  function resetZoom() {
    if (svgRef.current && zoomRef.current) svgRef.current.call(zoomRef.current.transform, d3.zoomIdentity);
  }

  return (
    <div className={`dash-root ${compact ? "dash-compact" : ""}`}>
      <div className="theme t1 on">
        <section className="t-hero">
          <div className="t-hero-bg" />
          <div className="t-hero-grad" />
          <div className="t-hero-redline" />
          <div className="t-hero-sample">SAMPLE</div>
          <div className="t-hero-badge">Refreshers &middot; Jan-Apr 2026</div>
          <div className="t-hero-logo">
            <div className="t-hero-logo-icon"><GoldenArches /></div>
          </div>
          <div className="t-hero-content">
            <div className="t-hero-eye">USA Regional Consumer Intelligence</div>
            <div className="t-hero-h1">McDonald&apos;s <em>Refreshers</em></div>
            <div className="t-hero-h2">Beverage Launch Initiative &middot; USA Market &middot; Jan-Apr 2026</div>
            <div className="t-hero-kpis">
              <HeroKpi value="68%" label="Positive Anticipation" tone="g" />
              <HeroKpi value="1,000" label="Conversations Sampled" />
              <HeroKpi value="24%" label="Skepticism Rate" tone="y" />
              <HeroKpi value="62" label="Sentiment Index" tone="g" />
            </div>
          </div>
        </section>

        <div className="t-kpibar">
          <Kpi value="68%" label="Positive Anticipation" detail="+14pts vs QSR avg" color="#16a34a" onClick={() => openModal("kpi-ant")} />
          <Kpi value="1,000" label="Conversations Sampled" detail="Jan-Apr 2026" color="#888" onClick={() => openModal("kpi-vol")} />
          <Kpi value="24%" label="Skepticism Rate" detail="Price vs. value" color="#d97706" onClick={() => openModal("kpi-skep")} />
          <Kpi value="62" label="Sentiment Index" detail="3-year McD high" color="#16a34a" onClick={() => openModal("national")} />
        </div>

        <div className="layout">
          <aside className="left-col">
            <div className="sec-lbl">Sentiment Benchmarks</div>
            {data.SENTS.map((sent, index) => (
              <button key={sent.modal} className={`sc-row ${index === 0 ? "on" : ""}`} onClick={() => openModal(sent.modal)}>
                <span className="sc-info">
                  <span className="brand" style={{ color: sent.color }}>{sent.brand}</span>
                  <span className="score">{sent.score}</span>
                  <span className="sub">{sent.sub}</span>
                </span>
                <DonutMini pos={sent.pos} neg={sent.neg} />
              </button>
            ))}

            <div className="sec-lbl">High-Intent Zip Signals</div>
            {data.SIGS.map((sig) => (
              <button key={sig.zip} className={`sig ${sig.blur ? "bl" : ""}`} disabled={sig.blur} onClick={() => openModal(sig.key)}>
                <span className="sig-l"><i style={{ background: sig.pct >= 70 ? "#DA291C" : sig.pct >= 60 ? "#d97706" : "#aaa" }} /> <span><b>{sig.city.split(",")[0]}</b><small>{sig.zip}</small></span></span>
                <span className="sig-r"><span className="sig-pct">{sig.pct}%</span><span className={`stag ${sig.pct >= 70 ? "hi" : sig.pct >= 60 ? "md" : "lo"}`}>{sig.pct >= 70 ? "HIGH" : sig.pct >= 60 ? "MED" : "LOW"}</span></span>
              </button>
            ))}
          </aside>

          <section className="map-col">
            <div className="map-wrap">
              <div ref={mapRef} className="map-div" />
              {tooltip && <MapTooltip tooltip={tooltip} />}
              <div className="map-zoom">
                <button onClick={() => zoomBy(1.35)}>+</button>
                <button onClick={() => zoomBy(0.75)}>-</button>
                <button onClick={resetZoom}>R</button>
              </div>
              <div className="map-leg">
                <span><i className="ld green" /> Strong</span><span className="lx" /><span><i className="ld amber" /> Moderate</span><span className="lx" /><span><i className="ld red" /> At-Risk</span>
              </div>
            </div>
          </section>

          <aside className="right-col">
            <div className="sec-lbl">Zip Sentiment Filter</div>
            <div className="fpills">
              {["All", "Positive", "Mixed", "Negative"].map((item) => <button key={item} className={`fp ${filter === item ? "on" : ""}`} onClick={() => setFilter(item)}>{item}</button>)}
            </div>
            <div className="sec-lbl">National KPIs</div>
            <button className="kc" onClick={() => openModal("kpi-ant")}><span className="kv">68%</span><span className="kl">Positive Anticipation</span><span className="kd">Launch signal strength</span></button>
            <button className="kc" onClick={() => openModal("kpi-vol")}><span className="kv">1,000</span><span className="kl">Conversations Sampled</span><span className="kd">Cross-platform dataset</span></button>
            <button className="kc" onClick={() => openModal("kpi-skep")}><span className="kv amber">24%</span><span className="kl">Skepticism Rate</span><span className="kd">Price and availability concern</span></button>
            <div className="cw">
              <div className="ct">Conversation Themes</div>
              <div className="ch-leg">{data.THEME_DATA.labels.map((label, i) => <span key={label}><i style={{ background: data.C1[i] }} />{label} {data.THEME_DATA.vals[i]}%</span>)}</div>
              <div className="big-donut" style={{ background: donut }}><span>Theme Mix</span></div>
            </div>
            <div className="cw">
              <div className="ct">Top Market Index</div>
              <div className="bar-chart">{data.BAR_DATA.labels.map((label, i) => <div key={label}><span style={{ height: `${Math.max(14, data.BAR_DATA.vals[i] - 44) * 2}px` }} /><small>{label}</small></div>)}</div>
            </div>
          </aside>
        </div>
      </div>

      {activeModal && <InsightModal data={activeModal} onClose={() => setActiveModal(null)} />}
    </div>
  );
}

function drawDots(
  group: d3.Selection<SVGGElement, unknown, null, undefined>,
  projection: d3.GeoProjection,
  container: HTMLDivElement,
  data: DashboardData,
  filter: string,
  setTooltip: (tooltip: Tooltip) => void,
  openModal: (key: string) => void,
) {
  data.ZIP_DATA.filter((d) => filter === "All" || d.sent === filter).forEach((dot) => {
    const point = projection([dot.lng, dot.lat]);
    if (!point) return;
    const radius = Math.max(5, Math.min(11, 3 + dot.vol * 0.18));
    const node = group.append("g").attr("class", "zdot").style("cursor", "pointer");
    node.append("circle").attr("cx", point[0]).attr("cy", point[1]).attr("r", radius + 4).attr("fill", dotColor(dot.sent)).attr("opacity", 0.15);
    node.append("circle").attr("cx", point[0]).attr("cy", point[1]).attr("r", radius).attr("fill", dotColor(dot.sent)).attr("stroke", "#fff").attr("stroke-width", 1.5).attr("opacity", 0.92);
    node.on("mousemove", (event) => setTooltipAt(event, container, resolveModal(data, dot.key), setTooltip)).on("mouseleave", () => setTooltip(null)).on("click", () => openModal(dot.key));
  });
}

function resolveModal(data: DashboardData, key: string): ModalData {
  const exact = data.CITY_DATA[key] || data.KPI_CARDS[key];
  if (exact) return exact;
  const value = data.stateVals[key] || 60;
  const pos = Math.round(value * 0.85);
  return {
    city: key,
    region: `${data.stateRegion[key] || ""} - State Overview`,
    color: value >= 70 ? "#DA291C" : value >= 60 ? "#b8880a" : "#991b1b",
    scores: [{ brand: "Refreshers", val: value, active: true }, { brand: "Category", val: Math.round(value * 0.93) }, { brand: "National", val: 62 }],
    pos,
    mix: 12,
    neg: 100 - pos - 12,
    risk: value >= 70 ? "Strong" : value >= 60 ? "Moderate" : "At-Risk",
    riskCls: value >= 70 ? "strong" : value >= 60 ? "" : "high",
    insight: `${key} posts ${value}% positive anticipation for Refreshers. ${value >= 70 ? "This market is primed for a strong launch." : "Monitor price sensitivity and availability concerns in this region."}`,
    topics: [{ n: "Flavor anticipation", p: 38 }, { n: "Pricing concern", p: value >= 65 ? 12 : 28 }, { n: "Availability", p: 18 }, { n: "Brand enthusiasm", p: value >= 70 ? 28 : 14 }, { n: "Competitor compare", p: value >= 65 ? 4 : 12 }],
  };
}

function setTooltipAt(event: MouseEvent, container: HTMLDivElement, modalData: ModalData, setTooltip: (tooltip: Tooltip) => void) {
  const rect = container.getBoundingClientRect();
  let x = event.clientX - rect.left + 16;
  let y = event.clientY - rect.top - 30;
  if (x + 230 > rect.width) x -= 260;
  if (y < 0) y = 10;
  setTooltip({ x, y, data: modalData });
}

function InsightModal({ data, onClose }: { data: ModalData; onClose: () => void }) {
  return (
    <div className="dash-modal-ov on" onMouseDown={onClose}>
      <div className="modal-box" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mod-head" style={{ background: data.color }}>
          <button className="mod-close" onClick={onClose}>x</button>
          <div className="mod-city">{data.city}</div>
          <div className="mod-region">{data.region}</div>
          <div className="mod-score-lbl">NET SENTIMENT SCORE</div>
          <div className="mod-score-row">{data.scores.map((score) => <ScoreBox key={score.brand} score={score} />)}</div>
        </div>
        <div className="mod-body">
          <div className="mod-section-lbl"><span>{data.city.toUpperCase().split(",")[0]} SENTIMENT SPLIT</span><Risk data={data} /></div>
          <Split data={data} />
          <div className="mod-insight-box">{data.insight}</div>
          <div className="mod-divider" />
          <div className="mod-section-lbl">TOP TOPICS</div>
          {data.topics.map((topic) => <TopicRow key={topic.n} topic={topic} max={data.topics[0]?.p || 1} />)}
        </div>
      </div>
    </div>
  );
}

function MapTooltip({ tooltip }: { tooltip: NonNullable<Tooltip> }) {
  const d = tooltip.data;
  return (
    <div className="mtt" style={{ opacity: 1, left: tooltip.x, top: tooltip.y }}>
      <div className="mtt-head" style={{ background: d.color }}>
        <div className="mtt-city">{d.city}</div>
        <div className="mtt-region">{d.region}</div>
        <div className="mtt-score-row">{d.scores.map((score) => <ScoreBox small key={score.brand} score={score} />)}</div>
      </div>
      <div className="mtt-body">
        <div className="mtt-bar-lbl">SENTIMENT SPLIT</div>
        <Split data={d} mini />
        <span className={`mtt-risk ${d.riskCls || ""}`}>{d.risk}</span>
      </div>
    </div>
  );
}

function Split({ data, mini = false }: { data: ModalData; mini?: boolean }) {
  return (
    <>
      <div className={mini ? "mtt-bar-wrap" : "split-bar"}><span className={mini ? "mtt-bar-pos" : "split-bar-pos"} style={{ width: `${data.pos}%` }} /><span className={mini ? "mtt-bar-mix" : "split-bar-mix"} style={{ width: `${data.mix}%` }} /><span className={mini ? "mtt-bar-neg" : "split-bar-neg"} style={{ width: `${data.neg}%` }} /></div>
      <div className={mini ? "mtt-bar-nums" : "split-nums"}><span className="pos">{data.pos}% pos</span><span className="mix">{data.mix}% mix</span><span className="neg">{data.neg}% neg</span></div>
    </>
  );
}

function ScoreBox({ score, small = false }: { score: Score; small?: boolean }) {
  return <div className={`${small ? "mtt-sc" : "mod-sc"} ${score.active ? "active-sc" : ""}`}><div className={small ? "mtt-sc-brand" : "mod-sc-brand"}>{score.brand}</div><div className={small ? "mtt-sc-val" : "mod-sc-val"}>{score.val}</div></div>;
}

function Risk({ data }: { data: ModalData }) {
  return <span className={`mod-risk-badge ${data.riskCls === "high" ? "risk-high" : data.riskCls === "strong" ? "risk-strong" : "risk-mid"}`}>{data.risk}</span>;
}

function TopicRow({ topic, max }: { topic: Topic; max: number }) {
  return <div className="topic-row"><div className="topic-name">{topic.n}</div><div className="topic-bar-bg"><div className="topic-bar-fill" style={{ width: `${Math.round((topic.p / max) * 100)}%` }} /></div><div className="topic-pct">{topic.p}%</div></div>;
}

function Kpi({ value, label, detail, color, onClick }: { value: string; label: string; detail: string; color: string; onClick: () => void }) {
  return <button className="tk aup" onClick={onClick}><div className="tkv" style={{ color }}>{value}</div><div className="tkl">{label}</div><div className="tkd" style={{ color }}>{detail}</div></button>;
}

function HeroKpi({ value, label, tone = "" }: { value: string; label: string; tone?: string }) {
  return <div className="t-hkpi"><div className={`t-hkpi-v ${tone}`}>{value}</div><div className="t-hkpi-l">{label}</div></div>;
}

function DonutMini({ pos, neg }: { pos: number; neg: number }) {
  const circ = Math.PI * 2 * 18;
  return <svg width="48" height="48" viewBox="0 0 50 50"><circle cx="25" cy="25" r="18" fill="none" stroke="rgba(0,0,0,0.07)" strokeWidth="4.5" /><circle cx="25" cy="25" r="18" fill="none" stroke="#16a34a" strokeWidth="4.5" strokeDasharray={`${(pos / 100) * circ} ${circ}`} strokeDashoffset={circ * 0.25} strokeLinecap="round" /><circle cx="25" cy="25" r="18" fill="none" stroke="#DA291C" strokeWidth="4.5" strokeDasharray={`${(neg / 100) * circ} ${circ}`} strokeDashoffset={-((pos / 100) * circ - circ * 0.25)} strokeLinecap="round" /></svg>;
}

function conic(values: number[], colors: string[]) {
  let start = 0;
  const stops = values.map((value, i) => {
    const end = start + value;
    const stop = `${colors[i]} ${start}% ${end}%`;
    start = end;
    return stop;
  });
  return `conic-gradient(${stops.join(", ")})`;
}

function GoldenArches() {
  return <svg width="62" height="52" viewBox="0 0 272.7 238.5" aria-label="McDonald's"><path fill="#FFC72C" d="m195.8 17.933c23.3 0 42.2 98.3 42.2 219.7h34c0-130.7-34.3-236.5-76.3-236.5-24 0-45.2 31.7-59.2 81.5-14-49.8-35.2-81.5-59-81.5-42 0-76.2 105.7-76.2 236.4h34c0-121.4 18.7-219.6 42-219.6s42.2 90.8 42.2 202.8h33.8c0-112 19-202.8 42.3-202.8" /></svg>;
}
