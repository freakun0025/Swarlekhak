import express from "express";
import cookieParser from "cookie-parser";
import path from "node:path";
import fs from "node:fs";
import { db } from "./db.js";
import { verifyPassword } from "./passwords.js";
import { createSession, loadUser, requireUser, SESSION_COOKIE, type User } from "./auth.js";
import { examRouter } from "./exam.js";
import { studyRouter } from "./study.js";
import { adminRouter } from "./admin.js";
import { LANGUAGES } from "./languages.js";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(loadUser);

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/languages", (_req, res) => res.json({ languages: LANGUAGES }));

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Enter your username and password." });
  }
  const row = db
    .prepare("SELECT id, password_hash FROM users WHERE username = ?")
    .get(username.trim().toLowerCase()) as { id: number; password_hash: string } | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: "That username and password did not match." });
  }
  const { token, expires } = createSession(row.id);
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure,
    expires,
  });
  res.json({ user: db.prepare("SELECT id, username, display_name, role, preferred_language FROM users WHERE id = ?").get(row.id) });
});

app.post("/api/auth/logout", (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  res.clearCookie(SESSION_COOKIE);
  res.json({ ok: true });
});

app.get("/api/auth/me", (req, res) => res.json({ user: req.user ?? null }));

app.patch("/api/auth/me", requireUser, (req, res) => {
  const lang = req.body?.preferredLanguage;
  if (typeof lang !== "string" || lang.length > 20) return res.status(400).json({ error: "Invalid language." });
  db.prepare("UPDATE users SET preferred_language = ? WHERE id = ?").run(lang, req.user!.id);
  res.json({ user: { ...(req.user as User), preferred_language: lang } });
});

app.use("/api", examRouter);
app.use("/api", studyRouter);
app.use("/api", adminRouter);

app.use("/api", (_req, res) => res.status(404).json({ error: "Not found." }));

// Serve the built frontend.
const clientDist = process.env.CLIENT_DIST || path.resolve(process.cwd(), "../client/dist");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { index: false, maxAge: "1h" }));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
}

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  const status = (err as { status?: number })?.status;
  if (status === 413 || (err as { code?: string })?.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "That file is too large." });
  }
  res.status(500).json({ error: "Something went wrong on the server." });
});

const port = Number(process.env.PORT) || 8080;
app.listen(port, () => console.log(`SwarLekhak listening on http://localhost:${port}`));
