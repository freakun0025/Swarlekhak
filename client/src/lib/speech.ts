// Text-to-speech (browser speechSynthesis) and the optional browser speech-recognition fallback.
// NOTE: Wispr Flow is NOT used through this file. Wispr Flow is a separate desktop/mobile app
// that types dictated text into whatever text field is focused. This file only provides
// (a) read-aloud and (b) a clearly labelled fallback recogniser built into Chrome/Edge/Safari.

let voicesCache: SpeechSynthesisVoice[] = [];

export function ttsSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!ttsSupported()) return Promise.resolve([]);
  const v = speechSynthesis.getVoices();
  if (v.length) {
    voicesCache = v;
    return Promise.resolve(v);
  }
  return new Promise((resolve) => {
    const done = () => {
      voicesCache = speechSynthesis.getVoices();
      resolve(voicesCache);
    };
    speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1500);
  });
}

export function voicesFor(lang: string): SpeechSynthesisVoice[] {
  const base = lang.split("-")[0].toLowerCase();
  const norm = (s: string) => s.replace("_", "-").toLowerCase();
  const exact = voicesCache.filter((v) => norm(v.lang) === lang.toLowerCase());
  const sameBase = voicesCache.filter((v) => norm(v.lang).split("-")[0] === base && !exact.includes(v));
  return [...exact, ...sameBase];
}

export type SpeakOptions = { lang: string; rate?: number; voiceURI?: string | null };

let speakToken = 0;

/** Speak text. Resolves when finished or interrupted. Cancels anything already speaking. */
export function speak(text: string, opts: SpeakOptions): Promise<void> {
  if (!ttsSupported() || !text.trim()) return Promise.resolve();
  speechSynthesis.cancel();
  const token = ++speakToken;
  // Long texts are split into sentences: some browsers stop speaking after ~15 seconds of one utterance.
  const chunks = splitSentences(text).flatMap((s) => (s.length > 220 ? s.match(/.{1,200}(\s|$)/g) ?? [s] : [s]));
  const voice =
    (opts.voiceURI && voicesCache.find((v) => v.voiceURI === opts.voiceURI)) || voicesFor(opts.lang)[0] || null;
  return new Promise((resolve) => {
    let i = 0;
    const next = () => {
      if (token !== speakToken || i >= chunks.length) return resolve();
      const u = new SpeechSynthesisUtterance(chunks[i++]);
      u.lang = voice?.lang ?? opts.lang;
      if (voice) u.voice = voice;
      u.rate = opts.rate ?? 1;
      u.onend = next;
      u.onerror = () => resolve();
      speechSynthesis.speak(u);
    };
    next();
  });
}

export function stopSpeaking() {
  speakToken++;
  if (ttsSupported()) speechSynthesis.cancel();
}

/** Split text into sentences, keeping sentence-ending punctuation (supports Latin, Devanagari ।, CJK 。, Arabic ؟). */
export function splitSentences(text: string): string[] {
  const parts = text.match(/[^.!?।。！？؟\n]+[.!?।。！？؟]*["')\]]*\s*|\n+/g) ?? [];
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Character range [start, end) of the last sentence in text, or null if empty. */
export function lastSentenceRange(text: string): [number, number] | null {
  const trimmedEnd = text.replace(/\s+$/, "").length;
  if (trimmedEnd === 0) return null;
  const body = text.slice(0, trimmedEnd);
  // find the end of the previous sentence (ignore the final terminator)
  const searchIn = body.replace(/[.!?।。！？؟"')\]]+$/, "");
  const re = /[.!?।。！？؟\n]/g;
  let lastIdx = -1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(searchIn))) lastIdx = m.index;
  let start = lastIdx + 1;
  while (start < trimmedEnd && /\s/.test(body[start])) start++;
  return [start, trimmedEnd];
}

// ---------------- Browser speech recognition (fallback only) ----------------

type RecognitionResult = { transcript: string; confidence: number };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecognition = any;

export function recognitionSupported(): boolean {
  return typeof window !== "undefined" && Boolean((window as AnyRecognition).SpeechRecognition || (window as AnyRecognition).webkitSpeechRecognition);
}

/** Listen once and return the best transcript with its confidence (0 when the browser does not report it). */
export function listenOnce(lang: string, onInterim?: (t: string) => void): { promise: Promise<RecognitionResult>; stop: () => void } {
  const Ctor = (window as AnyRecognition).SpeechRecognition || (window as AnyRecognition).webkitSpeechRecognition;
  if (!Ctor) {
    return { promise: Promise.reject(new Error("Speech recognition is not available in this browser.")), stop: () => {} };
  }
  const rec: AnyRecognition = new Ctor();
  rec.lang = lang;
  rec.interimResults = Boolean(onInterim);
  rec.continuous = false;
  rec.maxAlternatives = 1;
  const promise = new Promise<RecognitionResult>((resolve, reject) => {
    let finalText = "";
    let conf = 0;
    rec.onresult = (e: AnyRecognition) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          finalText += r[0].transcript;
          conf = r[0].confidence ?? 0;
        } else interim += r[0].transcript;
      }
      if (interim && onInterim) onInterim(interim);
    };
    rec.onerror = (e: AnyRecognition) => {
      const map: Record<string, string> = {
        "no-speech": "I didn't hear anything. Please try again.",
        "audio-capture": "No microphone was found.",
        "not-allowed": "Microphone permission was blocked. Allow the microphone in your browser settings.",
        network: "Speech recognition needs an internet connection.",
        "language-not-supported": "This browser cannot recognise speech in the selected language.",
      };
      reject(new Error(map[e.error] ?? `Speech recognition error: ${e.error}`));
    };
    rec.onend = () => resolve({ transcript: finalText.trim(), confidence: conf });
  });
  rec.start();
  return { promise, stop: () => rec.stop() };
}
