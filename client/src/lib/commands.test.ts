// Run: cd client && npx --prefix ../server tsx --test src/lib/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCommand } from "./commands";
import { lastSentenceRange, splitSentences } from "./speech";

test("parses core English commands", () => {
  const cases: Array<[string, string]> = [
    ["Start examination.", "start"],
    ["Repeat question", "repeat_question"],
    ["Read my answer.", "read_answer"],
    ["Change the last sentence.", "change_last_sentence"],
    ["read the last sentence", "read_last_sentence"],
    ["delete last sentence", "delete_last_sentence"],
    ["Next question.", "next"],
    ["Previous question", "previous"],
    ["Submit examination.", "submit"],
    ["Confirm submission.", "confirm_submit"],
    ["confirm answer", "confirm_answer"],
    ["How much time is left?", "time_left"],
    ["undo", "undo"],
    ["help", "help"],
  ];
  for (const [input, id] of cases) assert.equal(parseCommand(input)?.id, id, input);
});

test("parses Hindi and transliterated commands", () => {
  assert.equal(parseCommand("अगला प्रश्न")?.id, "next");
  assert.equal(parseCommand("नेक्स्ट क्वेश्चन")?.id, "next");
  assert.equal(parseCommand("पिछला सवाल")?.id, "previous");
  assert.equal(parseCommand("प्रश्न दोहराओ")?.id, "repeat_question");
  assert.equal(parseCommand("मेरा उत्तर पढ़ो")?.id, "read_answer");
  assert.equal(parseCommand("परीक्षा जमा करो")?.id, "submit");
});

test("go to question N", () => {
  assert.deepEqual(parseCommand("Go to question 3"), { id: "go_to", number: 3 });
  assert.deepEqual(parseCommand("question two"), { id: "go_to", number: 2 });
});

test("unknown text is not guessed", () => {
  assert.equal(parseCommand("blorp the flibber"), null);
  assert.equal(parseCommand(""), null);
});

test("last sentence range across scripts", () => {
  const t = "I like rain. It is cool";
  const r = lastSentenceRange(t)!;
  assert.equal(t.slice(r[0], r[1]), "It is cool");
  const h = "भारत एक देश है। यह बड़ा है।";
  const rh = lastSentenceRange(h)!;
  assert.equal(h.slice(rh[0], rh[1]), "यह बड़ा है।");
  const one = "Only one sentence.";
  assert.deepEqual(lastSentenceRange(one), [0, one.length]);
  assert.equal(lastSentenceRange("   "), null);
  assert.deepEqual(splitSentences("A b. C d? E"), ["A b.", "C d?", "E"]);
});
