import { AArrowDown, AArrowUp, Contrast, Square, Type } from "lucide-react";
import { useApp, type Settings } from "../lib/app-context";

const THEMES: Array<{ id: Settings["theme"]; label: string }> = [
  { id: "light", label: "Light" },
  { id: "soft", label: "Soft cream" },
  { id: "dark", label: "Dark" },
  { id: "contrast", label: "High contrast" },
];

/** Always-visible quick accessibility controls. */
export default function A11yToolbar() {
  const { settings, updateSettings, announce, stop } = useApp();
  const setScale = (delta: number) => {
    const next = Math.min(200, Math.max(100, settings.textScale + delta));
    updateSettings({ textScale: next });
    announce(`Text size ${next} percent.`, { speak: false });
  };
  const nextTheme = () => {
    const i = THEMES.findIndex((t) => t.id === settings.theme);
    const t = THEMES[(i + 1) % THEMES.length];
    updateSettings({ theme: t.id });
    announce(`${t.label} colours.`);
  };
  const toggleReading = () => {
    const on = !(settings.font === "opendyslexic" && settings.extraSpacing);
    updateSettings(on ? { font: "opendyslexic", extraSpacing: true } : { font: "atkinson", extraSpacing: false });
    announce(on ? "Easy-reading font and spacing on." : "Easy-reading font and spacing off.");
  };
  const theme = THEMES.find((t) => t.id === settings.theme)!;
  const easyReading = settings.font === "opendyslexic" && settings.extraSpacing;

  return (
    <div className="a11y-toolbar" role="toolbar" aria-label="Accessibility controls">
      <div className="tb-group" role="group" aria-label={`Text size, now ${settings.textScale} percent`}>
        <button className="tb-btn" onClick={() => setScale(-15)} disabled={settings.textScale <= 100} aria-label="Smaller text">
          <AArrowDown aria-hidden="true" />
        </button>
        <span className="tb-value" aria-hidden="true">{settings.textScale}%</span>
        <button className="tb-btn" onClick={() => setScale(15)} disabled={settings.textScale >= 200} aria-label="Bigger text">
          <AArrowUp aria-hidden="true" />
        </button>
      </div>
      <button className="tb-btn tb-wide" onClick={nextTheme} aria-label={`Colours: ${theme.label}. Press to change.`}>
        <Contrast aria-hidden="true" /> <span>{theme.label}</span>
      </button>
      <button className="tb-btn tb-wide" onClick={toggleReading} aria-pressed={easyReading} aria-label="Easy reading font and spacing">
        <Type aria-hidden="true" /> <span>Easy reading</span>
      </button>
      <button className="tb-btn tb-wide tb-stop" onClick={stop} aria-label="Stop audio (Escape key)">
        <Square aria-hidden="true" fill="currentColor" /> <span>Stop audio</span>
      </button>
    </div>
  );
}
