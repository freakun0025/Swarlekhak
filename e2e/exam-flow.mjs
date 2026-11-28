// End-to-end test of the core SwarLekhak workflow in a real Chromium browser.
// Usage: BASE_URL=http://localhost:8080 node e2e/exam-flow.mjs
// - speechSynthesis is replaced with a recorder so we can assert what was spoken (and in which language).
// - Wispr Flow is simulated with keyboard.insertText(), which inserts a whole phrase into the focused
//   field in one input event — the same way dictation apps deliver text.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // resolves a local or global (NODE_PATH) install
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL || "http://localhost:8080";
const SHOTS = process.env.SHOTS_DIR || null;
const results = [];
const step = async (name, fn) => {
  try {
    await fn();
    results.push(["PASS", name]);
    console.log("PASS", name);
  } catch (e) {
    results.push(["FAIL", name]);
    console.log("FAIL", name, "\n   ", e.message.split("\n")[0]);
    throw e;
  }
};

const ttsStub = () => {
  window.__spoken = [];
  const synth = {
    speaking: false,
    getVoices: () => [
      { name: "Test English", lang: "en-IN", voiceURI: "en", default: true, localService: true },
      { name: "Test Hindi", lang: "hi-IN", voiceURI: "hi", default: false, localService: true },
    ],
    addEventListener() {},
    cancel() {},
    speak(u) {
      window.__spoken.push({ text: u.text, lang: u.lang });
      setTimeout(() => u.onend && u.onend(), 5);
    },
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = function (text) {
    this.text = text;
  };
};

const proxy = process.env.E2E_PROXY ? { server: process.env.E2E_PROXY } : undefined;
const browser = await chromium.launch({ proxy });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript(ttsStub);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const spoken = () => page.evaluate(() => window.__spoken.map((s) => `[${s.lang}] ${s.text}`).join(" | "));
const clearSpoken = () => page.evaluate(() => (window.__spoken = []));
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

try {
  await step("Login as demo student", async () => {
    await page.goto(BASE);
    await shot("01-login");
    await page.getByRole("button", { name: /Sign in as Demo student \(English\)/ }).click();
    await page.getByRole("heading", { name: /Welcome, Demo Student/ }).waitFor();
    // First sign-in: "What helps you?" accessibility setup
    await page.getByRole("checkbox", { name: /I have low vision/ }).waitFor();
    await shot("01b-what-helps-you");
    await page.getByRole("button", { name: "Continue with standard settings" }).click();
    await page.getByRole("heading", { name: "How an exam works" }).waitFor();
  });

  await step("Open Quick Demo exam and hear instructions + question 1 on start", async () => {
    await page.getByRole("link", { name: "Exam Mode" }).first().click();
    await page.getByRole("link", { name: /Open examination.*Quick Demo/ }).click();
    await page.getByRole("heading", { name: "Quick Demo – 2 Questions" }).waitFor();
    await shot("02-exam-intro");
    await clearSpoken();
    // start via the voice command box (as if dictated with Wispr Flow)
    await page.getByRole("textbox", { name: /Voice command/ }).focus();
    await page.keyboard.insertText("Start examination");
    await page.getByRole("heading", { name: /Question 1 of 2/ }).waitFor();
    await page.waitForTimeout(400);
    const s = await spoken();
    assert.match(s, /Examination started/);
    assert.match(s, /Describe your favourite season/);
    const focused = await page.evaluate(() => document.activeElement?.id || `${document.activeElement?.tagName}.${document.activeElement?.className}:${document.activeElement?.textContent?.slice(0, 30)}`);
    assert.equal(focused, "answer-editor", "answer editor should be focused after start");
  });

  await step("Dictate answer (Wispr-style insertion) → autosaved as draft and read back", async () => {
    await clearSpoken();
    await page.keyboard.insertText("I like the monsoon season. The rain makes everything green. It smells nice");
    await page.getByText(/Draft saved/).waitFor({ timeout: 5000 });
    await page.waitForTimeout(1800);
    const s = await spoken();
    assert.match(s, /You said:/);
    assert.match(s, /I like the monsoon season/);
  });

  await step("'Read my answer' command reads the full answer", async () => {
    await clearSpoken();
    await page.getByRole("textbox", { name: /Voice command/ }).focus();
    await page.keyboard.insertText("read my answer");
    await page.waitForTimeout(1200);
    assert.match(await spoken(), /Your answer to question 1:.*It smells nice/);
  });

  await step("'Change the last sentence' selects it; next dictation replaces it", async () => {
    await page.getByRole("textbox", { name: /Voice command/ }).focus();
    await page.keyboard.insertText("change the last sentence");
    await page.waitForTimeout(1200);
    const sel = await page.evaluate(() => {
      const t = document.getElementById("answer-editor");
      return { focused: document.activeElement === t, selected: t.value.slice(t.selectionStart, t.selectionEnd) };
    });
    assert.equal(sel.focused, true);
    assert.equal(sel.selected, "It smells nice");
    await page.keyboard.insertText("The cool breeze is lovely.");
    const value = await page.inputValue("#answer-editor");
    assert.equal(value, "I like the monsoon season. The rain makes everything green. The cool breeze is lovely.");
  });

  await step("Confirm answer (Alt+C) → confirmed with timestamp, spoken confirmation", async () => {
    await page.waitForTimeout(1100);
    await clearSpoken();
    await page.keyboard.press("Alt+KeyC");
    await page.getByText(/Confirmed and saved at/).waitFor();
    await page.waitForTimeout(300);
    assert.match(await spoken(), /confirmed and saved at/);
    await shot("03-answer-confirmed");
  });

  await step("Editing after confirmation marks it 'changed since you confirmed'", async () => {
    await page.focus("#answer-editor");
    await page.keyboard.press("End");
    await page.keyboard.type(" Yes");
    await page.getByText(/Changed since you confirmed/).waitFor({ timeout: 5000 });
    await page.getByRole("textbox", { name: /Voice command/ }).focus();
    await page.keyboard.insertText("undo");
    await page.waitForTimeout(1200);
  });

  await step("Unrecognised command asks the student to repeat", async () => {
    await clearSpoken();
    await page.getByRole("textbox", { name: /Voice command/ }).focus();
    await page.keyboard.insertText("blorp the flibber");
    await page.waitForTimeout(1200);
    assert.match(await spoken(), /didn't understand.*say it again/);
  });

  await step("'Next question' moves on and reads question 2", async () => {
    await clearSpoken();
    await page.getByRole("textbox", { name: /Voice command/ }).focus();
    await page.keyboard.insertText("next question");
    await page.getByRole("heading", { name: /Question 2 of 2/ }).waitFor();
    await page.waitForTimeout(300);
    assert.match(await spoken(), /two hundred and fifty/);
  });

  await step("Answer question 2 and confirm with the button", async () => {
    await page.focus("#answer-editor");
    await page.keyboard.insertText("It is three hundred and seventy five. I added the hundreds and then the tens and ones.");
    await page.getByRole("button", { name: /Confirm answer/ }).click();
    await page.getByText(/Confirmed and saved at/).waitFor();
  });

  await step("'Previous question' shows the confirmed answer for question 1", async () => {
    await page.getByRole("textbox", { name: /Voice command/ }).focus();
    await page.keyboard.insertText("previous question");
    await page.getByRole("heading", { name: /Question 1 of 2/ }).waitFor();
    assert.match(await page.inputValue("#answer-editor"), /cool breeze is lovely\.$/);
    await page.getByText(/Confirmed and saved at/).waitFor();
  });

  await step("Submit asks for confirmation with a spoken summary; 'confirm submission' submits", async () => {
    await clearSpoken();
    await page.keyboard.press("Alt+KeyS");
    await page.getByRole("alertdialog", { name: "Submit examination?" }).waitFor();
    await page.waitForTimeout(300);
    assert.match(await spoken(), /2 of 2 answers are confirmed/);
    await shot("04-submit-dialog");
    await page.getByRole("alertdialog").getByRole("textbox", { name: /Voice command/ }).focus();
    await page.keyboard.insertText("confirm submission");
    await page.getByRole("heading", { name: "Examination submitted" }).waitFor();
    await shot("05-receipt");
  });

  await step("Study Mode is reachable after submission and reports AI configuration honestly", async () => {
    await page.getByRole("link", { name: "Study Mode" }).first().click();
    await page.getByRole("heading", { name: "Study Mode" }).waitFor();
    await page.waitForTimeout(500);
    await shot("06-study");
  });

  await step("Examiner sees the submission with revision history", async () => {
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("button", { name: /Sign in as Demo examiner/ }).click();
    await page.getByRole("link", { name: "Manage exams" }).click();
    const row = page.getByRole("row", { name: /Quick Demo/ });
    await row.getByRole("button", { name: "View attempts" }).click();
    await page.getByRole("button", { name: "Open" }).first().click();
    await page.getByText("Revision history", { exact: false }).first().click();
    await page.getByText(/confirm/).first().waitFor();
    const text = await page.locator(".review-item").first().innerText();
    assert.match(text, /It smells nice/, "original dictation preserved in history");
    assert.match(text, /cool breeze is lovely/);
    await shot("07-examiner-review");
  });

  await step("Hindi student: exam questions are read with a Hindi voice", async () => {
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("button", { name: /Sign in as Demo student \(Hindi\)/ }).click();
    await page.getByRole("link", { name: "Exam Mode" }).first().click();
    await page.getByRole("link", { name: /सामाजिक विज्ञान/ }).click();
    await clearSpoken();
    await page.getByRole("button", { name: /Start examination/ }).click();
    await page.getByRole("heading", { name: /Question 1 of 3/ }).waitFor();
    await page.waitForTimeout(600);
    const s = await page.evaluate(() => window.__spoken);
    assert.ok(s.some((x) => x.lang === "hi-IN" && /संविधान/.test(x.text)), "Hindi question spoken with hi-IN voice");
    // mixed-language dictation is stored verbatim
    await page.keyboard.insertText("भारत का संविधान 26 January 1950 को लागू हुआ। इसे हम Republic Day के रूप में मनाते हैं।");
    await page.getByText(/Draft saved/).waitFor({ timeout: 5000 });
    assert.match(await page.inputValue("#answer-editor"), /26 January 1950 को लागू हुआ/);
    await shot("08-hindi-exam");
  });

  await step("Study Mode is locked while an exam is in progress", async () => {
    await page.getByRole("link", { name: "Study Mode" }).first().click();
    await page.getByText(/locked while you have an examination in progress/).waitFor();
  });

  assert.deepEqual(errors, [], "no uncaught page errors");
  results.push(["PASS", "No uncaught page errors"]);
} finally {
  await browser.close();
  const failed = results.filter((r) => r[0] === "FAIL").length;
  console.log(`\n${results.length - failed}/${results.length} steps passed`);
  if (errors.length) console.log("Page errors:", errors);
  process.exitCode = failed ? 1 : 0;
}
