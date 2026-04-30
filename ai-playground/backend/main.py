from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import json, os, tempfile

from csv_converter import csv_to_mcd_json

ROOT = Path(__file__).parent
DATA_DIR = ROOT / "data"
DATA_DIR.mkdir(exist_ok=True)
STATE_FILE = DATA_DIR / "state.json"
CHATS_DIR = DATA_DIR / "chats"
CHATS_DIR.mkdir(exist_ok=True)

DEFAULT_STATE: dict[str, Any] = {
    "chats": [
        {
            "id": "launch-room",
            "title": "Refreshers launch room",
            "messages": [
                {
                    "id": "hello",
                    "role": "assistant",
                    "text": "Welcome to the PR and digital media playground. Type @dashboard to render the US Map Template with your JSON file.",
                }
            ],
        }
    ],
    "skills": [],
}


class PlaygroundState(BaseModel):
    chats: list[dict[str, Any]]
    skills: list[dict[str, Any]]


class ChatRequest(BaseModel):
    chat_id: str
    message: str
    provider: str = "openai"
    model: str = ""
    dashboard_json: Optional[dict[str, Any]] = None


app = FastAPI(title="PR Media AI Playground API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def read_state() -> dict[str, Any]:
    if not STATE_FILE.exists():
        STATE_FILE.write_text(json.dumps(DEFAULT_STATE, indent=2), encoding="utf-8")
    return json.loads(STATE_FILE.read_text(encoding="utf-8"))


def write_state(state: dict[str, Any]) -> None:
    STATE_FILE.write_text(json.dumps(state, indent=2, ensure_ascii=False), encoding="utf-8")


def get_chat_data_path(chat_id: str) -> Path:
    return CHATS_DIR / f"{chat_id}.json"


def read_chat_data(chat_id: str) -> Optional[dict[str, Any]]:
    path = get_chat_data_path(chat_id)
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def write_chat_data(chat_id: str, data: dict[str, Any]) -> None:
    path = get_chat_data_path(chat_id)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


@app.get("/state")
def get_state() -> dict[str, Any]:
    return read_state()


@app.post("/state")
def save_state(state: PlaygroundState) -> dict[str, str]:
    write_state(state.model_dump())
    return {"status": "ok"}


@app.get("/chat/{chat_id}/data")
def get_chat_dashboard_data(chat_id: str) -> dict[str, Any]:
    data = read_chat_data(chat_id)
    if data is None:
        raise HTTPException(status_code=404, detail="No dashboard data for this chat")
    return data


@app.post("/chat/{chat_id}/data")
def save_chat_dashboard_data(chat_id: str, data: dict[str, Any]) -> dict[str, str]:
    write_chat_data(chat_id, data)
    return {"status": "ok"}


@app.post("/api/chat")
def chat_endpoint(req: ChatRequest) -> dict[str, Any]:
    provider = req.provider.lower()
    user_message = req.message
    current_json = req.dashboard_json

    if current_json is None:
        current_json = read_chat_data(req.chat_id)

    system_prompt = (
        "You are a PR and digital media analytics assistant. "
        "You help users analyze and modify dashboard data.\n"
    )

    if current_json:
        system_prompt += (
            "The user has a dashboard with the following JSON data:\n"
            f"{json.dumps(current_json, indent=2)}\n\n"
            "When the user asks you to change any data in the dashboard, "
            "you MUST respond with ONLY the complete updated JSON object. "
            "Do NOT include any explanation, markdown, or code fences. "
            "Return ONLY valid JSON that follows the exact same schema. "
            "If the user is just asking a question (not requesting a change), "
            "respond with a plain text answer prefixed with TEXT: "
        )
    else:
        system_prompt += (
            "The user does not currently have a dashboard loaded. "
            "Answer their questions about PR and digital media analytics. "
            "If they ask you to change dashboard data, tell them to first upload a JSON file using @dashboard. "
            "Prefix your response with TEXT: "
        )

    try:
        llm = _get_llm(provider, req.model)
        from langchain_core.messages import HumanMessage, SystemMessage
        response = llm.invoke([
            SystemMessage(content=system_prompt),
            HumanMessage(content=user_message),
        ])
        reply_text = response.content.strip()
    except Exception as e:
        return {"reply": f"Error calling {provider}: {str(e)}", "updated_json": None}

    is_json_update = False
    updated_json = None

    if current_json and not reply_text.startswith("TEXT:"):
        try:
            cleaned = reply_text
            if cleaned.startswith("```"):
                cleaned = cleaned.split("\n", 1)[-1]
                if cleaned.endswith("```"):
                    cleaned = cleaned[:-3]
                cleaned = cleaned.strip()
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict) and ("CITY_DATA" in parsed or "stateVals" in parsed):
                updated_json = parsed
                is_json_update = True
                write_chat_data(req.chat_id, parsed)
                reply_text = "Dashboard data updated successfully. The dashboard will re-render with the new data."
        except (json.JSONDecodeError, ValueError):
            pass

    if reply_text.startswith("TEXT:"):
        reply_text = reply_text[5:].strip()

    return {
        "reply": reply_text,
        "updated_json": updated_json if is_json_update else None,
    }


def _get_llm(provider: str, model: str = ""):
    if provider == "openai":
        from langchain_openai import ChatOpenAI
        return ChatOpenAI(model=model or "gpt-4o", temperature=0)
    elif provider in ("claude", "anthropic"):
        from langchain_anthropic import ChatAnthropic
        return ChatAnthropic(model=model or "claude-sonnet-4-20250514", temperature=0)
    elif provider in ("gemini", "google"):
        from langchain_google_genai import ChatGoogleGenerativeAI
        return ChatGoogleGenerativeAI(model=model or "gemini-2.0-flash", temperature=0)
    elif provider == "groq":
        from langchain_groq import ChatGroq
        return ChatGroq(model=model or "llama-3.3-70b-versatile", temperature=0)
    else:
        raise ValueError(f"Unknown provider: {provider}")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/upload-csv")
async def upload_csv(chat_id: str, file: UploadFile = File(...)) -> dict[str, Any]:
    """Upload CSV/XLSX and convert to dashboard JSON format."""
    ext = file.filename.lower().split('.')[-1] if file.filename else ""
    if ext not in ("csv", "xlsx", "xls"):
        raise HTTPException(status_code=400, detail="Only .csv, .xlsx, .xls files allowed")

    # Save uploaded file to temp location
    suffix = f".{ext}"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        # Convert to dashboard JSON
        result = csv_to_mcd_json(tmp_path)
        # Save to chat data
        write_chat_data(chat_id, result)
        return {"status": "ok", "filename": file.filename, "dashboard": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Conversion failed: {str(e)}")
    finally:
        os.unlink(tmp_path)
