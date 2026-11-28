import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { useApp } from "../lib/app-context";
import { LANGUAGES, languageName } from "../lib/languages";

type ExamRow = { id: number; title: string; language: string; duration_minutes: number; published: number; question_count: number; submission_count: number };
type AttemptRow = { id: number; display_name: string; username: string; answer_language: string; started_at: string; submitted_at: string | null; submit_reason: string | null; confirmed_count: number };
type Revision = { text: string; action: string; input_source: string | null; created_at: string };
type AttemptDetail = {
  attempt: { id: number; title: string; display_name: string; answer_language: string; started_at: string; submitted_at: string | null; submit_reason: string | null };
  items: Array<{ question: { id: number; position: number; text: string; marks: number }; answer: { text: string; status: string; confirmed_at: string | null } | null; revisions: Revision[] }>;
};

const ts = (s: string | null) => (s ? new Date(s).toLocaleString() : "—");
const SOURCE: Record<string, string> = {
  wispr_or_keyboard: "answer box (Wispr Flow / keyboard)",
  browser_speech: "browser speech fallback",
  voice_command_edit: "voice/keyboard edit command",
};

export default function AdminPage() {
  const { announce } = useApp();
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [selected, setSelected] = useState<ExamRow | null>(null);
  const [attempts, setAttempts] = useState<AttemptRow[] | null>(null);
  const [detail, setDetail] = useState<AttemptDetail | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ title: "", instructions: "", language: "en-IN", durationMinutes: 30, questions: [{ text: "", marks: 2 }] });

  const load = useCallback(() => api<{ exams: ExamRow[] }>("/admin/exams").then((r) => setExams(r.exams)).catch((e) => setError(e.message)), []);
  useEffect(() => void load(), [load]);

  const openExam = async (e: ExamRow) => {
    setSelected(e);
    setDetail(null);
    const r = await api<{ attempts: AttemptRow[] }>(`/admin/exams/${e.id}/attempts`);
    setAttempts(r.attempts);
  };

  const create = async (ev: FormEvent) => {
    ev.preventDefault();
    setError("");
    try {
      await api("/admin/exams", { method: "POST", json: form });
      announce("Examination created and published.");
      setForm({ title: "", instructions: "", language: "en-IN", durationMinutes: 30, questions: [{ text: "", marks: 2 }] });
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const togglePublish = async (e: ExamRow) => {
    await api(`/admin/exams/${e.id}`, { method: "PATCH", json: { published: !e.published } });
    load();
  };

  return (
    <section>
      <h1>Manage examinations</h1>
      {error && <p className="error" role="alert">{error}</p>}

      <div className="card">
        <h2>Examinations</h2>
        <table className="help-table">
          <thead><tr><th scope="col">Title</th><th scope="col">Language</th><th scope="col">Questions</th><th scope="col">Submissions</th><th scope="col">Actions</th></tr></thead>
          <tbody>
            {exams.map((e) => (
              <tr key={e.id}>
                <td lang={e.language}>{e.title}</td>
                <td>{languageName(e.language)}</td>
                <td>{e.question_count}</td>
                <td>{e.submission_count}</td>
                <td>
                  <button className="btn btn-small" onClick={() => openExam(e)}>View attempts</button>{" "}
                  <button className="btn btn-small" onClick={() => togglePublish(e)}>{e.published ? "Unpublish" : "Publish"}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && attempts && (
        <div className="card">
          <h2>Attempts: <span lang={selected.language}>{selected.title}</span></h2>
          {attempts.length === 0 ? <p>No attempts yet.</p> : (
            <table className="help-table">
              <thead><tr><th scope="col">Student</th><th scope="col">Started</th><th scope="col">Submitted</th><th scope="col">Confirmed answers</th><th scope="col"></th></tr></thead>
              <tbody>
                {attempts.map((a) => (
                  <tr key={a.id}>
                    <td>{a.display_name}</td>
                    <td>{ts(a.started_at)}</td>
                    <td>{a.submitted_at ? `${ts(a.submitted_at)}${a.submit_reason === "time_expired" ? " (time expired)" : ""}` : "In progress"}</td>
                    <td>{a.confirmed_count}</td>
                    <td><button className="btn btn-small" onClick={async () => setDetail(await api<AttemptDetail>(`/admin/attempts/${a.id}`))}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {detail && (
        <div className="card">
          <h2>{detail.attempt.display_name} — {detail.attempt.title}</h2>
          <p>Answer language: {languageName(detail.attempt.answer_language)} · Started {ts(detail.attempt.started_at)} · Submitted {ts(detail.attempt.submitted_at)}</p>
          {detail.items.map((it) => (
            <div key={it.question.id} className="review-item">
              <h3>Q{it.question.position}. <span>{it.question.text}</span></h3>
              <p className="answer-final" lang={detail.attempt.answer_language}>{it.answer?.text || <em>No answer</em>}</p>
              <p className={it.answer?.status === "confirmed" ? "badge badge-ok" : "badge badge-warn"}>
                {it.answer?.status === "confirmed" ? `Confirmed ${ts(it.answer.confirmed_at)}` : "Not confirmed"}
              </p>
              {it.revisions.length > 0 && (
                <details>
                  <summary>Revision history ({it.revisions.length})</summary>
                  <ol className="revisions">
                    {it.revisions.map((r, i) => (
                      <li key={i}>
                        <strong>{ts(r.created_at)}</strong> — {r.action}{r.input_source ? ` via ${SOURCE[r.input_source] ?? r.input_source}` : ""}
                        <div lang={detail.attempt.answer_language}>{r.text || <em>(empty)</em>}</div>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </div>
          ))}
        </div>
      )}

      <form className="card" onSubmit={create}>
        <h2>Create an examination</h2>
        <label htmlFor="ex-title">Title</label>
        <input id="ex-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
        <label htmlFor="ex-instr">Instructions (read aloud at the start)</label>
        <textarea id="ex-instr" rows={3} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
        <div className="field-row">
          <div>
            <label htmlFor="ex-lang">Question language</label>
            <select id="ex-lang" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ex-dur">Duration (minutes)</label>
            <input id="ex-dur" type="number" min={1} max={600} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })} />
          </div>
        </div>
        <fieldset>
          <legend>Questions</legend>
          {form.questions.map((qq, i) => (
            <div key={i} className="field-row">
              <div style={{ flex: 4 }}>
                <label htmlFor={`q-${i}`}>Question {i + 1}</label>
                <textarea id={`q-${i}`} rows={2} value={qq.text} onChange={(e) => {
                  const qs = [...form.questions]; qs[i] = { ...qq, text: e.target.value }; setForm({ ...form, questions: qs });
                }} />
              </div>
              <div style={{ flex: 1 }}>
                <label htmlFor={`m-${i}`}>Marks</label>
                <input id={`m-${i}`} type="number" min={1} max={100} value={qq.marks} onChange={(e) => {
                  const qs = [...form.questions]; qs[i] = { ...qq, marks: Number(e.target.value) }; setForm({ ...form, questions: qs });
                }} />
              </div>
            </div>
          ))}
          <div className="button-row">
            <button type="button" className="btn btn-secondary" onClick={() => setForm({ ...form, questions: [...form.questions, { text: "", marks: 2 }] })}>+ Add question</button>
            {form.questions.length > 1 && (
              <button type="button" className="btn btn-secondary" onClick={() => setForm({ ...form, questions: form.questions.slice(0, -1) })}>Remove last question</button>
            )}
          </div>
        </fieldset>
        <button className="btn btn-primary btn-lg">Create and publish</button>
      </form>
    </section>
  );
}
