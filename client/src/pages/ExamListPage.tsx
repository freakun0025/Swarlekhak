import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Attempt } from "../lib/api";
import { languageName } from "../lib/languages";
import { CheckCircle2, Clock, Languages, ListChecks, Play } from "lucide-react";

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
              <ul className="fact-list">
                <li><ListChecks aria-hidden="true" /> {e.question_count} questions</li>
                <li><Clock aria-hidden="true" /> {e.duration_minutes} minutes</li>
                <li><Languages aria-hidden="true" /> {languageName(e.language)}</li>
              </ul>
              {done && <p className="badge badge-ok"><CheckCircle2 aria-hidden="true" /> Submitted on {new Date(e.attempt!.submitted_at!).toLocaleString()}</p>}
              {inProgress && <p className="badge badge-warn">In progress</p>}
              <Link className="btn btn-primary btn-lg" to={`/exams/${e.id}`}>
                <Play aria-hidden="true" />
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
