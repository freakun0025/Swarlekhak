import { Link } from "react-router-dom";
import { BookOpen, CheckCircle2, ClipboardList, Ear, GraduationCap, Mic, Settings, Volume2, type LucideIcon } from "lucide-react";
import { useApp } from "../lib/app-context";

function Tile({ to, Icon, title, children }: { to: string; Icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <Link className="tile" to={to}>
      <span className="tile-icon" aria-hidden="true"><Icon /></span>
      <span className="tile-body">
        <span className="tile-title">{title}</span>
        <span>{children}</span>
      </span>
    </Link>
  );
}

const HOW: Array<[LucideIcon, string, string]> = [
  [Ear, "Listen", "Each question is read aloud"],
  [Mic, "Speak", "Dictate with Wispr Flow"],
  [Volume2, "Check", "Hear your answer, fix it by voice"],
  [CheckCircle2, "Confirm", "Save it, then submit when ready"],
];

export default function HomePage() {
  const { user } = useApp();
  if (user?.role === "examiner") {
    return (
      <section>
        <h1>Welcome, {user.display_name}</h1>
        <div className="tile-grid">
          <Tile to="/admin" Icon={ClipboardList} title="Manage examinations">
            Create papers and review submitted answers with their full revision history.
          </Tile>
        </div>
      </section>
    );
  }
  return (
    <section>
      <h1>Welcome, {user?.display_name}</h1>
      <p className="lead">What would you like to do?</p>
      <div className="tile-grid">
        <Tile to="/exams" Icon={GraduationCap} title="Exam Mode">
          Take an examination by voice. No AI writes or changes your answers.
        </Tile>
        <Tile to="/study" Icon={BookOpen} title="Study Mode">
          Ask questions, get simple explanations, summaries and quizzes, and have them read aloud.
        </Tile>
        <Tile to="/settings" Icon={Settings} title="My settings">
          Language, reading voice and speed, text size, colours and reading font.
        </Tile>
        <Tile to="/wispr" Icon={Mic} title="Set up Wispr Flow">
          A step-by-step guide to dictating your answers.
        </Tile>
      </div>

      <div className="card" style={{ marginTop: "1.5rem" }}>
        <h2>How an exam works</h2>
        <ol className="how-steps">
          {HOW.map(([Icon, title, text], i) => (
            <li key={title}>
              <span className="icon-badge" aria-hidden="true"><Icon /></span>
              <strong>{i + 1}. {title}</strong>
              <span>{text}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
