// Study Mode integration test against a LOCAL MOCK of the Claude Messages API.
// It verifies the UI flow and the exact request SwarLekhak sends; it does not test model quality.
// Usage: start the mock with `node e2e/study-flow.mjs --mock-only` or let the script start it,
// and run the app with ANTHROPIC_API_KEY=test ANTHROPIC_BASE_URL=http://localhost:8097.
import { createRequire } from "node:module";
import http from "node:http";
import assert from "node:assert/strict";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const BASE = process.env.BASE_URL || "http://localhost:8080";
const requests = [];

// Answers like the Claude Messages API, or like the Gemini API when MOCK_PROVIDER=gemini.
const GEMINI = process.env.MOCK_PROVIDER === "gemini";
const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const json = JSON.parse(body || "{}");
    res.setHeader("content-type", "application/json");
    if (GEMINI && req.method === "GET" && /\/models(\?|$)/.test(req.url)) {
      const names = ["gemini-2.5-flash", "gemini-3.8-flash", "gemini-3.9-flash-preview-11-2026", "gemini-3.8-flash-image", "gemini-3.8-flash-lite"];
      return res.end(JSON.stringify({ models: names.map((n) => ({ name: `models/${n}`, supportedActions: ["generateContent"] })) }));
    }
    requests.push({ url: req.url, headers: req.headers, json });
    if (GEMINI) {
      const last = json.contents?.at(-1);
      const lastText = last?.parts?.find((p) => p.text)?.text;
      return res.end(JSON.stringify({
        candidates: [{ content: { role: "model", parts: [{ text: `MOCK REPLY to: ${String(lastText).slice(0, 60)}` }] }, finishReason: "STOP" }],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 },
      }));
    }
    const last = json.messages?.at(-1);
    const lastText = Array.isArray(last?.content) ? last.content.find((b) => b.type === "text")?.text : last?.content;
    res.end(
      JSON.stringify({
        id: "msg_mock",
        type: "message",
        role: "assistant",
        model: json.model,
        content: [{ type: "text", text: `MOCK REPLY to: ${String(lastText).slice(0, 60)}` }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 10 },
      }),
    );
  });
});
await new Promise((r) => mock.listen(8097, r));
if (process.argv.includes("--mock-only")) {
  console.log("Mock Claude API on http://localhost:8097");
} else {
  const { chromium } = require("playwright");
  const browser = await chromium.launch(process.env.E2E_PROXY ? { proxy: { server: process.env.E2E_PROXY } } : {});
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => {
    window.__spoken = [];
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { getVoices: () => [], addEventListener() {}, cancel() {}, speak(u) { window.__spoken.push({ text: u.text, lang: u.lang }); setTimeout(() => u.onend?.(), 5); } },
    });
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  });
  const page = await ctx.newPage();
  let failed = false;
  try {
    await page.goto(BASE);
    await page.getByRole("button", { name: /Sign in as Demo student \(Hindi\)/ }).click();
    await page.getByRole("button", { name: "Continue with standard settings" }).click();
    await page.getByRole("link", { name: "Study Mode" }).first().click();
    await page.getByRole("heading", { name: "Study Mode" }).waitFor();

    // 1. Ask a question (as if dictated with Wispr Flow into the question box)
    await page.getByLabel(/Your question/).focus();
    await page.keyboard.insertText("प्रकाश संश्लेषण क्या है? Explain simply.");
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await page.getByText(/MOCK REPLY to: प्रकाश संश्लेषण/).waitFor();
    const r1 = requests.at(-1);
    if (GEMINI) {
      assert.match(r1.url, /models\/gemini-3\.8-flash:generateContent/, "newest stable flash model chosen");
      assert.match(JSON.stringify(r1.json.systemInstruction), /Reply in Hindi \(hi-IN\)/);
    } else {
      assert.equal(r1.json.model, "claude-opus-5-5");
      assert.equal(r1.json.fallbacks, "default");
      assert.match(r1.json.system, /Reply in Hindi \(hi-IN\)/);
    }
    const spoken = await page.evaluate(() => window.__spoken);
    assert.ok(spoken.some((s) => /MOCK REPLY/.test(s.text) && s.lang === "hi-IN"), "reply read aloud in Hindi");
    console.log("PASS ask question → reply shown and read aloud in hi-IN; request shape correct for " + (GEMINI ? "Gemini" : "Claude"));

    // 2. Upload a PDF and summarise it
    const pdf = fs.readFileSync(new URL("./fixtures/sample.pdf", import.meta.url));
    await page.getByLabel(/Attach a PDF or image/).setInputFiles({ name: "photosynthesis.pdf", mimeType: "application/pdf", buffer: pdf });
    await page.getByText("Attached:").waitFor();
    await page.getByRole("button", { name: "Summarise" }).click();
    await page.getByText(/MOCK REPLY to: Summarise the attached/).waitFor();
    const r2 = requests.at(-1).json;
    if (GEMINI) {
      const part = r2.contents[0].parts.find((p) => p.inlineData);
      assert.equal(part.inlineData.mimeType, "application/pdf");
      assert.ok(part.inlineData.data.length > 100);
    } else {
      const doc = r2.messages[0].content.find((b) => b.type === "document");
      assert.equal(doc.source.media_type, "application/pdf");
      assert.ok(doc.source.data.length > 100);
    }
    console.log("PASS PDF upload → sent as a document block → summary reply shown");

    // 3. Image description action
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    await page.getByLabel(/Attach a PDF or image/).setInputFiles({ name: "diagram.png", mimeType: "image/png", buffer: png });
    await page.locator("strong", { hasText: "diagram.png" }).waitFor();
    await page.getByRole("button", { name: /Describe the diagram/ }).click();
    await page.waitForFunction(() => document.querySelectorAll(".bubble.assistant").length >= 3);
    const r3 = requests.at(-1).json;
    if (GEMINI) assert.ok(r3.contents[0].parts.some((p) => p.inlineData?.mimeType === "image/png"));
    else assert.ok(r3.messages[0].content.some((b) => b.type === "image"));
    console.log("PASS image upload → 'Describe the diagram' sends an image block");

    // 4. Rejected file type
    await page.getByLabel(/Attach a PDF or image/).setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
    await page.locator("p.error", { hasText: /Only PDF, PNG, JPEG, GIF and WebP/ }).waitFor();
    console.log("PASS unsupported file type rejected with a clear message");
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/09-study-mock.png`, fullPage: true });
  } catch (e) {
    failed = true;
    console.log("FAIL", e.message.split("\n")[0]);
  } finally {
    await browser.close();
    mock.close();
    process.exitCode = failed ? 1 : 0;
  }
}
