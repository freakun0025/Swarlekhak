import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { hashPassword } from "./passwords.js";

const dbPath = process.env.DATABASE_PATH || path.resolve("data/swarlekhak.db");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student','examiner')),
  preferred_language TEXT NOT NULL DEFAULT 'en-IN',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  instructions TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en-IN',
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  published INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  marks INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answer_language TEXT NOT NULL,
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deadline_at TEXT NOT NULL,
  submitted_at TEXT,
  submit_reason TEXT
);
CREATE TABLE IF NOT EXISTS answers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  text TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','confirmed')),
  confirmed_text TEXT,
  confirmed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (attempt_id, question_id)
);
CREATE TABLE IF NOT EXISTS answer_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  answer_id INTEGER NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('autosave','confirm','unconfirm')),
  input_source TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
`);

export function nowIso() {
  return new Date().toISOString();
}

function seed() {
  const count = (db.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number }).c;
  if (count > 0) return;

  const addUser = db.prepare(
    "INSERT INTO users (username, display_name, password_hash, role, preferred_language) VALUES (?,?,?,?,?)",
  );
  addUser.run("student", "Demo Student", hashPassword("swar2026"), "student", "en-IN");
  addUser.run("student2", "Demo Student (Hindi)", hashPassword("swar2026"), "student", "hi-IN");
  const examiner = addUser.run("examiner", "Demo Examiner", hashPassword("swar2026"), "examiner", "en-IN");
  const examinerId = Number(examiner.lastInsertRowid);

  const addExam = db.prepare(
    "INSERT INTO exams (title, instructions, language, duration_minutes, created_by) VALUES (?,?,?,?,?)",
  );
  const addQ = db.prepare("INSERT INTO questions (exam_id, position, text, marks) VALUES (?,?,?,?)");

  const e1 = Number(
    addExam.run(
      "Class 10 Science – Practice Paper",
      "This paper has 4 questions. Answer every question in your own words. You may answer in any language you are comfortable with. Each answer is saved only after you confirm it. You can move between questions at any time before you submit.",
      "en-IN",
      30,
      examinerId,
    ).lastInsertRowid,
  );
  [
    ["What is photosynthesis? Name the two raw materials a plant needs for it.", 2],
    ["Explain why we see lightning before we hear thunder.", 2],
    ["State Newton's third law of motion and give one example from daily life.", 3],
    ["Why is it important to save water? Give two ways your school can save water.", 3],
  ].forEach(([t, m], i) => addQ.run(e1, i + 1, t as string, m as number));

  const e2 = Number(
    addExam.run(
      "सामाजिक विज्ञान – अभ्यास प्रश्नपत्र (Hindi)",
      "इस प्रश्नपत्र में 3 प्रश्न हैं। हर प्रश्न का उत्तर अपने शब्दों में दें। आप हिंदी, अंग्रेज़ी या दोनों मिलाकर उत्तर दे सकते हैं। उत्तर की पुष्टि करने के बाद ही वह सहेजा जाता है।",
      "hi-IN",
      20,
      examinerId,
    ).lastInsertRowid,
  );
  [
    ["भारत का संविधान कब लागू हुआ? इस दिन को हम किस रूप में मनाते हैं?", 2],
    ["लोकतंत्र में मतदान का क्या महत्व है? दो कारण लिखिए।", 3],
    ["जल चक्र को अपने शब्दों में समझाइए।", 3],
  ].forEach(([t, m], i) => addQ.run(e2, i + 1, t as string, m as number));

  const e3 = Number(
    addExam.run(
      "Quick Demo – 2 Questions",
      "A short two-question paper for trying SwarLekhak. Listen to each question, dictate your answer, listen to it, and confirm it.",
      "en-US",
      10,
      examinerId,
    ).lastInsertRowid,
  );
  [
    ["Describe your favourite season and say why you like it.", 2],
    ["What is two hundred and fifty plus one hundred and twenty five? Explain how you worked it out.", 2],
  ].forEach(([t, m], i) => addQ.run(e3, i + 1, t as string, m as number));

  console.log("Seeded demo users and exams.");
}

seed();
