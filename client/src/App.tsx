import { useEffect, useRef } from "react";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AppProvider, useApp } from "./lib/app-context";
import { api } from "./lib/api";
import { BookOpen, ClipboardList, GraduationCap, Home, LogOut, Mic, Settings as SettingsIcon } from "lucide-react";
import A11yToolbar from "./components/A11yToolbar";
import ProfilePicker from "./components/ProfilePicker";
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
  const { user, setUser, loadingUser, stop, liveMessage, settings } = useApp();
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
        <div className="header-top">
          <Link to="/" className="brand" aria-label="SwarLekhak home">
            <span className="brand-mark" aria-hidden="true"><Mic /></span>
            <span>SwarLekhak</span>
          </Link>
          <A11yToolbar />
        </div>
        {user && (
          <nav aria-label="Main">
            <ul>
              <li><NavLink to="/" end><Home aria-hidden="true" />Home</NavLink></li>
              {user.role === "student" && <li><NavLink to="/exams"><GraduationCap aria-hidden="true" />Exam Mode</NavLink></li>}
              {user.role === "student" && <li><NavLink to="/study"><BookOpen aria-hidden="true" />Study Mode</NavLink></li>}
              {user.role === "examiner" && <li><NavLink to="/admin"><ClipboardList aria-hidden="true" />Manage exams</NavLink></li>}
              <li><NavLink to="/wispr"><Mic aria-hidden="true" />Wispr Flow guide</NavLink></li>
              <li><NavLink to="/settings"><SettingsIcon aria-hidden="true" />Settings</NavLink></li>
              <li><button className="nav-button" onClick={logout}><LogOut aria-hidden="true" />Sign out</button></li>
            </ul>
          </nav>
        )}
      </header>
      {liveMessage.text && (
        <div className="announce-bar" aria-hidden="true">
          <span className="announce-label">Spoken:</span> {liveMessage.text}
        </div>
      )}
      <main id="main" ref={mainRef}>
        <Routes>
          {!user ? (
            <>
              <Route path="/wispr" element={<WisprGuidePage />} />
              <Route path="*" element={<LoginPage />} />
            </>
          ) : user.role === "student" && !settings.profileChosen ? (
            <Route path="*" element={<WelcomeSetup />} />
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

function WelcomeSetup() {
  const { user } = useApp();
  return (
    <section className="narrow">
      <h1>Welcome, {user?.display_name}</h1>
      <p className="lead">Let’s set SwarLekhak up for you. This takes ten seconds, and you can change it any time in Settings.</p>
      <ProfilePicker />
    </section>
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
