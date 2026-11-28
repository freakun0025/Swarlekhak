import { useState } from "react";
import { BookOpen, Eye, Hand, Headphones, type LucideIcon } from "lucide-react";
import { PROFILES, useApp, type Settings } from "../lib/app-context";

const ICONS: Record<string, LucideIcon> = { Eye, Headphones, BookOpen, Hand };

/** "What helps you?" — one-tap accessibility profiles. Used at first sign-in and in Settings. */
export default function ProfilePicker({ onDone, compact = false }: { onDone?: () => void; compact?: boolean }) {
  const { updateSettings, announce } = useApp();
  const [picked, setPicked] = useState<string[]>([]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const apply = () => {
    const patch: Partial<Settings> = {};
    for (const p of PROFILES) if (picked.includes(p.id)) Object.assign(patch, p.patch);
    // Larger text wins when several profiles are combined.
    const scales = PROFILES.filter((p) => picked.includes(p.id)).map((p) => p.patch.textScale ?? 0);
    if (scales.length) patch.textScale = Math.max(...scales, 115);
    updateSettings({ ...patch, profileChosen: true });
    announce(picked.length ? "Your settings are saved. You can change them any time in Settings." : "Using standard settings.");
    onDone?.();
  };

  return (
    <div className={`profile-picker ${compact ? "compact" : ""}`}>
      <fieldset>
        <legend>{compact ? "Quick setup" : "What helps you? Choose any that apply."}</legend>
        <div className="profile-grid">
          {PROFILES.map((p) => {
            const Icon = ICONS[p.icon];
            const on = picked.includes(p.id);
            return (
              <label key={p.id} className={`profile-card ${on ? "on" : ""}`}>
                <input type="checkbox" checked={on} onChange={() => toggle(p.id)} />
                <span className="profile-icon" aria-hidden="true"><Icon /></span>
                <span className="profile-text">
                  <strong>{p.title}</strong>
                  <span>{p.description}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="button-row">
        <button className="btn btn-primary btn-lg" onClick={apply}>
          {picked.length ? "Apply and continue" : "Continue with standard settings"}
        </button>
      </div>
    </div>
  );
}
