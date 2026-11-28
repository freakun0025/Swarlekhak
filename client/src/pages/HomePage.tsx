import { Link } from "react-router-dom";
import { useApp } from "../lib/app-context";

export default function HomePage() {
  const { user } = useApp();
  if (user?.role === "examiner") {
    return (
      <section>
        <h1>Welcome, {user.display_name}</h1>
        <div className="tile-grid">
          <Link className="tile" to="/admin">
            <span className="tile-title">Manage examinations</span>
            <span>Create papers and review submitted answers with their full revision history.</span>
          </Link>
        </div>
      </section>
    );
  }
  return (
    <section>
      <h1>Welcome, {user?.display_name}</h1>
      <p className="lead">What would you like to do?</p>
      <div className="tile-grid">
        <Link className="tile" to="/exams">
          <span className="tile-title">Exam Mode</span>
          <span>Take an examination. Questions are read aloud; you dictate, review and confirm every answer. No AI writes or changes your answers.</span>
        </Link>
        <Link className="tile" to="/study">
          <span className="tile-title">Study Mode</span>
          <span>Ask an AI study companion to explain topics, summarise PDFs, quiz you, or describe diagrams — by voice or text.</span>
        </Link>
        <Link className="tile" to="/settings">
          <span className="tile-title">Language, voice and display</span>
          <span>Choose your language, reading voice and speed, text size and contrast.</span>
        </Link>
        <Link className="tile" to="/wispr">
          <span className="tile-title">Set up Wispr Flow</span>
          <span>Step-by-step guide to dictating your answers with Wispr Flow.</span>
        </Link>
      </div>
    </section>
  );
}
