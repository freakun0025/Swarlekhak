// Exam Mode. INTEGRITY: nothing on this page calls an AI service. Answers are stored exactly
// as dictated (via Wispr Flow or the browser fallback) or typed, with a revision history.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError, type Answer, type AttemptDetail, type Exam } from "../lib/api";
import { useApp } from "../lib/app-context";
import { COMMAND_HELP, parseCommand, type CommandId } from "../lib/commands";
import { languageName, LANGUAGES } from "../lib/languages";
import { lastSentenceRange, listenOnce, recognitionSupported, splitSentences, stopSpeaking } from "../lib/speech";
import CommandBar, { type CommandBarHandle } from "../components/CommandBar";
import {
  ArrowRight, Check, CheckCircle2, ChevronLeft, ChevronRight, Circle, CircleAlert, Clock, Ear, Eraser, HelpCircle,
  Languages, ListChecks, Mic, PenLine, Play, Replace, Save, ScrollText, Send, Undo2, Volume2, type LucideIcon,
} from "lucide-react";

type ExamInfo = Exam & { question_count: number };
type SaveState = { saving: boolean; savedAt: string | null; error: string | null };
type Source = "wispr_or_keyboard" | "browser_speech" | "voice_command_edit";
type Part = [text: string, lang: string];

const LOW_CONFIDENCE = 0.55;

function fmtTime(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}
function spokenTime(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r} seconds`;
  return `${m} minute${m === 1 ? "" : "s"}${r ? ` and ${r} seconds` : ""}`;
}
function clock(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export default function ExamRoomPage() {
  const { examId } = useParams();
  const { user, settings, announce, readAloud } = useApp();

  const [info, setInfo] = useState<ExamInfo | null>(null);
  const [detail, setDetail] = useState<AttemptDetail | null>(null);
  const [loadError, setLoadError] = useState("");
  const [answerLang, setAnswerLang] = useState(user?.preferred_language ?? "en-IN");
  const [starting, setStarting] = useState(false);
  const [index, setIndex] = useState(0);
  const [texts, setTexts] = useState<Record<number, string>>({});
  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const [saveState, setSaveState] = useState<Record<number, SaveState>>({});
  const [showSubmit, setShowSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [unclear, setUnclear] = useState<{ transcript: string; confidence: number } | null>(null);
  const [dictating, setDictating] = useState(false);
  const [interim, setInterim] = useState("");
  const [now, setNow] = useState(Date.now());
  const [showHelp, setShowHelp] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const commandRef = useRef<CommandBarHandle>(null);
  const saveTimers = useRef<Record<number, number>>({});
  const pendingSource = useRef<Record<number, Source>>({});
  const undoStack = useRef<Record<number, string[]>>({});
  const readBackTimer = useRef<number | undefined>(undefined);
  const insertedSinceReadBack = useRef("");
  const hintGiven = useRef<Set<number>>(new Set());
  const seq = useRef(0);
  const clockOffset = useRef(0);
  const warned = useRef<Set<number>>(new Set());
  const stopDictation = useRef<() => void>(() => {});
  const textsRef = useRef(texts);
  textsRef.current = texts;

  const attempt = detail?.attempt ?? null;
  const exam = detail?.exam ?? info;
  const questions = detail?.questions ?? [];
  const q = questions[index];
  const qLang = exam?.language ?? "en-IN";
  const aLang = attempt?.answer_language ?? answerLang;
  const submitted = Boolean(attempt?.submitted_at);
  const active = Boolean(attempt && !submitted);
  const commandLang = aLang.startsWith("hi") ? "hi-IN" : settings.uiSpeechLang;

  // ---------- speaking helpers (sequenced so a new action interrupts the old one) ----------
  const say = useCallback(
    async (parts: Part[], opts: { force?: boolean } = {}) => {
      const my = ++seq.current;
      const text = parts.map((p) => p[0]).join(" ");
      announce(text, { speak: false });
      if (!opts.force && !settings.speakAnnouncements) return;
      for (const [t, lang] of parts) {
        if (seq.current !== my) return;
        await readAloud(t, lang);
      }
    },
    [announce, readAloud, settings.speakAnnouncements],
  );
  const ui = (t: string): Part => [t, settings.uiSpeechLang];
  const stopAll = useCallback(() => {
    seq.current++;
    stopSpeaking();
  }, []);

  // ---------- loading ----------
  const applyDetail = useCallback((d: AttemptDetail) => {
    setDetail(d);
    clockOffset.current = new Date(d.serverTime).getTime() - Date.now();
    const t: Record<number, string> = {};
    const a: Record<number, Answer> = {};
    for (const ans of d.answers) {
      t[ans.question_id] = ans.text;
      a[ans.question_id] = ans;
    }
    setTexts(t);
    setAnswers(a);
  }, []);

  useEffect(() => {
    api<{ exam: ExamInfo; latestAttempt: AttemptDetail | null }>(`/exams/${examId}`)
      .then((r) => {
        setInfo(r.exam);
        if (r.latestAttempt) applyDetail(r.latestAttempt);
      })
      .catch((e) => setLoadError(e.message));
  }, [examId, applyDetail]);

  // ---------- timer ----------
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  const remaining = attempt ? new Date(attempt.deadline_at).getTime() - (now + clockOffset.current) : 0;

  // ---------- saving ----------
  const flushSave = useCallback(
    async (qid: number) => {
      window.clearTimeout(saveTimers.current[qid]);
      delete saveTimers.current[qid];
      if (!attempt || attempt.submitted_at) return;
      const text = textsRef.current[qid] ?? "";
      const source = pendingSource.current[qid] ?? "wispr_or_keyboard";
      setSaveState((s) => ({ ...s, [qid]: { ...(s[qid] ?? { savedAt: null }), saving: true, error: null } }));
      try {
        const r = await api<{ status: "draft" | "confirmed"; updated_at: string }>(`/attempts/${attempt.id}/answers/${qid}`, {
          method: "PUT",
          json: { text, source },
        });
        setAnswers((a) => ({ ...a, [qid]: { ...(a[qid] ?? ({ question_id: qid, confirmed_text: null, confirmed_at: null, revision_count: 0 } as Answer)), text, status: r.status, updated_at: r.updated_at } }));
        setSaveState((s) => ({ ...s, [qid]: { saving: false, savedAt: r.updated_at, error: null } }));
      } catch (e) {
        const msg = (e as Error).message;
        setSaveState((s) => ({ ...s, [qid]: { ...(s[qid] ?? { savedAt: null }), saving: false, error: msg } }));
        if (e instanceof ApiError && e.status === 409) reload();
        else announce(`Could not save: ${msg}`, { assertive: true });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [attempt, announce],
  );

  const flushAll = useCallback(async () => {
    await Promise.all(Object.keys(saveTimers.current).map((k) => flushSave(Number(k))));
  }, [flushSave]);

  const reload = useCallback(async () => {
    if (!attempt) return;
    const d = await api<AttemptDetail>(`/attempts/${attempt.id}`);
    applyDetail(d);
  }, [attempt, applyDetail]);

  const lastUndoPush = useRef<Record<number, { at: number; typing: boolean } | undefined>>({});
  const setAnswerText = useCallback(
    (qid: number, text: string, source: Source, opts: { recordUndo?: boolean } = {}) => {
      const prevText = textsRef.current[qid] ?? "";
      if (opts.recordUndo !== false && prevText !== text) {
        // Group consecutive keystrokes into one undo step; every dictation or command edit is its own step.
        const last = lastUndoPush.current[qid];
        const isTyping = source === "wispr_or_keyboard" && Math.abs(text.length - prevText.length) < 3;
        if (!isTyping || !last?.typing || Date.now() - last.at > 1500) {
          const stack = (undoStack.current[qid] ??= []);
          stack.push(prevText);
          if (stack.length > 100) stack.shift();
        }
        lastUndoPush.current[qid] = { at: Date.now(), typing: isTyping };
      }
      setTexts((t) => ({ ...t, [qid]: text }));
      textsRef.current = { ...textsRef.current, [qid]: text };
      pendingSource.current[qid] = source;
      window.clearTimeout(saveTimers.current[qid]);
      saveTimers.current[qid] = window.setTimeout(() => flushSave(qid), 900);
    },
    [flushSave],
  );

  // ---------- reading questions & answers ----------
  const questionParts = useCallback(
    (i: number): Part[] => {
      const qq = questions[i];
      if (!qq) return [];
      return [ui(`Question ${i + 1} of ${questions.length}, ${qq.marks} mark${qq.marks === 1 ? "" : "s"}.`), [qq.text, qLang]];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [questions, qLang, settings.uiSpeechLang],
  );

  const answerStatusPart = (qid: number): Part | null => {
    const a = answers[qid];
    const text = texts[qid] ?? "";
    if (!text.trim()) return ui("No answer yet. Dictate your answer into the answer box.");
    if (a?.status === "confirmed" && a.confirmed_text === text) return ui("Your answer is confirmed.");
    return ui("You have an unconfirmed draft answer.");
  };

  const goTo = useCallback(
    async (i: number, opts: { speak?: boolean } = {}) => {
      if (i < 0 || i >= questions.length) {
        say([ui(i < 0 ? "This is the first question." : "This is the last question. Say submit examination when you are ready.")]);
        return;
      }
      if (q) flushSave(q.id);
      setIndex(i);
      setUnclear(null);
      insertedSinceReadBack.current = "";
      const status = answerStatusPart(questions[i].id);
      if (opts.speak !== false) say([...questionParts(i), ...(status ? [status] : [])], { force: true });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [questions, q, flushSave, questionParts, say, answers, texts],
  );

  const readAnswer = useCallback(() => {
    if (!q) return;
    const text = texts[q.id] ?? "";
    if (!text.trim()) return say([ui("Your answer is empty.")], { force: true });
    say([ui(`Your answer to question ${index + 1}:`), [text, aLang]], { force: true });
  }, [q, texts, index, aLang, say]); // eslint-disable-line react-hooks/exhaustive-deps

  const readLastSentence = () => {
    if (!q) return;
    const text = texts[q.id] ?? "";
    const r = lastSentenceRange(text);
    if (!r) return say([ui("Your answer is empty.")], { force: true });
    say([ui("Last sentence:"), [text.slice(r[0], r[1]), aLang]], { force: true });
  };

  // ---------- editing commands ----------
  const selectLastSentence = () => {
    if (!q) return;
    const text = texts[q.id] ?? "";
    const r = lastSentenceRange(text);
    if (!r) return say([ui("There is no sentence to change yet.")], { force: true });
    const ta = textareaRef.current;
    if (ta) {
      ta.focus();
      ta.setSelectionRange(r[0], r[1]);
    }
    say(
      [ui("The last sentence is selected:"), [text.slice(r[0], r[1]), aLang], ui("Dictate the new sentence now. It will replace the selected one.")],
      { force: true },
    );
  };

  const deleteLastSentence = () => {
    if (!q) return;
    const text = texts[q.id] ?? "";
    const r = lastSentenceRange(text);
    if (!r) return say([ui("There is no sentence to delete.")], { force: true });
    const removed = text.slice(r[0], r[1]);
    setAnswerText(q.id, text.slice(0, r[0]).replace(/\s+$/, "") + (text.slice(0, r[0]).trim() ? " " : ""), "voice_command_edit");
    say([ui("Deleted the last sentence:"), [removed, aLang], ui("Say undo to bring it back.")], { force: true });
  };

  const undo = () => {
    if (!q) return;
    const stack = undoStack.current[q.id];
    const prev = stack?.pop();
    if (prev === undefined) return say([ui("Nothing to undo.")], { force: true });
    setAnswerText(q.id, prev, "voice_command_edit", { recordUndo: false });
    lastUndoPush.current[q.id] = undefined;
    say([ui("Undone. Your answer is back to the previous version.")], { force: true });
  };

  const confirmAnswer = async () => {
    if (!q || !attempt) return;
    const text = texts[q.id] ?? "";
    if (!text.trim()) return say([ui("The answer is empty. Dictate an answer before confirming.")], { force: true });
    window.clearTimeout(saveTimers.current[q.id]);
    delete saveTimers.current[q.id];
    try {
      const r = await api<{ confirmed_at: string }>(`/attempts/${attempt.id}/answers/${q.id}/confirm`, { method: "POST", json: { text } });
      setAnswers((a) => ({
        ...a,
        [q.id]: { ...(a[q.id] ?? ({ question_id: q.id, revision_count: 0 } as Answer)), text, status: "confirmed", confirmed_text: text, confirmed_at: r.confirmed_at, updated_at: r.confirmed_at },
      }));
      setSaveState((s) => ({ ...s, [q.id]: { saving: false, savedAt: r.confirmed_at, error: null } }));
      const nextHint = index < questions.length - 1 ? "Say next question to continue." : "This was the last question. Say submit examination when you are ready.";
      say([ui(`Answer to question ${index + 1} confirmed and saved at ${clock(r.confirmed_at)}. ${nextHint}`)], { force: true });
    } catch (e) {
      say([ui(`Could not confirm the answer. ${(e as Error).message}`)], { force: true });
      if (e instanceof ApiError && e.status === 409) reload();
    }
  };

  const insertAtSelection = (insert: string, source: Source) => {
    if (!q) return;
    const ta = textareaRef.current;
    const text = texts[q.id] ?? "";
    const start = ta ? ta.selectionStart : text.length;
    const end = ta ? ta.selectionEnd : text.length;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const needsSpace = before && !/\s$/.test(before);
    const piece = (needsSpace ? " " : "") + insert;
    const next = before + piece + after;
    setAnswerText(q.id, next, source);
    requestAnimationFrame(() => {
      if (ta) {
        const pos = (before + piece).length;
        ta.focus();
        ta.setSelectionRange(pos, pos);
      }
    });
    scheduleReadBack(insert);
  };

  // ---------- read-back after dictation ----------
  const scheduleReadBack = (inserted: string) => {
    if (!settings.autoReadBack || !q) return;
    insertedSinceReadBack.current = (insertedSinceReadBack.current + " " + inserted).trim();
    window.clearTimeout(readBackTimer.current);
    readBackTimer.current = window.setTimeout(() => {
      const chunk = insertedSinceReadBack.current;
      insertedSinceReadBack.current = "";
      if (!chunk) return;
      const parts: Part[] = [ui("You said:"), [chunk, aLang]];
      if (!hintGiven.current.has(q.id)) {
        hintGiven.current.add(q.id);
        parts.push(ui("Say read my answer, change the last sentence, or confirm answer."));
      }
      say(parts, { force: true });
    }, 1400);
  };

  const onTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (!q) return;
    const prev = texts[q.id] ?? "";
    const next = e.target.value;
    setAnswerText(q.id, next, "wispr_or_keyboard");
    // Wispr Flow (and paste) insert a whole phrase in one input event. Typing adds one character at a time.
    if (next.length - prev.length >= 12) {
      let s = 0;
      while (s < prev.length && prev[s] === next[s]) s++;
      let ePrev = prev.length;
      let eNext = next.length;
      while (ePrev > s && eNext > s && prev[ePrev - 1] === next[eNext - 1]) {
        ePrev--;
        eNext--;
      }
      const inserted = next.slice(s, eNext).trim();
      if (inserted) scheduleReadBack(inserted);
    }
  };

  // ---------- browser speech fallback for answers ----------
  const browserDictate = async () => {
    if (dictating) {
      stopDictation.current();
      return;
    }
    if (!recognitionSupported()) {
      return say([ui("This browser has no built-in speech recognition. Please use Wispr Flow, or type your answer.")], { force: true });
    }
    stopAll();
    setUnclear(null);
    setDictating(true);
    const l = listenOnce(aLang, setInterim);
    stopDictation.current = l.stop;
    try {
      const r = await l.promise;
      if (!r.transcript) {
        say([ui("I didn't hear anything. Please try again.")], { force: true });
      } else if (r.confidence > 0 && r.confidence < LOW_CONFIDENCE) {
        setUnclear(r);
        say([ui("I'm not sure I heard you correctly. I heard:"), [r.transcript, aLang], ui("Press Insert anyway to keep it, or Try again.")], { force: true });
      } else {
        insertAtSelection(r.transcript, "browser_speech");
      }
    } catch (e) {
      say([ui((e as Error).message)], { force: true });
    } finally {
      setDictating(false);
      setInterim("");
    }
  };

  // ---------- start / submit ----------
  const start = async () => {
    setStarting(true);
    try {
      const d = await api<AttemptDetail>(`/exams/${examId}/attempts`, { method: "POST", json: { answerLanguage: answerLang } });
      applyDetail(d);
      setIndex(0);
      const first = d.questions[0];
      const parts: Part[] = [
        ui(`Examination started. You have ${d.exam.duration_minutes} minutes. Instructions:`),
        [d.exam.instructions, d.exam.language],
        ui(`Question 1 of ${d.questions.length}, ${first.marks} mark${first.marks === 1 ? "" : "s"}.`),
        [first.text, d.exam.language],
        ui("The answer box is focused. Dictate your answer with Wispr Flow."),
      ];
      say(parts, { force: true });
    } catch (e) {
      say([ui((e as Error).message)], { force: true });
    } finally {
      setStarting(false);
    }
  };

  const summary = useMemo(() => {
    const confirmed: number[] = [];
    const drafts: number[] = [];
    const empty: number[] = [];
    questions.forEach((qq, i) => {
      const t = texts[qq.id] ?? "";
      const a = answers[qq.id];
      if (!t.trim()) empty.push(i + 1);
      else if (a?.status === "confirmed" && a.confirmed_text === t) confirmed.push(i + 1);
      else drafts.push(i + 1);
    });
    return { confirmed, drafts, empty };
  }, [questions, texts, answers]);

  const summarySentence = () => {
    const { confirmed, drafts, empty } = summary;
    let s = `${confirmed.length} of ${questions.length} answers are confirmed.`;
    if (drafts.length) s += ` Not confirmed: question ${drafts.join(", ")}.`;
    if (empty.length) s += ` Not answered: question ${empty.join(", ")}.`;
    return s;
  };

  const openSubmit = async () => {
    await flushAll();
    setShowSubmit(true);
    say([ui(`Submit examination? ${summarySentence()}${summary.drafts.length ? " Unconfirmed answers will be submitted as they are now." : ""} After submitting you cannot change any answer. Say confirm submission, or cancel.`)], { force: true });
  };

  const doSubmit = async (timeExpired = false) => {
    if (!attempt) return;
    setSubmitting(true);
    try {
      await flushAll();
      const d = await api<AttemptDetail>(`/attempts/${attempt.id}/submit`, { method: "POST", json: timeExpired ? { timeExpired: true } : { confirm: true } });
      applyDetail(d);
      setShowSubmit(false);
      say([ui(timeExpired ? "Time is up. Your examination has been submitted automatically with your saved answers." : `Your examination has been submitted at ${clock(d.attempt.submitted_at!)}. Well done.`)], { force: true });
    } catch (e) {
      say([ui(`Submission failed. ${(e as Error).message} Please try again.`)], { force: true });
    } finally {
      setSubmitting(false);
    }
  };

  // time warnings + expiry
  useEffect(() => {
    if (!active) return;
    for (const mins of [10, 5, 1]) {
      if (remaining <= mins * 60_000 && remaining > (mins * 60_000 - 5000) && !warned.current.has(mins)) {
        warned.current.add(mins);
        announce(`${mins} minute${mins === 1 ? "" : "s"} left.`, { assertive: true });
      }
    }
    if (remaining <= 0 && !warned.current.has(0)) {
      warned.current.add(0);
      doSubmit(true);
    }
  }, [remaining, active]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- command dispatch ----------
  const runCommand = (id: CommandId, number?: number) => {
    if (showSubmit) {
      if (id === "confirm_submit" || id === "submit") return void doSubmit();
      if (id === "cancel" || id === "previous") {
        setShowSubmit(false);
        return void say([ui("Submission cancelled. You can keep working.")], { force: true });
      }
    }
    if (!active) {
      if (id === "start" && !attempt?.submitted_at) return void start();
      if (id === "start" && submitted) return void start();
      if (id === "help") return void say([ui("Say start examination to begin.")], { force: true });
      return void say([ui("The examination has not started. Say start examination, or press the Start examination button.")], { force: true });
    }
    switch (id) {
      case "start":
        return void say([ui("The examination is already in progress."), ...questionParts(index)], { force: true });
      case "repeat_question":
        return void say(questionParts(index), { force: true });
      case "read_answer":
        return readAnswer();
      case "read_last_sentence":
        return readLastSentence();
      case "change_last_sentence":
        return selectLastSentence();
      case "delete_last_sentence":
        return deleteLastSentence();
      case "undo":
        return undo();
      case "confirm_answer":
        return void confirmAnswer();
      case "next":
        return void goTo(index + 1);
      case "previous":
        return void goTo(index - 1);
      case "go_to":
        return void goTo((number ?? 1) - 1);
      case "submit":
      case "confirm_submit":
        return void openSubmit();
      case "cancel":
        return void say([ui("Nothing to cancel.")], { force: true });
      case "time_left":
        return void say([ui(`${spokenTime(remaining)} left.`)], { force: true });
      case "status":
        return void say([ui(`You are on question ${index + 1} of ${questions.length}. ${summarySentence()}`)], { force: true });
      case "help":
        return void say([ui("You can say: " + COMMAND_HELP.map((c) => c.say).join(", ") + ".")], { force: true });
      case "stop":
        return stopAll();
      case "dictate":
        textareaRef.current?.focus();
        return void say([ui("Answer box focused. Dictate your answer.")], { force: true });
    }
  };

  const onCommandText = (text: string) => {
    const parsed = parseCommand(text);
    if (!parsed) {
      say([ui("Sorry, I didn't understand"), [text, commandLang], ui("Please say it again, or say help.")], { force: true });
      return false;
    }
    runCommand(parsed.id, parsed.number);
    return true;
  };

  // keyboard shortcuts
  useEffect(() => {
    const map: Record<string, CommandId> = {
      KeyQ: "repeat_question", KeyA: "read_answer", KeyR: "read_last_sentence", KeyL: "change_last_sentence",
      KeyX: "delete_last_sentence", KeyU: "undo", KeyC: "confirm_answer", KeyN: "next", KeyP: "previous",
      KeyS: "submit", KeyT: "time_left", KeyI: "status", KeyH: "help", KeyW: "dictate",
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") stopAll();
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code === "KeyK") {
        e.preventDefault();
        commandRef.current?.focus();
        return;
      }
      if (e.code === "KeyV") {
        e.preventDefault();
        commandRef.current?.listen();
        return;
      }
      if (e.code === "KeyD" && active) {
        e.preventDefault();
        browserDictate();
        return;
      }
      const id = map[e.code];
      if (id) {
        e.preventDefault();
        runCommand(id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Keep the answer box focused (ready for Wispr Flow) when an exam starts or the question changes.
  const activeAttemptId = active ? attempt?.id : undefined;
  useEffect(() => {
    if (!activeAttemptId) return;
    const id = window.setTimeout(() => {
      const ta = textareaRef.current;
      if (ta && document.activeElement !== ta && !document.querySelector(".modal")) ta.focus();
    }, 0);
    return () => window.clearTimeout(id);
  }, [activeAttemptId, index]);

  // flush saves when leaving the page
  useEffect(() => () => void flushAll(), [flushAll]);

  // ---------- render ----------
  if (loadError) return <p className="error" role="alert">{loadError}</p>;
  if (!exam) return <p aria-busy="true">Loading examination…</p>;

  const commandBar = (
    <CommandBar ref={commandRef} onCommand={onCommandText} recognitionLang={commandLang} onError={(m) => say([ui(m)], { force: true })} />
  );

  // Intro (not started) or start a new attempt after submission
  if (!attempt) {
    return (
      <section className="narrow">
        <h1 lang={exam.language}>{exam.title}</h1>
        <div className="card">
          <h2 className="section-title"><span className="icon-badge" aria-hidden="true"><ScrollText /></span>Instructions</h2>
          <p lang={exam.language} className="question-text">{exam.instructions}</p>
          <ul className="fact-list">
            <li><ListChecks aria-hidden="true" /> {info?.question_count} questions</li>
            <li><Clock aria-hidden="true" /> {exam.duration_minutes} minutes</li>
            <li><Languages aria-hidden="true" /> Questions read in {languageName(exam.language)}</li>
          </ul>
          <button className="btn btn-secondary btn-lg" onClick={() => say([[exam.instructions, exam.language]], { force: true })}>
            <Volume2 aria-hidden="true" /> Listen to instructions
          </button>
        </div>
        <div className="card">
          <h2 className="section-title"><span className="icon-badge" aria-hidden="true"><Mic /></span>Before you start</h2>
          <label htmlFor="answer-lang">I will answer in</label>
          <select id="answer-lang" value={answerLang} onChange={(e) => setAnswerLang(e.target.value)} aria-describedby="answer-lang-hint">
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.name}</option>
            ))}
          </select>
          <p className="hint" id="answer-lang-hint">
            This voice reads your answer back to you. Your answer is saved exactly as you say it and is never translated. Mixing languages is fine.
          </p>
          <div className="callout">
            Make sure <strong>Wispr Flow</strong> is running. When the exam starts, the answer box is ready: press your Wispr Flow
            shortcut and speak. <Link to="/wispr">How to set up Wispr Flow</Link>
          </div>
          <button className="btn btn-primary btn-xl" onClick={start} disabled={starting}>
            <Play aria-hidden="true" /> {starting ? "Starting…" : "Start examination"}
          </button>
        </div>
        {commandBar}
      </section>
    );
  }

  if (submitted) {
    return (
      <section className="narrow">
        <h1>Examination submitted</h1>
        <div className="card">
          <p className="badge badge-ok">
            <CheckCircle2 aria-hidden="true" />
            {exam.title} — submitted at {new Date(attempt.submitted_at!).toLocaleString()}
            {attempt.submit_reason === "time_expired" ? " (time ran out)" : ""}
          </p>
          <button
            className="btn btn-primary btn-lg"
            onClick={() =>
              say(
                questions.flatMap((qq, i): Part[] => {
                  const a = answers[qq.id];
                  const t = a?.text ?? "";
                  return [ui(`Question ${i + 1}.`), ...(t.trim() ? [[t, aLang] as Part, ui(a?.status === "confirmed" ? "Confirmed." : "Not confirmed.")] : [ui("No answer.")])];
                }),
                { force: true },
              )
            }
          >
            <Volume2 aria-hidden="true" /> Listen to my submitted answers
          </button>
        </div>
        <ol className="receipt">
          {questions.map((qq, i) => {
            const a = answers[qq.id];
            return (
              <li key={qq.id} className="card">
                <h2>Question {i + 1}</h2>
                <p lang={qLang}>{qq.text}</p>
                <p className="answer-final" lang={aLang}>{a?.text?.trim() ? a.text : <em>No answer</em>}</p>
                <p className={a?.status === "confirmed" ? "badge badge-ok" : "badge badge-warn"}>
                  {a?.status === "confirmed" && a.confirmed_at ? <><CheckCircle2 aria-hidden="true" /> Confirmed at {clock(a.confirmed_at)}</> : <><CircleAlert aria-hidden="true" /> Not confirmed</>}
                </p>
              </li>
            );
          })}
        </ol>
        <div className="button-row">
          <Link className="btn btn-primary btn-lg" to="/exams">Back to examinations</Link>
          <button className="btn btn-secondary btn-lg" onClick={() => setDetail(null)}>Start a new attempt</button>
        </div>
      </section>
    );
  }

  const ans = q ? answers[q.id] : undefined;
  const text = q ? texts[q.id] ?? "" : "";
  const isConfirmed = ans?.status === "confirmed" && ans.confirmed_text === text && text.trim() !== "";
  const changedSinceConfirm = ans?.confirmed_text != null && ans.confirmed_text !== text;
  const ss = q ? saveState[q.id] : undefined;
  const lowTime = remaining < 5 * 60_000;
  const isLast = index >= questions.length - 1;

  // Which step of Listen → Speak → Check → Confirm the student is on, and what to do next.
  const stepIndex = isConfirmed ? 4 : text.trim() ? 2 : 1;
  const STEPS: Array<[string, LucideIcon]> = [["Listen", Ear], ["Speak", Mic], ["Check", Volume2], ["Confirm", CheckCircle2]];
  const nextHint = isConfirmed
    ? isLast
      ? "All done here. Review other questions, or submit the examination."
      : "Answer saved. Go to the next question."
    : changedSinceConfirm
      ? "You changed this answer. Listen to it, then confirm again."
      : text.trim()
        ? "Listen to your answer. Fix anything, then confirm it."
        : "Press your Wispr Flow shortcut and speak your answer.";

  return (
    <section className="exam-room">
      <div className="exam-bar">
        <h1 lang={qLang}>{exam.title}</h1>
        <div className="exam-meta">
          <span className="progress-pill"><CheckCircle2 aria-hidden="true" /> {summary.confirmed.length} of {questions.length} confirmed</span>
          <button className={`timer ${lowTime ? "timer-low" : ""}`} onClick={() => runCommand("time_left")} aria-label={`Time left: ${spokenTime(remaining)}. Press to hear it.`}>
            <Clock aria-hidden="true" /> {fmtTime(remaining)}
          </button>
        </div>
      </div>

      <nav aria-label="Questions" className="q-nav">
        <ol>
          {questions.map((qq, i) => {
            const t = texts[qq.id] ?? "";
            const a = answers[qq.id];
            const st = !t.trim() ? "not answered" : a?.status === "confirmed" && a.confirmed_text === t ? "confirmed" : "draft";
            const Icon = st === "confirmed" ? Check : st === "draft" ? PenLine : Circle;
            return (
              <li key={qq.id}>
                <button className={`q-chip q-${st.replace(" ", "-")}`} aria-current={i === index ? "step" : undefined} onClick={() => goTo(i)}>
                  Q{i + 1} <Icon aria-hidden="true" />
                  <span className="sr-only">, {st === "draft" ? "draft, not confirmed" : st}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {q && (
        <>
          <ol className="steps" aria-label="Steps for this answer">
            {STEPS.map(([label, Icon], i) => (
              <li key={label} className={i < stepIndex ? "done" : i === stepIndex ? "current" : ""} aria-current={i === stepIndex ? "step" : undefined}>
                <Icon aria-hidden="true" /> {label}
                {i < stepIndex && <span className="sr-only"> (done)</span>}
              </li>
            ))}
          </ol>
          <p className="next-hint" role="note"><ArrowRight aria-hidden="true" /> {nextHint}</p>

          <div className="card question-card">
            <div className="question-head">
              <h2>Question {index + 1} of {questions.length}</h2>
              <span className="marks">{q.marks} mark{q.marks === 1 ? "" : "s"}</span>
            </div>
            <p className="question-text" lang={qLang}>{q.text}</p>
            <button className="btn btn-secondary" onClick={() => runCommand("repeat_question")}>
              <Volume2 aria-hidden="true" /> Repeat question <kbd>Alt+Q</kbd>
            </button>
          </div>

          <div className="card answer-card">
            <label htmlFor="answer-editor" className="answer-label">Your answer to question {index + 1}</label>
            <p id="answer-help" className="hint">
              Dictate with Wispr Flow, or type. Your words are saved exactly as written — nothing is corrected or rewritten.
              <span className="shortcut"> Press <kbd>Alt+W</kbd> to come back here.</span>
            </p>
            <textarea
              id="answer-editor"
              ref={textareaRef}
              lang={aLang}
              value={text}
              onChange={onTextareaChange}
              onBlur={() => q && saveTimers.current[q.id] && flushSave(q.id)}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              autoComplete="off"
              data-gramm="false"
              data-gramm_editor="false"
              data-enable-grammarly="false"
              aria-describedby="answer-help answer-status"
              rows={7}
            />
            <p id="answer-status" className={`save-status ${ss?.error ? "err" : isConfirmed ? "ok" : changedSinceConfirm || text.trim() ? "warn" : ""}`} aria-live="polite">
              {ss?.error ? (
                <><CircleAlert aria-hidden="true" /> Not saved: {ss.error}</>
              ) : ss?.saving ? (
                <><Save aria-hidden="true" /> Saving…</>
              ) : isConfirmed ? (
                <><CheckCircle2 aria-hidden="true" /> Confirmed and saved at {clock(ans!.confirmed_at!)}</>
              ) : changedSinceConfirm ? (
                <><PenLine aria-hidden="true" /> Changed since you confirmed — draft saved. Confirm again to make it final.</>
              ) : text.trim() ? (
                <><PenLine aria-hidden="true" /> Draft saved{ss?.savedAt || ans?.updated_at ? ` at ${clock((ss?.savedAt ?? ans?.updated_at)!)}` : ""} — not confirmed yet</>
              ) : (
                <><Circle aria-hidden="true" /> No answer yet</>
              )}
            </p>
            <SentenceCount text={text} />

            {dictating && <p className="interim"><Mic aria-hidden="true" /> Listening (browser dictation)… {interim}</p>}
            {unclear && (
              <div className="callout warn" role="alert">
                <p>
                  I’m not sure I heard you correctly ({Math.round(unclear.confidence * 100)}% sure). I heard: “<span lang={aLang}>{unclear.transcript}</span>”
                </p>
                <div className="button-row">
                  <button className="btn btn-primary" onClick={() => { insertAtSelection(unclear.transcript, "browser_speech"); setUnclear(null); }}>Insert anyway</button>
                  <button className="btn btn-secondary" onClick={() => { setUnclear(null); browserDictate(); }}>Try again</button>
                  <button className="btn btn-secondary" onClick={() => setUnclear(null)}>Discard</button>
                </div>
              </div>
            )}

            <div className="primary-actions">
              <button className="btn btn-secondary" onClick={readAnswer}>
                <Volume2 aria-hidden="true" /> Hear my answer <kbd>Alt+A</kbd>
              </button>
              <button className="btn btn-confirm" onClick={confirmAnswer} disabled={!text.trim()}>
                <CheckCircle2 aria-hidden="true" /> Confirm answer <kbd>Alt+C</kbd>
              </button>
            </div>

            <fieldset className="fix-tools">
              <legend>Fix my answer</legend>
              <div className="tool-grid">
                <button className="btn btn-secondary" onClick={readLastSentence}><Volume2 aria-hidden="true" /> Hear last sentence <kbd>Alt+R</kbd></button>
                <button className="btn btn-secondary" onClick={selectLastSentence}><Replace aria-hidden="true" /> Change last sentence <kbd>Alt+L</kbd></button>
                <button className="btn btn-secondary" onClick={deleteLastSentence}><Eraser aria-hidden="true" /> Delete last sentence <kbd>Alt+X</kbd></button>
                <button className="btn btn-secondary" onClick={undo}><Undo2 aria-hidden="true" /> Undo <kbd>Alt+U</kbd></button>
              </div>
            </fieldset>

            <details>
              <summary><Mic aria-hidden="true" /> No Wispr Flow? Use browser dictation</summary>
              <p className="hint">Uses your browser’s built-in speech recognition (best in Chrome or Edge). This is a fallback, not Wispr Flow. If the browser is unsure what it heard, you will be asked to check.</p>
              <button className={`btn ${dictating ? "btn-danger" : "btn-secondary"}`} onClick={browserDictate} aria-pressed={dictating}>
                <Mic aria-hidden="true" /> {dictating ? "Stop browser dictation" : "Browser dictation"} <kbd>Alt+D</kbd>
              </button>
            </details>
          </div>
        </>
      )}

      <div className="nav-row">
        <button className="btn btn-secondary btn-lg" onClick={() => goTo(index - 1)} disabled={index === 0}>
          <ChevronLeft aria-hidden="true" /> Previous question <kbd>Alt+P</kbd>
        </button>
        {!isLast ? (
          <button className="btn btn-primary btn-lg" onClick={() => goTo(index + 1)}>
            Next question <ChevronRight aria-hidden="true" /> <kbd>Alt+N</kbd>
          </button>
        ) : (
          <button className="btn btn-secondary btn-lg" disabled>
            Next question <ChevronRight aria-hidden="true" />
          </button>
        )}
        <button className={`btn ${isLast ? "btn-primary" : "btn-secondary"} btn-lg`} onClick={openSubmit}>
          <Send aria-hidden="true" /> Submit examination <kbd>Alt+S</kbd>
        </button>
      </div>

      <details className="card" open={showHelp} onToggle={(e) => setShowHelp((e.target as HTMLDetailsElement).open)}>
        <summary><HelpCircle aria-hidden="true" /> Voice commands and keyboard shortcuts</summary>
        <table className="help-table">
          <thead><tr><th scope="col">Say</th><th scope="col">What it does</th><th scope="col">Key</th></tr></thead>
          <tbody>
            {COMMAND_HELP.map((c) => (
              <tr key={c.say}><td>“{c.say}”</td><td>{c.does}</td><td>{c.key && <kbd>{c.key}</kbd>}</td></tr>
            ))}
            <tr><td colSpan={2}>Go to the voice command box / speak a command with the browser</td><td><kbd>Alt+K</kbd> / <kbd>Alt+V</kbd></td></tr>
          </tbody>
        </table>
        <p className="hint">Command phrases work in English and Hindi. Every command also has a button and a keyboard shortcut.</p>
      </details>

      {!showSubmit && commandBar}

      {showSubmit && (
        <div className="modal-backdrop">
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="submit-h" aria-describedby="submit-desc">
            <h2 id="submit-h">Submit examination?</h2>
            <div id="submit-desc">
              <p className="progress-pill"><CheckCircle2 aria-hidden="true" /> {summarySentence()}</p>
              {summary.drafts.length > 0 && <p>Unconfirmed answers will be submitted as they are now.</p>}
              <p><strong>After submitting you cannot change any answer.</strong></p>
            </div>
            <div className="button-row">
              <button className="btn btn-primary btn-lg" autoFocus onClick={() => doSubmit()} disabled={submitting}>
                <Send aria-hidden="true" /> {submitting ? "Submitting…" : "Yes, submit my examination"}
              </button>
              <button className="btn btn-secondary btn-lg" onClick={() => runCommand("cancel")}>No, go back</button>
            </div>
            <p className="hint">Or say “confirm submission” or “cancel” in the voice command box below.</p>
            {commandBar}
          </div>
        </div>
      )}
    </section>
  );
}

function SentenceCount({ text }: { text: string }) {
  if (!text.trim()) return null;
  const n = splitSentences(text).length;
  const words = text.trim().split(/\s+/).length;
  return <p className="word-count">{words} words · {n} sentence{n === 1 ? "" : "s"}</p>;
}
