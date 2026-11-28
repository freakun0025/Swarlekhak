import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type User } from "./api";
import { loadVoices, speak, stopSpeaking } from "./speech";

export type Settings = {
  textScale: number; // percentage
  theme: "light" | "dark" | "contrast";
  speechRate: number;
  speakAnnouncements: boolean;
  autoReadBack: boolean;
  voiceByLang: Record<string, string>; // lang -> voiceURI
  uiSpeechLang: string; // language used for spoken prompts/announcements
};

const DEFAULTS: Settings = {
  textScale: 115,
  theme: "light",
  speechRate: 0.95,
  speakAnnouncements: true,
  autoReadBack: true,
  voiceByLang: {},
  uiSpeechLang: "en-IN",
};

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem("swar_settings");
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    /* storage unavailable */
  }
  return DEFAULTS;
}

type Ctx = {
  user: User | null;
  setUser: (u: User | null) => void;
  loadingUser: boolean;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  /** Show a message in the live region and (optionally) speak it. Resolves when speech ends. */
  announce: (text: string, opts?: { speak?: boolean; lang?: string; assertive?: boolean }) => Promise<void>;
  /** Read content aloud in a given language (always spoken, regardless of announcement setting). */
  readAloud: (text: string, lang: string) => Promise<void>;
  stop: () => void;
  liveMessage: { text: string; assertive: boolean; n: number };
};

const AppContext = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [liveMessage, setLive] = useState({ text: "", assertive: false, n: 0 });
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    loadVoices();
    api<{ user: User | null }>("/auth/me")
      .then((r) => setUser(r.user))
      .catch(() => setUser(null))
      .finally(() => setLoadingUser(false));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("swar_settings", JSON.stringify(settings));
    } catch {
      /* ignore */
    }
    document.documentElement.style.fontSize = `${settings.textScale}%`;
    document.documentElement.dataset.theme = settings.theme;
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), []);

  const readAloud = useCallback((text: string, lang: string) => {
    const s = settingsRef.current;
    return speak(text, { lang, rate: s.speechRate, voiceURI: s.voiceByLang[lang] ?? null });
  }, []);

  const announce = useCallback(
    (text: string, opts: { speak?: boolean; lang?: string; assertive?: boolean } = {}) => {
      setLive((m) => ({ text, assertive: Boolean(opts.assertive), n: m.n + 1 }));
      const s = settingsRef.current;
      if (opts.speak === false || !s.speakAnnouncements) return Promise.resolve();
      return readAloud(text, opts.lang ?? s.uiSpeechLang);
    },
    [readAloud],
  );

  const value = useMemo(
    () => ({ user, setUser, loadingUser, settings, updateSettings, announce, readAloud, stop: stopSpeaking, liveMessage }),
    [user, loadingUser, settings, updateSettings, announce, readAloud, liveMessage],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const c = useContext(AppContext);
  if (!c) throw new Error("useApp outside provider");
  return c;
}
