import { useEffect, useState } from "react";
import { api, type User } from "../lib/api";
import { useApp } from "../lib/app-context";
import { LANGUAGES, languageName } from "../lib/languages";
import { loadVoices, recognitionSupported, voicesFor } from "../lib/speech";
import { Volume2 } from "lucide-react";
import ProfilePicker from "../components/ProfilePicker";

const SAMPLE: Record<string, string> = {
  hi: "नमस्ते, मैं स्वरलेखक हूँ।",
  bn: "নমস্কার, আমি স্বরলেখক।",
  ta: "வணக்கம், நான் ஸ்வரலேகக்.",
  te: "నమస్కారం, నేను స్వరలేఖక్.",
  mr: "नमस्कार, मी स्वरलेखक आहे.",
  es: "Hola, soy SwarLekhak.",
  fr: "Bonjour, je suis SwarLekhak.",
  de: "Hallo, ich bin SwarLekhak.",
  ar: "مرحبا، أنا سوارليكهاك.",
  zh: "你好，我是 SwarLekhak。",
  ja: "こんにちは、SwarLekhak です。",
};

export default function SettingsPage() {
  const { user, setUser, settings, updateSettings, announce, readAloud } = useApp();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [lang, setLang] = useState(user?.preferred_language ?? "en-IN");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    loadVoices().then(setVoices);
  }, []);

  const saveLang = async (code: string) => {
    setLang(code);
    try {
      const r = await api<{ user: User }>("/auth/me", { method: "PATCH", json: { preferredLanguage: code } });
      setUser(r.user);
      setSaved(`Preferred language saved: ${languageName(code)}.`);
      announce(`Preferred language saved: ${languageName(code)}.`);
    } catch (e) {
      setSaved((e as Error).message);
    }
  };

  const langVoices = voices.length ? voicesFor(lang) : [];
  const sample = SAMPLE[lang.split("-")[0]] ?? "Hello, I am SwarLekhak, your voice scribe.";

  return (
    <section className="narrow">
      <h1>Settings</h1>

      <div className="card">
        <ProfilePicker compact />
        <p className="hint">Tip: you can also change text size, colours and the easy-reading font from the bar at the top of every page.</p>
      </div>

      <div className="card">
        <h2>Language</h2>
        <label htmlFor="pref-lang">My preferred language (for answers and Study Mode)</label>
        <select id="pref-lang" value={lang} onChange={(e) => saveLang(e.target.value)}>
          {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
        </select>
        {saved && <p role="status">{saved}</p>}

        <label htmlFor="voice-pick">Reading voice for {languageName(lang)}</label>
        {langVoices.length ? (
          <select id="voice-pick" value={settings.voiceByLang[lang] ?? ""}
            onChange={(e) => updateSettings({ voiceByLang: { ...settings.voiceByLang, [lang]: e.target.value } })}>
            <option value="">Automatic</option>
            {langVoices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
          </select>
        ) : (
          <p className="callout warn">
            This device has no text-to-speech voice for {languageName(lang)}. Questions and answers in this language may be read
            with a different voice or not at all. On Windows, add a voice under Settings → Time & language → Speech; on Android,
            install the language in Google Text-to-speech; Chrome on desktop also offers Google voices for many languages.
          </p>
        )}
        <button className="btn btn-secondary" onClick={() => readAloud(sample, lang)}><Volume2 aria-hidden="true" /> Test voice</button>
      </div>

      <div className="card">
        <h2>Speech</h2>
        <label htmlFor="rate">Reading speed: {settings.speechRate.toFixed(2)}×</label>
        <input id="rate" type="range" min={0.5} max={1.8} step={0.05} value={settings.speechRate}
          onChange={(e) => updateSettings({ speechRate: Number(e.target.value) })} />
        <label className="checkbox">
          <input type="checkbox" checked={settings.autoReadBack} onChange={(e) => updateSettings({ autoReadBack: e.target.checked })} />
          In exams, read back each dictated passage automatically
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={settings.speakAnnouncements} onChange={(e) => updateSettings({ speakAnnouncements: e.target.checked })} />
          Speak status announcements (turn off if your screen reader already reads them)
        </label>
        <label htmlFor="ui-lang">Voice used for app prompts</label>
        <select id="ui-lang" value={settings.uiSpeechLang} onChange={(e) => updateSettings({ uiSpeechLang: e.target.value })}>
          {LANGUAGES.filter((l) => l.code.startsWith("en")).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
        </select>
        <p className="hint">App prompts (like “Answer confirmed”) are in English for now. Questions and your answers are read in their own language.</p>
      </div>

      <div className="card">
        <h2>Display</h2>
        <label htmlFor="scale">Text size: {settings.textScale}%</label>
        <input id="scale" type="range" min={100} max={200} step={5} value={settings.textScale}
          onChange={(e) => updateSettings({ textScale: Number(e.target.value) })} />
        <fieldset>
          <legend>Colours</legend>
          {([
            ["light", "Light"],
            ["soft", "Soft cream (reduces glare; often helps with dyslexia)"],
            ["dark", "Dark"],
            ["contrast", "High contrast (yellow on black)"],
          ] as const).map(([t, label]) => (
            <label key={t} className="checkbox">
              <input type="radio" name="theme" checked={settings.theme === t} onChange={() => updateSettings({ theme: t })} />
              {label}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Reading font</legend>
          {([
            ["atkinson", "Atkinson Hyperlegible (designed for low vision)"],
            ["opendyslexic", "OpenDyslexic (designed for dyslexia)"],
            ["system", "My device’s standard font"],
          ] as const).map(([f, label]) => (
            <label key={f} className="checkbox">
              <input type="radio" name="font" checked={settings.font === f} onChange={() => updateSettings({ font: f })} />
              {label}
            </label>
          ))}
        </fieldset>
        <label className="checkbox">
          <input type="checkbox" checked={settings.extraSpacing} onChange={(e) => updateSettings({ extraSpacing: e.target.checked })} />
          Extra space between letters, words and lines
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={settings.showShortcuts} onChange={(e) => updateSettings({ showShortcuts: e.target.checked })} />
          Show keyboard shortcuts on buttons
        </label>
      </div>

      <div className="card">
        <h2>What this device supports</h2>
        <ul>
          <li>Text-to-speech voices installed: {voices.length || "none detected"}</li>
          <li>Browser speech recognition (fallback dictation): {recognitionSupported() ? "available" : "not available in this browser"}</li>
          <li>Wispr Flow: runs as a separate app on your computer or phone; it types into any focused text box, including SwarLekhak’s answer box.</li>
        </ul>
        <details>
          <summary>Voice availability by language on this device</summary>
          <table className="help-table">
            <thead><tr><th scope="col">Language</th><th scope="col">Reading voice on this device</th></tr></thead>
            <tbody>
              {LANGUAGES.map((l) => (
                <tr key={l.code}><td>{l.name}</td><td>{voices.length && voicesFor(l.code).length ? "Yes" : "No"}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
    </section>
  );
}
