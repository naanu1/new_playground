"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import UsMapDashboard, { DashboardData } from "./UsMapDashboard";
import sampleDashboardData from "../public/mcd_editorial_red_v3.json";

type Skill = { id: string; name: string; text: string };
type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text?: string;
  loading?: boolean;
};
type ChatSession = { id: string; title: string; messages: ChatMessage[] };

const PROVIDERS = [
  { key: "openai", label: "OpenAI" },
  { key: "claude", label: "Claude" },
  { key: "gemini", label: "Gemini" },
  { key: "groq", label: "Groq" },
] as const;

const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";
const newId = () => Math.random().toString(36).slice(2, 10);

const starterChats: ChatSession[] = [
  {
    id: "launch-room",
    title: "Refreshers launch room",
    messages: [
      {
        id: "hello",
        role: "assistant",
        text: "Welcome to the PR and digital media playground. Type @dashboard to render the US Map Template with your CSV/XLSX file.",
      },
    ],
  },
];

export default function Home() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [chats, setChats] = useState<ChatSession[]>(starterChats);
  const [activeChatId, setActiveChatId] = useState(starterChats[0].id);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [skillModal, setSkillModal] = useState<Skill | null>(null);
  const [input, setInput] = useState("");
  const [showDashPicker, setShowDashPicker] = useState(false);
  const [dashTemplateSelected, setDashTemplateSelected] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string>("");
  const [uploadError, setUploadError] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewData, setPreviewData] = useState<DashboardData>(sampleDashboardData as DashboardData);
  const [provider, setProvider] = useState<string>("openai");
  const [chatLoading, setChatLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [dashboardZoom, setDashboardZoom] = useState<number>(0.5);
  const [dashboardDataMap, setDashboardDataMap] = useState<Record<string, DashboardData>>({});
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [pendingDashboardData, setPendingDashboardData] = useState<DashboardData | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const feedRef = useRef<HTMLDivElement>(null);

  const activeChat = chats.find((chat) => chat.id === activeChatId) || chats[0];
  const activeDashboardData = dashboardDataMap[activeChatId] || null;
  const hasArtifact = activeDashboardData !== null;

  useEffect(() => {
    fetch("/mcd_editorial_red_v3.json")
      .then((res) => res.json())
      .then(setPreviewData)
      .catch(() => {});

    fetch(`${apiBase}/state`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((state) => {
        if (Array.isArray(state.chats) && state.chats.length) {
          setChats(state.chats);
          setActiveChatId(state.chats[0].id);
        }
        if (Array.isArray(state.skills)) setSkills(state.skills);
      })
      .catch(() => {
        const saved = localStorage.getItem("pr-playground-state");
        if (saved) {
          try {
            const state = JSON.parse(saved);
            setChats(state.chats || starterChats);
            setSkills(state.skills || []);
            setActiveChatId((state.chats || starterChats)[0].id);
          } catch { /* ignore */ }
        }
      });
  }, []);

  useEffect(() => {
    const state = { chats, skills };
    localStorage.setItem("pr-playground-state", JSON.stringify(state));
    fetch(`${apiBase}/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    }).catch(() => {});
  }, [chats, skills]);

  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: "smooth" });
  }, [activeChat?.messages.length, chatLoading]);

  const updateActiveChat = useCallback((updater: (chat: ChatSession) => ChatSession) => {
    setChats((prev) => prev.map((chat) => (chat.id === activeChatId ? updater(chat) : chat)));
  }, [activeChatId]);

  async function sendToLLM(text: string) {
    setChatLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: activeChatId,
          message: text,
          provider,
          dashboard_json: activeDashboardData || undefined,
        }),
      });
      const data = await res.json();
      if (data.updated_json) {
        setDashboardDataMap((prev) => ({ ...prev, [activeChatId]: data.updated_json }));
        fetch(`${apiBase}/chat/${activeChatId}/data`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data.updated_json),
        }).catch(() => {});
      }
      updateActiveChat((chat) => ({
        ...chat,
        messages: [
          ...chat.messages,
          { id: newId(), role: "user", text },
          { id: newId(), role: "assistant", text: data.reply || "No response." },
        ],
      }));
    } catch {
      updateActiveChat((chat) => ({
        ...chat,
        messages: [
          ...chat.messages,
          { id: newId(), role: "user", text },
          { id: newId(), role: "assistant", text: `Error: Could not reach the backend. Make sure it's running on ${apiBase}` },
        ],
      }));
    }
    setChatLoading(false);
  }

  function sendMessage(event: FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || chatLoading) return;

    // If user typed @dashboard, show picker but don't send yet
    if (shouldShowDashboardPicker(text) || text.includes("@dashboard")) {
      if (!dashTemplateSelected) {
        setShowDashPicker(true);
        setDashTemplateSelected(true);
        setInput("");
        return;
      }
    }

    // Block if template selected but no file uploaded yet
    if (dashTemplateSelected && !uploadedFileName) {
      setUploadError("Please upload a CSV or XLSX file before sending.");
      return;
    }

    // Send combined message if both template and file are ready
    if (dashTemplateSelected && uploadedFileName && pendingDashboardData) {
      const loadingId = newId();
      setInput("");
      setDashboardLoading(true);

      // Add user message + loading message to chat immediately
      updateActiveChat((chat) => ({
        ...chat,
        messages: [
          ...chat.messages,
          { id: newId(), role: "user", text: "@dashboard US Map Template" },
          { id: loadingId, role: "assistant", text: "Creating dashboard", loading: true },
        ],
      }));

      // Wait 5 seconds then show dashboard and replace loading message
      setTimeout(() => {
        setDashboardDataMap((prev) => ({ ...prev, [activeChatId]: pendingDashboardData }));
        setDashboardLoading(false);
        // Reset states after showing dashboard
        setDashTemplateSelected(false);
        setUploadedFileName("");
        setUploadError("");
        setPendingDashboardData(null);

        updateActiveChat((chat) => ({
          ...chat,
          title: chat.title.startsWith("New chat") ? "US Map Template" : chat.title,
          messages: chat.messages.map(m =>
            m.id === loadingId
              ? { ...m, text: `Dashboard created from ${uploadedFileName} is now ready!` }
              : m
          ),
        }));
        setSidebarOpen(false);
      }, 5000); // Fixed 5 seconds
      return;
    }

    // Normal message send
    setInput("");
    sendToLLM(text);
  }

  const startDashboardFlow = useCallback(() => {
    setShowDashPicker(false);
    setDashTemplateSelected(true);
    setUploadError("");
    // Show upload UI but DON'T send message yet - user must upload file then click send
  }, []);

  const openPreview = useCallback(() => {
    setPreviewOpen(true);
  }, []);

  async function handleUpload(file?: File) {
    if (!file) return;
    setUploadError("");

    // Block upload if template not selected first
    if (!dashTemplateSelected) {
      setUploadError("Please type @dashboard and select the US Map Template first.");
      return;
    }

    // Validate file extension
    const ext = file.name.toLowerCase().split('.').pop();
    if (!ext || !['csv','xlsx','xls'].includes(ext)) {
      setUploadError("Only .csv, .xlsx, or .xls files are allowed.");
      return;
    }

    try {
      const formData = new FormData();
      formData.append('file', file);

      const resp = await fetch(`${apiBase}/upload-csv?chat_id=${activeChatId}`, {
        method: 'POST',
        body: formData,
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ detail: 'Upload failed' }));
        throw new Error(err.detail || 'Upload failed');
      }

      const data = await resp.json();
      const uploaded: DashboardData = data.dashboard;

      if (!uploaded.CITY_DATA || !uploaded.stateVals) {
        throw new Error("Invalid dashboard data returned from server");
      }

      // Store in pending - will be shown after send + delay
      setPendingDashboardData(uploaded);
      // Set uploaded file name - user must click send to send combined message
      setUploadedFileName(file.name);
      setUploadError(`File "${file.name}" ready. Click Send to create dashboard.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to process file.";
      setUploadError(`Error: ${msg}. Check that backend is running on ${apiBase}`);
      return;
    }

    if (fileRef.current) fileRef.current.value = "";
  }

  function saveSkill(skill: Skill) {
    setSkills((prev) => {
      const exists = prev.some((s) => s.id === skill.id);
      return exists ? prev.map((s) => (s.id === skill.id ? skill : s)) : [...prev, skill];
    });
    setSkillModal(null);
  }

  const newChat = useCallback(() => {
    const count = chats.filter((chat) => chat.title.startsWith("New chat")).length + 1;
    const chat: ChatSession = {
      id: newId(),
      title: `New chat ${count}`,
      messages: [
        {
          id: newId(),
          role: "assistant",
          text: "New chat ready. Type @dashboard to choose the US Map Template, or just ask me anything about PR and digital media analytics.",
        },
      ],
    };
    setChats((prev) => [chat, ...prev]);
    setActiveChatId(chat.id);
    // Reset any pending dashboard selection
    setDashTemplateSelected(false);
    setUploadedFileName("");
    setUploadError("");
    setShowDashPicker(false);
  }, [chats]);

  const selectChat = useCallback((chatId: string) => {
    setActiveChatId(chatId);
    // Reset pending dashboard selection when switching chats
    setDashTemplateSelected(false);
    setUploadedFileName("");
    setUploadError("");
    setShowDashPicker(false);
    const hasDash = !!dashboardDataMap[chatId];
    if (hasDash) {
      setSidebarOpen(false);
    }
    if (!dashboardDataMap[chatId]) {
      fetch(`${apiBase}/chat/${chatId}/data`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && data.CITY_DATA) {
            setDashboardDataMap((prev) => ({ ...prev, [chatId]: data }));
            setSidebarOpen(false);
          }
        })
        .catch(() => {});
    }
  }, [dashboardDataMap]);

  const deleteChat = useCallback((chatId: string) => {
    setChats((prev) => {
      const filtered = prev.filter((c) => c.id !== chatId);
      // If we deleted the active chat, switch to another one
      if (chatId === activeChatId && filtered.length > 0) {
        setActiveChatId(filtered[0].id);
      }
      return filtered;
    });
    // Clean up dashboard data for deleted chat
    setDashboardDataMap((prev) => {
      const { [chatId]: _, ...rest } = prev;
      return rest;
    });
  }, [activeChatId]);

  useEffect(() => {
    function handleNativeClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      const actionEl = target?.closest<HTMLElement>("[data-action]");
      if (!actionEl) return;
      const action = actionEl.dataset.action;
      if (!action) return;

      event.preventDefault();
      event.stopPropagation();

      if (action === "new-chat") newChat();
      if (action === "new-skill") setSkillModal({ id: newId(), name: "New skill", text: "" });
      if (action === "preview-dashboard") openPreview();
      if (action === "select-dashboard") startDashboardFlow();
      if (action === "close-preview") setPreviewOpen(false);
      if (action === "choose-csv") fileRef.current?.click();
      if (action === "toggle-sidebar") setSidebarOpen((v) => !v);

      const chatId = actionEl.dataset.chatId;
      if (action === "select-chat" && chatId) selectChat(chatId);
      if (action === "delete-chat" && chatId) deleteChat(chatId);

      const skillId = actionEl.dataset.skillId;
      if (action === "edit-skill" && skillId) {
        const skill = skills.find((item) => item.id === skillId);
        if (skill) setSkillModal(skill);
      }
    }

    document.addEventListener("click", handleNativeClick, true);
    return () => document.removeEventListener("click", handleNativeClick, true);
  }, [newChat, openPreview, skills, startDashboardFlow, selectChat, deleteChat]);

  return (
    <main className={`playground ${theme === "dark" ? "deep-dark" : "classic-light"}${!sidebarOpen ? " no-sidebar" : ""}${hasArtifact ? " has-artifact" : ""}`}>
      {sidebarOpen && (
        <aside className="pg-sidebar">
          <div className="brand-block">
            <div>
              <p className="eyebrow">PR Intelligence</p>
              <h1>Media Playground</h1>
            </div>
            <button type="button" className="icon-btn" onClick={() => setTheme(theme === "light" ? "dark" : "light")} title="Toggle theme">
              {theme === "light" ? "🌙" : "☀️"}
            </button>
          </div>

          <button type="button" className="new-chat" data-action="new-chat">+ New chat</button>

        <section className="side-section">
          <div className="side-title">Chat History</div>
          {chats.map((chat) => (
            <div key={chat.id} className={`history-row-wrapper ${chat.id === activeChatId ? "active" : ""}`}>
              <button type="button" data-action="select-chat" data-chat-id={chat.id} className="history-row">
                {chat.title}
              </button>
              <button type="button" data-action="delete-chat" data-chat-id={chat.id} className="delete-chat-btn" title="Delete chat">×</button>
            </div>
          ))}
        </section>

        <section className="side-section">
          <div className="side-title with-action">
            <span>Skills</span>
            <button type="button" data-action="new-skill">+</button>
          </div>
          {skills.length === 0 && <p className="empty-copy">No skills yet.</p>}
          {skills.map((skill) => (
            <button key={skill.id} type="button" data-action="edit-skill" data-skill-id={skill.id} className="skill-row">
              <span>{skill.name}</span>
              <small>{skill.text || "Empty instruction"}</small>
            </button>
          ))}
        </section>

        <section className="side-section">
          <div className="side-title">UI Dashboards</div>
          <div className="template-card">
            <div>
              <strong>US Map Template</strong>
              <span>Regional PR and digital media analytics</span>
            </div>
            <button type="button" data-action="preview-dashboard">Preview</button>
          </div>
        </section>
      </aside>
      )}

      <div className="workspace">
        <section className="chat-panel">
        <header className="chat-head">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button type="button" data-action="toggle-sidebar" className="icon-btn" style={{ fontSize: 16 }}>☰</button>
            <div>
              <p className="eyebrow">{theme === "light" ? "Light" : "Dark"} Mode</p>
              <h2>{activeChat.title}</h2>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              style={{
                border: "1px solid var(--line)",
                borderRadius: 8,
                padding: "6px 10px",
                background: "var(--panel2)",
                color: "var(--ink)",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {PROVIDERS.map((p) => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </select>
            {activeDashboardData && (
              <div className="status-pill">📊 Dashboard loaded</div>
            )}
          </div>
        </header>

        <div className="chat-feed" ref={feedRef}>
          {activeChat.messages.length === 0 && (
            <div className="welcome">
              <h2>Ask for analysis or type @dashboard.</h2>
              <p>Choose the US Map Template, upload your CSV or XLSX file, and the dashboard renders directly in the conversation. Ask the AI to modify any data!</p>
            </div>
          )}
          {activeChat.messages.map((message) => (
            <article key={message.id} className={`message ${message.role}`}>
              <p className={message.loading ? "loading-dots" : ""}>{message.text}</p>
            </article>
          ))}
          {chatLoading && (
            <article className="message assistant">
              <p className="loading-dots">Thinking</p>
            </article>
          )}
        </div>

        <form className="composer" onSubmit={sendMessage}>
          {showDashPicker && (
            <div className="dash-popover">
              <button type="button" data-action="select-dashboard">
                <strong>US Map Template</strong>
                <span>Render a native interactive dashboard artifact</span>
              </button>
            </div>
          )}
          {dashTemplateSelected && (
            <div className="upload-strip">
              <span>{uploadError || "Upload a .csv or .xlsx file for the US Map Template."}</span>
              <button type="button" data-action="choose-csv">Choose File</button>
            </div>
          )}
          <textarea
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              setShowDashPicker(shouldShowDashboardPicker(event.target.value));
            }}
            placeholder={dashTemplateSelected ? (uploadedFileName ? `Ready to send: ${uploadedFileName}` : "Upload a CSV/XLSX file, then click Send...") : `Message the playground (using ${PROVIDERS.find(p => p.key === provider)?.label})...`}
            disabled={chatLoading || (dashTemplateSelected && !uploadedFileName)}
          />
          <div className="composer-actions">
            <input ref={fileRef} hidden type="file" accept=".csv,.xlsx,.xls" onChange={(event) => handleUpload(event.target.files?.[0])} />
            <button type="button" data-action="choose-csv">Attach CSV/XLSX</button>
            <button type="submit" disabled={chatLoading || (dashTemplateSelected && !uploadedFileName)}>{chatLoading ? "Sending..." : (dashTemplateSelected && !uploadedFileName ? "Upload File First" : (dashTemplateSelected && uploadedFileName ? "Send Dashboard" : "Send"))}</button>
          </div>
        </form>
      </section>

        {hasArtifact && activeDashboardData ? (
          <section className="artifact-panel">
            <div className="artifact-panel-header">
              <span className="artifact-badge">🗺️ US Map Dashboard</span>
              <div className="artifact-controls">
                <button type="button" className="zoom-btn" onClick={() => setDashboardZoom(z => Math.max(0.4, z - 0.1))} title="Zoom out">−</button>
                <span className="zoom-level">{Math.round(dashboardZoom * 100)}%</span>
                <button type="button" className="zoom-btn" onClick={() => setDashboardZoom(z => Math.min(1.5, z + 0.1))} title="Zoom in">+</button>
                <button type="button" className="icon-btn" onClick={() => setSidebarOpen(!sidebarOpen)} title="Toggle sidebar">
                  {sidebarOpen ? "←" : "→"}
                </button>
              </div>
            </div>
            <div className="artifact-panel-content">
              <div className="dashboard-zoom-container" style={{ transform: `scale(${dashboardZoom})`, transformOrigin: 'top left' }}>
                <UsMapDashboard data={activeDashboardData} compact={false} />
              </div>
            </div>
          </section>
        ) : null}
      </div>

      {skillModal && <SkillModal skill={skillModal} onClose={() => setSkillModal(null)} onSave={saveSkill} />}

      {previewOpen && previewData && (
        <div className="preview-overlay">
          <button className="preview-close" data-action="close-preview">Close</button>
          <UsMapDashboard data={previewData} />
        </div>
      )}
    </main>
  );
}

declare global {
  interface Window {
    __pgHydrated?: boolean;
    __pgLastAction?: string;
  }
}

function shouldShowDashboardPicker(value: string) {
  const match = value.match(/(^|\s)@([\w-]*)$/);
  if (!match) return false;
  const token = match[2].toLowerCase();
  return "dashboard".startsWith(token);
}

function SkillModal({ skill, onClose, onSave }: { skill: Skill; onClose: () => void; onSave: (skill: Skill) => void }) {
  const [draft, setDraft] = useState(skill);
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="skill-modal" onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onSave(draft); }}>
        <h2>Skill</h2>
        <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <textarea value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder="Write system instructions or analyst preferences..." />
        <div>
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit">Save skill</button>
        </div>
      </form>
    </div>
  );
}
