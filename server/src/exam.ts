// Exam Mode API.
// INTEGRITY: this module must never call a generative AI service. It stores exactly
// what the student dictated or typed, keeps a revision history, and nothing else.
import { Router, type Request, type Response } from "express";
import { db, nowIso } from "./db.js";
import { requireUser } from "./auth.js";

export const examRouter = Router();
examRouter.use(requireUser);

const MAX_ANSWER_CHARS = 20000;
const GRACE_MS = 30_000; // allow in-flight saves that arrive just after the deadline

type AttemptRow = {
  id: number;
  exam_id: number;
  user_id: number;
  answer_language: string;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  submit_reason: string | null;
};

/** Returns the student's in-progress attempt, if any (used to lock Study Mode during exams). */
export function activeAttemptFor(userId: number): AttemptRow | undefined {
  const rows = db
    .prepare("SELECT * FROM attempts WHERE user_id = ? AND submitted_at IS NULL")
    .all(userId) as AttemptRow[];
  for (const a of rows) {
    if (closeIfExpired(a).submitted_at === null) return a;
  }
  return undefined;
}

function closeIfExpired(a: AttemptRow): AttemptRow {
  if (!a.submitted_at && Date.now() > new Date(a.deadline_at).getTime() + GRACE_MS) {
    db.prepare("UPDATE attempts SET submitted_at = ?, submit_reason = 'time_expired' WHERE id = ?").run(
      a.deadline_at,
      a.id,
    );
    return { ...a, submitted_at: a.deadline_at, submit_reason: "time_expired" };
  }
  return a;
}

function getOwnAttempt(req: Request, res: Response): AttemptRow | undefined {
  const a = db.prepare("SELECT * FROM attempts WHERE id = ?").get(Number(req.params.attemptId)) as
    | AttemptRow
    | undefined;
  if (!a || a.user_id !== req.user!.id) {
    res.status(404).json({ error: "Examination attempt not found." });
    return undefined;
  }
  return closeIfExpired(a);
}

function attemptOpenForWriting(a: AttemptRow, res: Response): boolean {
  if (a.submitted_at) {
    res.status(409).json({ error: "This examination has already been submitted. Answers can no longer change." });
    return false;
  }
  return true;
}

function loadAttemptDetail(a: AttemptRow) {
  const exam = db.prepare("SELECT id, title, instructions, language, duration_minutes FROM exams WHERE id = ?").get(
    a.exam_id,
  );
  const questions = db
    .prepare("SELECT id, position, text, marks FROM questions WHERE exam_id = ? ORDER BY position")
    .all(a.exam_id);
  const answers = db
    .prepare(
      `SELECT a.question_id, a.text, a.status, a.confirmed_text, a.confirmed_at, a.updated_at,
              (SELECT COUNT(*) FROM answer_revisions r WHERE r.answer_id = a.id) AS revision_count
       FROM answers a WHERE a.attempt_id = ?`,
    )
    .all(a.id);
  return { attempt: a, exam, questions, answers, serverTime: nowIso() };
}

// List exams available to the student, with their latest attempt state.
examRouter.get("/exams", (req, res) => {
  const exams = db
    .prepare(
      `SELECT e.id, e.title, e.language, e.duration_minutes,
              (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) AS question_count
       FROM exams e WHERE e.published = 1 ORDER BY e.id`,
    )
    .all() as Array<{ id: number }>;
  const result = exams.map((e) => {
    let attempt = db
      .prepare("SELECT * FROM attempts WHERE exam_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1")
      .get(e.id, req.user!.id) as AttemptRow | undefined;
    if (attempt) attempt = closeIfExpired(attempt);
    return { ...e, attempt: attempt ?? null };
  });
  res.json({ exams: result });
});

// Exam details before starting (questions are only revealed once the attempt starts).
examRouter.get("/exams/:examId", (req, res) => {
  const exam = db
    .prepare(
      `SELECT e.id, e.title, e.instructions, e.language, e.duration_minutes,
              (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) AS question_count
       FROM exams e WHERE e.id = ? AND e.published = 1`,
    )
    .get(Number(req.params.examId));
  if (!exam) return res.status(404).json({ error: "Examination not found." });
  let attempt = db
    .prepare("SELECT * FROM attempts WHERE exam_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1")
    .get(Number(req.params.examId), req.user!.id) as AttemptRow | undefined;
  if (attempt) attempt = closeIfExpired(attempt);
  res.json({ exam, latestAttempt: attempt ? loadAttemptDetail(attempt) : null });
});

// Start an examination, or resume the in-progress attempt.
examRouter.post("/exams/:examId/attempts", (req, res) => {
  const examId = Number(req.params.examId);
  const exam = db.prepare("SELECT * FROM exams WHERE id = ? AND published = 1").get(examId) as
    | { id: number; duration_minutes: number; language: string }
    | undefined;
  if (!exam) return res.status(404).json({ error: "Examination not found." });

  const active = activeAttemptFor(req.user!.id);
  if (active && active.exam_id !== examId) {
    return res.status(409).json({
      error: "You already have another examination in progress. Submit it before starting a new one.",
      attemptId: active.id,
    });
  }
  if (active) return res.json(loadAttemptDetail(active));

  const answerLanguage = String(req.body?.answerLanguage || req.user!.preferred_language || exam.language).slice(0, 20);
  const started = new Date();
  const deadline = new Date(started.getTime() + exam.duration_minutes * 60_000);
  const info = db
    .prepare("INSERT INTO attempts (exam_id, user_id, answer_language, started_at, deadline_at) VALUES (?,?,?,?,?)")
    .run(examId, req.user!.id, answerLanguage, started.toISOString(), deadline.toISOString());
  const a = db.prepare("SELECT * FROM attempts WHERE id = ?").get(Number(info.lastInsertRowid)) as AttemptRow;
  res.status(201).json(loadAttemptDetail(a));
});

examRouter.get("/attempts/:attemptId", (req, res) => {
  const a = getOwnAttempt(req, res);
  if (a) res.json(loadAttemptDetail(a));
});

function upsertAnswer(attemptId: number, questionId: number) {
  db.prepare("INSERT OR IGNORE INTO answers (attempt_id, question_id) VALUES (?, ?)").run(attemptId, questionId);
  return db.prepare("SELECT * FROM answers WHERE attempt_id = ? AND question_id = ?").get(attemptId, questionId) as {
    id: number;
    text: string;
    status: string;
    confirmed_text: string | null;
  };
}

function validateQuestion(a: AttemptRow, questionId: number, res: Response): boolean {
  const q = db.prepare("SELECT id FROM questions WHERE id = ? AND exam_id = ?").get(questionId, a.exam_id);
  if (!q) {
    res.status(404).json({ error: "Question not found in this examination." });
    return false;
  }
  return true;
}

function readText(req: Request, res: Response): string | undefined {
  const text = req.body?.text;
  if (typeof text !== "string") {
    res.status(400).json({ error: "Answer text is required." });
    return undefined;
  }
  if (text.length > MAX_ANSWER_CHARS) {
    res.status(413).json({ error: `Answers are limited to ${MAX_ANSWER_CHARS} characters.` });
    return undefined;
  }
  return text;
}

const SOURCES = new Set(["wispr_or_keyboard", "browser_speech", "voice_command_edit", "keyboard"]);

// Autosave a draft. Never alters the text the student provided.
examRouter.put("/attempts/:attemptId/answers/:questionId", (req, res) => {
  const a = getOwnAttempt(req, res);
  if (!a || !attemptOpenForWriting(a, res)) return;
  const questionId = Number(req.params.questionId);
  if (!validateQuestion(a, questionId, res)) return;
  const text = readText(req, res);
  if (text === undefined) return;
  const source = SOURCES.has(req.body?.source) ? req.body.source : null;

  const ans = upsertAnswer(a.id, questionId);
  const now = nowIso();
  // Identical to the text the student last confirmed (e.g. after undo) => still confirmed.
  const stillConfirmed = ans.confirmed_text !== null && ans.confirmed_text === text;
  const status = stillConfirmed ? "confirmed" : "draft";
  db.prepare("UPDATE answers SET text = ?, status = ?, updated_at = ? WHERE id = ?").run(text, status, now, ans.id);

  const last = db
    .prepare("SELECT text FROM answer_revisions WHERE answer_id = ? ORDER BY id DESC LIMIT 1")
    .get(ans.id) as { text: string } | undefined;
  if (!last || last.text !== text) {
    db.prepare("INSERT INTO answer_revisions (answer_id, text, action, input_source, created_at) VALUES (?,?,?,?,?)").run(
      ans.id,
      text,
      ans.status === "confirmed" && !stillConfirmed ? "unconfirm" : "autosave",
      source,
      now,
    );
  }
  res.json({ questionId, status, updated_at: now });
});

// Confirm an answer: the student has listened to / reviewed it and accepts it as final (until changed).
examRouter.post("/attempts/:attemptId/answers/:questionId/confirm", (req, res) => {
  const a = getOwnAttempt(req, res);
  if (!a || !attemptOpenForWriting(a, res)) return;
  const questionId = Number(req.params.questionId);
  if (!validateQuestion(a, questionId, res)) return;
  const text = readText(req, res);
  if (text === undefined) return;
  if (!text.trim()) return res.status(400).json({ error: "The answer is empty. Dictate an answer before confirming." });

  const ans = upsertAnswer(a.id, questionId);
  const now = nowIso();
  db.prepare(
    "UPDATE answers SET text = ?, status = 'confirmed', confirmed_text = ?, confirmed_at = ?, updated_at = ? WHERE id = ?",
  ).run(text, text, now, now, ans.id);
  db.prepare("INSERT INTO answer_revisions (answer_id, text, action, created_at) VALUES (?,?,?,?)").run(
    ans.id,
    text,
    "confirm",
    now,
  );
  res.json({ questionId, status: "confirmed", confirmed_at: now });
});

examRouter.get("/attempts/:attemptId/answers/:questionId/history", (req, res) => {
  const a = getOwnAttempt(req, res);
  if (!a) return;
  const rows = db
    .prepare(
      `SELECT r.text, r.action, r.input_source, r.created_at FROM answer_revisions r
       JOIN answers ans ON ans.id = r.answer_id
       WHERE ans.attempt_id = ? AND ans.question_id = ? ORDER BY r.id`,
    )
    .all(a.id, Number(req.params.questionId));
  res.json({ revisions: rows });
});

examRouter.post("/attempts/:attemptId/submit", (req, res) => {
  const a = getOwnAttempt(req, res);
  if (!a) return;
  const timeExpired = req.body?.timeExpired === true;
  if (timeExpired) {
    if (Date.now() < new Date(a.deadline_at).getTime() - 5000) {
      return res.status(400).json({ error: "Time has not run out yet." });
    }
  } else if (req.body?.confirm !== true) {
    return res.status(400).json({ error: "Submission must be explicitly confirmed." });
  }
  if (!a.submitted_at) {
    db.prepare("UPDATE attempts SET submitted_at = ?, submit_reason = ? WHERE id = ?").run(
      nowIso(),
      timeExpired ? "time_expired" : "student",
      a.id,
    );
  }
  const updated = db.prepare("SELECT * FROM attempts WHERE id = ?").get(a.id) as AttemptRow;
  res.json(loadAttemptDetail(updated));
});
