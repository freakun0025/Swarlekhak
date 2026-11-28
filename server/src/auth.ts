import crypto from "node:crypto";
import { db } from "./db.js";
import type { Request, Response, NextFunction } from "express";

export type User = {
  id: number;
  username: string;
  display_name: string;
  role: "student" | "examiner";
  preferred_language: string;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export const SESSION_COOKIE = "swar_session";
const SESSION_DAYS = 7;

export function createSession(userId: number): { token: string; expires: Date } {
  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)").run(
    token,
    userId,
    expires.toISOString(),
  );
  return { token, expires };
}

export function loadUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) {
      const row = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.role, u.preferred_language, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`,
      )
      .get(token) as (User & { expires_at: string }) | undefined;
    if (row && new Date(row.expires_at) > new Date()) {
      const { expires_at: _e, ...user } = row;
      req.user = { ...user };
    }
  }
  next();
}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "Please sign in." });
  next();
}

export function requireRole(role: User["role"]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: "Please sign in." });
    if (req.user.role !== role) return res.status(403).json({ error: `This page is for ${role}s only.` });
    next();
  };
}
