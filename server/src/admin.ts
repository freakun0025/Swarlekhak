// Examiner API: create examinations and review submissions with full revision history.
import { Router } from "express";
import { db } from "./db.js";
import { requireRole } from "./auth.js";

export const adminRouter = Router();
adminRouter.use(requireRole("examiner"));

adminRouter.get("/admin/exams", (_req, res) => {
  const exams = db
    .prepare(
      `SELECT e.*, (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) AS question_count,
              (SELECT COUNT(*) FROM attempts a WHERE a.exam_id = e.id AND a.submitted_at IS NOT NULL) AS submission_count
       FROM exams e ORDER BY e.id DESC`,
    )
    .all();
  res.json({ exams });
});

adminRouter.post("/admin/exams", (req, res) => {
  const { title, instructions, language, durationMinutes, questions } = req.body ?? {};
  if (typeof title !== "string" || !title.trim()) return res.status(400).json({ error: "Title is required." });
  if (!Array.isArray(questions) || questions.length === 0)
    return res.status(400).json({ error: "Add at least one question." });
  const qs = questions
    .map((q: { text?: unknown; marks?: unknown }) => ({
      text: typeof q?.text === "string" ? q.text.trim() : "",
      marks: Math.max(1, Math.min(100, Number(q?.marks) || 1)),
    }))
    .filter((q) => q.text);
  if (qs.length === 0) return res.status(400).json({ error: "Questions cannot be empty." });
  const duration = Math.max(1, Math.min(600, Number(durationMinutes) || 60));

  db.exec("BEGIN");
  try {
    const info = db
      .prepare("INSERT INTO exams (title, instructions, language, duration_minutes, created_by) VALUES (?,?,?,?,?)")
      .run(
        title.trim().slice(0, 300),
        typeof instructions === "string" ? instructions.trim().slice(0, 5000) : "",
        typeof language === "string" ? language.slice(0, 20) : "en-IN",
        duration,
        req.user!.id,
      );
    const examId = Number(info.lastInsertRowid);
    const addQ = db.prepare("INSERT INTO questions (exam_id, position, text, marks) VALUES (?,?,?,?)");
    qs.forEach((q, i) => addQ.run(examId, i + 1, q.text.slice(0, 5000), q.marks));
    db.exec("COMMIT");
    res.status(201).json({ id: examId });
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
});

adminRouter.patch("/admin/exams/:examId", (req, res) => {
  const published = req.body?.published;
  if (typeof published !== "boolean") return res.status(400).json({ error: "published must be true or false." });
  db.prepare("UPDATE exams SET published = ? WHERE id = ?").run(published ? 1 : 0, Number(req.params.examId));
  res.json({ ok: true });
});

adminRouter.get("/admin/exams/:examId/attempts", (req, res) => {
  const attempts = db
    .prepare(
      `SELECT a.id, a.answer_language, a.started_at, a.deadline_at, a.submitted_at, a.submit_reason,
              u.display_name, u.username,
              (SELECT COUNT(*) FROM answers x WHERE x.attempt_id = a.id AND x.status = 'confirmed') AS confirmed_count
       FROM attempts a JOIN users u ON u.id = a.user_id WHERE a.exam_id = ? ORDER BY a.id DESC`,
    )
    .all(Number(req.params.examId));
  res.json({ attempts });
});

adminRouter.get("/admin/attempts/:attemptId", (req, res) => {
  const attempt = db
    .prepare(
      `SELECT a.*, u.display_name, u.username, e.title FROM attempts a
       JOIN users u ON u.id = a.user_id JOIN exams e ON e.id = a.exam_id WHERE a.id = ?`,
    )
    .get(Number(req.params.attemptId)) as { exam_id: number } | undefined;
  if (!attempt) return res.status(404).json({ error: "Attempt not found." });
  const questions = db
    .prepare("SELECT id, position, text, marks FROM questions WHERE exam_id = ? ORDER BY position")
    .all(attempt.exam_id) as Array<{ id: number }>;
  const answerStmt = db.prepare("SELECT * FROM answers WHERE attempt_id = ? AND question_id = ?");
  const revStmt = db.prepare(
    "SELECT text, action, input_source, created_at FROM answer_revisions WHERE answer_id = ? ORDER BY id",
  );
  const items = questions.map((q) => {
    const ans = answerStmt.get(Number(req.params.attemptId), q.id) as { id: number } | undefined;
    return { question: q, answer: ans ?? null, revisions: ans ? revStmt.all(ans.id) : [] };
  });
  res.json({ attempt, items });
});
