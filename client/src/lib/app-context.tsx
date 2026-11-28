import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type User } from "./api";
import { loadVoices, speak, stopSpeaking } from "./speech";

export type Settings = {
  textScale: number; // percentage
  theme: "light" | "soft" | "dark" | "contrast";
  font: "atkinson" | "opendyslexic" | "system";
  extraSpacing: boolean; // WCAG 1.4.12 text-spacing values, helps dyslexia and low vision
  showShortcuts: boolean; // show keyboard shortcut hints on buttons
  speechRate: number;
  speakAnnouncements: boolean;
  autoReadBack: boolean;
  voiceByLang: Record<string, string>; // lang -> voiceURI
  uiSpeechLang: string; // language used for spoken prompts/announcements
  profileChosen: boolean; // has the "What helps you?" step been completed
};

const DEFAULTS: Settings = {
  textScale: 115,
  theme: "light",
  font: "atkinson",
  extraSpacing: false,
  showShortcuts: false,
  speechRate: 0.95,
  speakAnnouncements: true,
  autoReadBack: true,
  voiceByLang: {},
  uiSpeechLang: "en-IN",
  profileChosen: false,
};

/** One-tap accessibility profiles. Each can be combined; the user can fine-tune in Settings. */
export const PROFILES: Array<{ id: string; title: string; description: string; icon: string; patch: Partial<Settings> }> = [
  {
    id: "low-vision",
    title: "I have low vision",
    description: "Very large text and high-contrast colours. Everything is still read aloud.",
    icon: "Eye",
    patch: { textScale: 160, theme: "contrast", font: "atkinson" },
  },
  {
    id: "screen-reader",
    title: "I am blind / use a screen reader",
    description: "Your screen reader announces status changes; the app only speaks questions and answers.",
    icon: "Headphones",
    patch: { speakAnnouncements: false, autoReadBack: true, showShortcuts: true },
  },
  {
    id: "dyslexia",
    title: "I have dyslexia or find reading hard",
    description: "Dyslexia-friendly font, extra spacing, soft cream background, slower reading voice.",
    icon: "BookOpen",
    patch: { font: "opendyslexic", extraSpacing: true, theme: "soft", speechRate: 0.85, textScale: 125 },
  },
  {
    id: "motor",
    title: "I have limited hand movement",
    description: "Bigger buttons and visible keyboard shortcuts. Use voice commands for everything.",
    icon: "Hand",
    patch: { textScale: 135, showShortcuts: true },
  },
];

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
    const root = document.documentElement;
    root.style.fontSize = `${settings.textScale}%`;
    root.dataset.theme = settings.theme;
    root.dataset.font = settings.font;
    root.dataset.spacing = settings.extraSpacing ? "extra" : "normal";
    root.dataset.shortcuts = settings.showShortcuts ? "show" : "hide";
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
