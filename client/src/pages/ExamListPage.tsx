import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Attempt } from "../lib/api";
import { languageName } from "../lib/languages";

type ExamRow = {
  id: number;
  title: string;
  language: string;
  duration_minutes: number;
  question_count: number;
  attempt: Attempt | null;
};

export default function ExamListPage() {
  const [exams, setExams] = useState<ExamRow[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ exams: ExamRow[] }>("/exams")
      .then((r) => setExams(r.exams))
      .catch((e) => setError(e.message));
  }, []);

  return (
    <section>
      <h1>Exam Mode</h1>
      <p className="lead">Choose an examination. Opening one does not start the timer; you will hear the instructions first.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {!exams && !error && <p aria-busy="true">Loading examinations…</p>}
      {exams && exams.length === 0 && <p>No examinations are available right now.</p>}
      <ul className="card-list">
        {exams?.map((e) => {
          const inProgress = e.attempt && !e.attempt.submitted_at;
          const done = e.attempt?.submitted_at;
          return (
            <li key={e.id} className="card">
              <h2 lang={e.language}>{e.title}</h2>
              <p>
                {e.question_count} questions · {e.duration_minutes} minutes · Questions in {languageName(e.language)}
              </p>
              {done && <p className="badge badge-ok">Submitted on {new Date(e.attempt!.submitted_at!).toLocaleString()}</p>}
              <Link className="btn btn-primary btn-lg" to={`/exams/${e.id}`}>
                {inProgress ? "Resume examination" : done ? "View submission / retake" : "Open examination"}
                <span className="sr-only">: {e.title}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
