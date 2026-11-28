import { useEffect, useRef } from "react";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AppProvider, useApp } from "./lib/app-context";
import { api } from "./lib/api";
import LoginPage from "./pages/LoginPage";
import HomePage from "./pages/HomePage";
import ExamListPage from "./pages/ExamListPage";
import ExamRoomPage from "./pages/ExamRoomPage";
import StudyPage from "./pages/StudyPage";
import SettingsPage from "./pages/SettingsPage";
import WisprGuidePage from "./pages/WisprGuidePage";
import AdminPage from "./pages/AdminPage";

function LiveRegion() {
  const { liveMessage } = useApp();
  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {!liveMessage.assertive ? <span key={liveMessage.n}>{liveMessage.text}</span> : null}
      </div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
        {liveMessage.assertive ? <span key={liveMessage.n}>{liveMessage.text}</span> : null}
      </div>
    </>
  );
}

function Shell() {
  const { user, setUser, loadingUser, stop, liveMessage } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);

  // Move focus to the main heading on navigation so screen-reader users know the page changed.
  useEffect(() => {
    const h = mainRef.current?.querySelector("h1") as HTMLElement | null;
    if (h) {
      h.tabIndex = -1;
      h.focus({ preventScroll: false });
    }
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") stop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stop]);

  if (loadingUser) return <p className="loading">Loading SwarLekhak…</p>;

  const logout = async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
    navigate("/");
  };

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <header className="site-header">
        <Link to="/" className="brand" aria-label="SwarLekhak home">
          <span aria-hidden="true">🎙️</span> SwarLekhak
        </Link>
        {user && (
          <nav aria-label="Main">
            <ul>
              <li><NavLink to="/" end>Home</NavLink></li>
              {user.role === "student" && <li><NavLink to="/exams">Exam Mode</NavLink></li>}
              {user.role === "student" && <li><NavLink to="/study">Study Mode</NavLink></li>}
              {user.role === "examiner" && <li><NavLink to="/admin">Manage exams</NavLink></li>}
              <li><NavLink to="/wispr">Wispr Flow guide</NavLink></li>
              <li><NavLink to="/settings">Settings</NavLink></li>
              <li><button className="link-button" onClick={logout}>Sign out</button></li>
            </ul>
          </nav>
        )}
        <button className="stop-btn" onClick={stop} aria-label="Stop speaking (Escape key)">
          ■ Stop audio
        </button>
      </header>
      {liveMessage.text && (
        <div className="announce-bar" aria-hidden="true">
          {liveMessage.text}
        </div>
      )}
      <main id="main" ref={mainRef}>
        <Routes>
          {!user ? (
            <>
              <Route path="/wispr" element={<WisprGuidePage />} />
              <Route path="*" element={<LoginPage />} />
            </>
          ) : (
            <>
              <Route path="/" element={<HomePage />} />
              <Route path="/exams" element={<ExamListPage />} />
              <Route path="/exams/:examId" element={<ExamRoomPage />} />
              <Route path="/study" element={<StudyPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/wispr" element={<WisprGuidePage />} />
              <Route path="/admin" element={user.role === "examiner" ? <AdminPage /> : <Navigate to="/" />} />
              <Route path="*" element={<Navigate to="/" />} />
            </>
          )}
        </Routes>
      </main>
      <LiveRegion />
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    </AppProvider>
  );
}
