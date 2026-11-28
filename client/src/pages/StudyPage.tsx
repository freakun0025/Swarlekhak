import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { useApp } from "../lib/app-context";
import { LANGUAGES } from "../lib/languages";
import { listenOnce, recognitionSupported } from "../lib/speech";

type Msg = { role: "user" | "assistant"; content: string };
type Doc = { id: number; name: string; mime: string };

const ACTIONS: Array<{ label: string; prompt: (doc: Doc | null) => string; needsDoc?: "any" | "image" }> = [
  { label: "Explain simply", prompt: (d) => (d ? "Explain the main ideas of the attached file in simple words, step by step." : "") },
  { label: "Summarise", prompt: () => "Summarise the attached document in short, simple points I can listen to.", needsDoc: "any" },
  { label: "Quiz me", prompt: (d) => (d ? "Quiz me on the attached material. Ask me one question at a time and wait for my answer." : "") },
  { label: "Make practice questions", prompt: (d) => (d ? "Make 5 practice questions with answers from the attached material." : "") },
  { label: "Describe the diagram / image", prompt: () => "Describe this diagram or image in detail for a student who cannot see it.", needsDoc: "image" },
];

export default function StudyPage() {
  const { user, settings, announce, readAloud, stop } = useApp();
  const [lang, setLang] = useState(user?.preferred_language ?? "en-IN");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [doc, setDoc] = useState<Doc | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [locked, setLocked] = useState("");
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [autoRead, setAutoRead] = useState(true);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<{ aiConfigured: boolean }>("/study/status")
      .then((r) => setAiConfigured(r.aiConfigured))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 423) setLocked(e.message);
        else setError(e.message);
      });
  }, []);

  const ask = async (text: string) => {
    const content = text.trim();
    if (!content || busy) return;
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setInput("");
    setBusy(true);
    setError("");
    announce("Thinking…", { speak: false });
    try {
      const r = await api<{ reply: string }>("/study/chat", {
        method: "POST",
        json: { messages: next, language: lang, documentId: doc?.id },
      });
      setMessages([...next, { role: "assistant", content: r.reply }]);
      announce("Reply received.", { speak: false });
      if (autoRead) readAloud(r.reply, lang);
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      announce(msg, { assertive: true });
      setMessages(messages);
      setInput(content);
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    ask(input);
  };

  const upload = async (file: File) => {
    setUploading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await api<Doc>("/study/documents", { method: "POST", body: fd });
      setDoc(r);
      announce(`${r.name} attached. Ask a question about it, or choose an action.`);
    } catch (e) {
      setError((e as Error).message);
      announce((e as Error).message, { assertive: true });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const browserListen = async () => {
    if (!recognitionSupported()) {
      announce("This browser has no built-in speech recognition. Use Wispr Flow in the question box, or type.");
      return;
    }
    stop();
    setListening(true);
    try {
      const r = await listenOnce(lang, setInterim).promise;
      if (!r.transcript) announce("I didn't hear anything. Please try again.");
      else if (r.confidence > 0 && r.confidence < 0.55) {
        setInput(r.transcript);
        announce(`I'm not sure I heard you correctly. I heard: ${r.transcript}. Check the question box, then press Ask.`);
        inputRef.current?.focus();
      } else ask(r.transcript);
    } catch (e) {
      announce((e as Error).message);
    } finally {
      setListening(false);
      setInterim("");
    }
  };

  if (locked) {
    return (
      <section className="narrow">
        <h1>Study Mode</h1>
        <p className="callout warn" role="alert">{locked}</p>
        <Link className="btn btn-primary" to="/exams">Go to my examination</Link>
      </section>
    );
  }

  return (
    <section className="study">
      <h1>Study Mode</h1>
      <p className="lead">Your AI study companion. Ask by voice or text. Replies are read aloud.</p>
      {aiConfigured === false && (
        <p className="callout warn" role="alert">
          The AI study companion is not configured on this server (missing API key). Exam Mode still works fully.
        </p>
      )}

      <div className="card study-controls">
        <div className="field-row">
          <div>
            <label htmlFor="study-lang">Reply language</label>
            <select id="study-lang" value={lang} onChange={(e) => setLang(e.target.value)}>
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="study-file">Attach a PDF or image (optional)</label>
            <input id="study-file" ref={fileRef} type="file" accept="application/pdf,image/png,image/jpeg,image/gif,image/webp" disabled={uploading}
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            {uploading && <p aria-busy="true">Uploading…</p>}
            {doc && (
              <p>
                Attached: <strong>{doc.name}</strong>{" "}
                <button className="link-button" onClick={() => { setDoc(null); announce("Attachment removed."); }}>Remove</button>
              </p>
            )}
          </div>
        </div>
        <div className="button-row" role="group" aria-label="Quick actions">
          {ACTIONS.map((a) => {
            const disabled = busy || (a.needsDoc === "any" && !doc) || (a.needsDoc === "image" && !doc?.mime.startsWith("image/"));
            return (
              <button key={a.label} className="btn btn-secondary" disabled={disabled}
                onClick={() => {
                  const p = a.prompt(doc);
                  if (p) ask(p);
                  else {
                    setInput(`${a.label}: `);
                    inputRef.current?.focus();
                    announce(`Say or type the topic for ${a.label}, then press Ask.`);
                  }
                }}>
                {a.label}
              </button>
            );
          })}
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={autoRead} onChange={(e) => setAutoRead(e.target.checked)} /> Read replies aloud automatically
        </label>
      </div>

      <ol className="chat" aria-label="Conversation">
        {messages.map((m, i) => (
          <li key={i} className={`bubble ${m.role}`}>
            <p className="who">{m.role === "user" ? "You" : "Study companion"}</p>
            <div className="bubble-text" lang={m.role === "assistant" ? lang : undefined}>{m.content}</div>
            {m.role === "assistant" && (
              <div className="button-row">
                <button className="btn btn-small" onClick={() => readAloud(m.content, lang)}>🔊 Listen</button>
                <button className="btn btn-small" onClick={stop}>■ Stop</button>
              </div>
            )}
          </li>
        ))}
        {busy && <li className="bubble assistant" aria-busy="true">Thinking…</li>}
      </ol>

      {error && <p className="error" role="alert">{error}</p>}

      <form className="card" onSubmit={onSubmit}>
        <label htmlFor="study-input">Your question <span className="hint">(dictate with Wispr Flow, or type)</span></label>
        <textarea id="study-input" ref={inputRef} rows={3} value={input} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }} />
        {listening && <p className="interim">🎤 Listening (browser fallback)… {interim}</p>}
        <div className="button-row">
          <button className="btn btn-primary btn-lg" disabled={busy || !input.trim()}>{busy ? "Thinking…" : "Ask"}</button>
          <button type="button" className={`btn ${listening ? "btn-danger" : "btn-secondary"} btn-lg`} onClick={browserListen} aria-pressed={listening}>
            🎤 Ask by voice (browser fallback)
          </button>
          {messages.length > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => { setMessages([]); announce("Conversation cleared."); }}>Clear conversation</button>
          )}
        </div>
        <p className="hint">Press Enter to ask; Shift+Enter for a new line. Settings speech rate: {settings.speechRate}×.</p>
      </form>
    </section>
  );
}
