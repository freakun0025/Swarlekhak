import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { Mic, MessageSquare } from "lucide-react";
import { listenOnce, recognitionSupported } from "../lib/speech";

type Props = {
  /** Called with the raw command text. Return true if it was understood. */
  onCommand: (text: string, via: "command_box" | "browser_speech") => boolean;
  recognitionLang: string;
  onError: (message: string) => void;
};

export type CommandBarHandle = { focus: () => void; listen: () => void };

/**
 * Voice command input. Works three ways:
 *  1. Focus the Command box and dictate with Wispr Flow — the command runs as soon as the text arrives.
 *  2. Type a command and press Enter.
 *  3. Press "Speak a command" to use the browser's built-in speech recognition (fallback, not Wispr Flow).
 */
const CommandBar = forwardRef<CommandBarHandle, Props>(function CommandBar({ onCommand, recognitionLang, onError }, ref) {
  const [value, setValue] = useState("");
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const burstTimer = useRef<number | undefined>(undefined);
  const stopRef = useRef<() => void>(() => {});

  const run = (text: string, via: "command_box" | "browser_speech") => {
    if (!text.trim()) return;
    onCommand(text, via);
    setValue("");
  };

  const listen = async () => {
    if (listening) {
      stopRef.current();
      return;
    }
    if (!recognitionSupported()) {
      onError("This browser has no built-in speech recognition. Use Wispr Flow in the Command box, or type a command.");
      return;
    }
    setListening(true);
    setInterim("");
    const l = listenOnce(recognitionLang, setInterim);
    stopRef.current = l.stop;
    try {
      const r = await l.promise;
      if (!r.transcript) onError("I didn't hear a command. Please try again.");
      else run(r.transcript, "browser_speech");
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setListening(false);
      setInterim("");
    }
  };

  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus(), listen }));

  return (
    <div className="voice-dock" role="group" aria-label="Voice command controls">
      <div className="row">
        <label id="cmd-label" htmlFor="command-box">
          <MessageSquare aria-hidden="true" /> Voice command
        </label>
        <input
          id="command-box"
          ref={inputRef}
          value={value}
          autoComplete="off"
          spellCheck={false}
          placeholder="Dictate or type, e.g. “Next question”"
          aria-describedby="cmd-help"
          onChange={(e) => {
            const prev = value;
            const next = e.target.value;
            setValue(next);
            // Wispr Flow inserts a whole phrase at once; run it automatically after a short pause.
            window.clearTimeout(burstTimer.current);
            if (next.length - prev.length >= 3) {
              burstTimer.current = window.setTimeout(() => run(next, "command_box"), 700);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              window.clearTimeout(burstTimer.current);
              run(value, "command_box");
            }
          }}
        />
        <button type="button" className={`btn ${listening ? "btn-danger" : "btn-primary"}`} onClick={listen} aria-pressed={listening}>
          <Mic aria-hidden="true" /> {listening ? "Listening… press to stop" : "Speak a command"} <kbd>Alt+V</kbd>
        </button>
      </div>
      <p id="cmd-help" className="sr-only">
        Dictate a command here with Wispr Flow, or type it and press Enter. It runs automatically. “Speak a command” uses your
        browser’s built-in speech recognition, a fallback that is not Wispr Flow. Say “help” to hear all commands.
      </p>
      {interim && <p className="interim" aria-live="off">Hearing: {interim}</p>}
    </div>
  );
});

export default CommandBar;
