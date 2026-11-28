// Study Mode API: the only place SwarLekhak uses generative AI.
import { Router } from "express";
import multer from "multer";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "./db.js";
import { requireUser } from "./auth.js";
import { activeAttemptFor } from "./exam.js";
import { languageName } from "./languages.js";

export const studyRouter = Router();
studyRouter.use(requireUser);

db.exec(`
CREATE TABLE IF NOT EXISTS study_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);`);

const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
const EFFORT = (process.env.ANTHROPIC_EFFORT || "low") as "low" | "medium" | "high";
const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;

const ALLOWED_MIME = new Set(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"]);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

// Block Study Mode while the student has an examination in progress.
studyRouter.use((req, res, next) => {
  const active = activeAttemptFor(req.user!.id);
  if (active) {
    return res.status(423).json({
      error: "Study Mode is locked while you have an examination in progress. Submit your examination first.",
    });
  }
  next();
});

studyRouter.get("/study/status", (_req, res) => {
  res.json({ aiConfigured: Boolean(client), model: client ? MODEL : null });
});

studyRouter.post("/study/documents", upload.single("file"), (req, res) => {
  const f = req.file;
  if (!f) return res.status(400).json({ error: "Choose a PDF or image to upload." });
  if (!ALLOWED_MIME.has(f.mimetype)) {
    return res.status(415).json({ error: "Only PDF, PNG, JPEG, GIF and WebP files are supported." });
  }
  const name = f.originalname.slice(0, 200);
  const info = db
    .prepare("INSERT INTO study_documents (user_id, name, mime, data) VALUES (?,?,?,?)")
    .run(req.user!.id, name, f.mimetype, f.buffer);
  res.status(201).json({ id: Number(info.lastInsertRowid), name, mime: f.mimetype, size: f.size });
});

function systemPrompt(language: string) {
  return `You are SwarLekhak Study Companion, a patient tutor for school and college students, many of whom have visual, motor or learning disabilities and listen to your replies through text-to-speech.

How to reply:
- Reply in ${languageName(language)} (${language}) unless the student clearly writes in or asks for another language. If the student mixes languages (for example Hindi and English), you may mix them the same way.
- Your reply will be read aloud. Write plain sentences. Do not use Markdown tables, headings, bold markers, emojis, or code blocks unless the student asks for code. Use short numbered lines for lists.
- Keep explanations simple and short (usually under 180 words) and offer to go deeper.
- When asked for practice questions or a quiz, number the questions. If you are quizzing the student, ask one question at a time and wait for their answer, then tell them whether it is right and why.
- When describing a diagram or image, describe the overall layout first, then each labelled part and how parts connect, so a student who cannot see it can understand it.
- If a document is attached, base your answer on it and say when something is not in the document.
- If the student's message looks garbled or unclear (as can happen with speech recognition), say what you understood and ask them to repeat or confirm rather than guessing.
- If the student asks you to write answers for a live graded examination, decline and offer to help them learn the topic instead.`;
}

type ChatMsg = { role: "user" | "assistant"; content: string };

studyRouter.post("/study/chat", async (req, res) => {
  if (!client) {
    return res.status(503).json({
      error: "Study Mode's AI is not configured on this server. The administrator needs to set ANTHROPIC_API_KEY.",
    });
  }
  const body = req.body ?? {};
  const language = typeof body.language === "string" ? body.language.slice(0, 20) : "en-IN";
  const raw: unknown[] = Array.isArray(body.messages) ? body.messages : [];
  const messages: ChatMsg[] = raw
    .filter(
      (m): m is ChatMsg =>
        typeof m === "object" &&
        m !== null &&
        ((m as ChatMsg).role === "user" || (m as ChatMsg).role === "assistant") &&
        typeof (m as ChatMsg).content === "string" &&
        (m as ChatMsg).content.trim().length > 0,
    )
    .slice(-30);
  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    return res.status(400).json({ error: "Ask a question first." });
  }
  while (messages.length && messages[0].role !== "user") messages.shift();

  const apiMessages: Anthropic.Beta.BetaMessageParam[] = messages.map((m) => ({
    role: m.role,
    content: m.content.slice(0, 20000),
  }));

  if (body.documentId) {
    const doc = db
      .prepare("SELECT name, mime, data FROM study_documents WHERE id = ? AND user_id = ?")
      .get(Number(body.documentId), req.user!.id) as { name: string; mime: string; data: Uint8Array } | undefined;
    if (!doc) return res.status(404).json({ error: "The attached document was not found. Please upload it again." });
    const data = Buffer.from(doc.data).toString("base64");
    const attachment: Anthropic.Beta.BetaContentBlockParam =
      doc.mime === "application/pdf"
        ? {
            type: "document",
            source: { type: "base64", media_type: "application/pdf", data },
            title: doc.name,
            cache_control: { type: "ephemeral" },
          }
        : {
            type: "image",
            source: {
              type: "base64",
              media_type: doc.mime as "image/png" | "image/jpeg" | "image/gif" | "image/webp",
              data,
            },
            cache_control: { type: "ephemeral" },
          };
    const first = apiMessages[0];
    first.content = [attachment, { type: "text", text: `(Attached file: ${doc.name})\n\n${first.content as string}` }];
  }

  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: EFFORT },
      system: systemPrompt(language),
      messages: apiMessages,
    });
    if (response.stop_reason === "refusal") {
      return res.json({
        reply: "Sorry, I can't help with that request. Try asking about the topic in a different way.",
        refused: true,
      });
    }
    const reply = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    res.json({ reply: reply || "I didn't get a reply. Please ask again.", truncated: response.stop_reason === "max_tokens" });
  } catch (error) {
    console.error("Study chat error:", error);
    if (error instanceof Anthropic.AuthenticationError) {
      return res.status(502).json({ error: "The AI service rejected the server's API key." });
    } else if (error instanceof Anthropic.RateLimitError) {
      return res.status(429).json({ error: "The AI service is busy. Please wait a moment and try again." });
    } else if (error instanceof Anthropic.BadRequestError) {
      return res.status(400).json({ error: "The AI service could not process this request (the file may be too large or unreadable)." });
    } else if (error instanceof Anthropic.APIError) {
      return res.status(502).json({ error: "The AI service had a problem. Please try again." });
    }
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
});
