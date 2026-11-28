import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, type User } from "../lib/api";
import { useApp } from "../lib/app-context";
import { ClipboardList, GraduationCap, Languages, LogIn } from "lucide-react";

const DEMO = [
  { username: "student", label: "Demo student (English)", hint: "Take an exam or study, in English", Icon: GraduationCap },
  { username: "student2", label: "Demo student (Hindi)", hint: "Hindi paper and Hindi voice", Icon: Languages },
  { username: "examiner", label: "Demo examiner", hint: "Create papers and review answers", Icon: ClipboardList },
];

export default function LoginPage() {
  const { setUser, announce, updateSettings } = useApp();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const login = async (u: string, p: string) => {
    setBusy(true);
    setError("");
    try {
      const r = await api<{ user: User }>("/auth/login", { method: "POST", json: { username: u, password: p } });
      updateSettings({ uiSpeechLang: r.user.preferred_language.startsWith("en") ? r.user.preferred_language : "en-IN" });
      setUser(r.user);
      announce(`Welcome, ${r.user.display_name}. You are signed in.`);
    } catch (e) {
      setError((e as Error).message);
      announce((e as Error).message, { assertive: true });
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    login(username, password);
  };

  return (
    <section className="narrow">
      <h1>SwarLekhak</h1>
      <p className="lead">
        A voice-first scribe for examinations and a study companion. Listen to questions, speak your answers, hear
        them read back, correct them, and submit — independently.
      </p>

      <div className="card">
        <h2>Try the demo</h2>
        <p>Choose who you are. No typing needed.</p>
        <div className="role-grid">
          {DEMO.map((d) => (
            <button key={d.username} className="role-btn" disabled={busy} onClick={() => login(d.username, "swar2026")}>
              <span className="icon-badge" aria-hidden="true"><d.Icon /></span>
              <strong>Sign in as {d.label}</strong>
              <span className="hint">{d.hint}</span>
            </button>
          ))}
        </div>
        <p className="hint">Demo password for all accounts: <strong>swar2026</strong></p>
      </div>

      <form className="card" onSubmit={onSubmit} aria-labelledby="signin-h">
        <h2 id="signin-h">Sign in with a username</h2>
        <label htmlFor="username">Username</label>
        <input id="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        <label htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-lg" disabled={busy}><LogIn aria-hidden="true" /> {busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p><Link to="/wispr">How to set up Wispr Flow for dictation</Link></p>
    </section>
  );
}
