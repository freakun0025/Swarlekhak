// Exam integrity guard: Exam Mode code must never import or call an AI/LLM service.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const EXAM_FILES = [
  new URL("../server/src/exam.ts", import.meta.url),
  new URL("../client/src/pages/ExamRoomPage.tsx", import.meta.url),
];
const FORBIDDEN = /anthropic|openai|\/study\/chat|generative|gemini|llm/i;

test("Exam Mode files contain no AI calls", () => {
  for (const f of EXAM_FILES) {
    const code = fs.readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    assert.doesNotMatch(code, FORBIDDEN, f.pathname);
  }
});
