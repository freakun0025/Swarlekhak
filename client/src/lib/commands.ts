// Voice/typed command parsing. Commands can arrive from:
//  - the Command box (dictate into it with Wispr Flow, or type), or
//  - the browser speech-recognition fallback.
// Command phrases are currently recognised in English and Hindi only. Every command also
// has a button and a keyboard shortcut, so no language is locked out of any action.

export type CommandId =
  | "start"
  | "repeat_question"
  | "read_answer"
  | "read_last_sentence"
  | "change_last_sentence"
  | "delete_last_sentence"
  | "undo"
  | "confirm_answer"
  | "next"
  | "previous"
  | "submit"
  | "confirm_submit"
  | "cancel"
  | "time_left"
  | "status"
  | "help"
  | "stop"
  | "dictate"
  | "go_to";

export type ParsedCommand = { id: CommandId; number?: number } | null;

const PATTERNS: Array<[CommandId, RegExp]> = [
  ["confirm_submit", /\b(confirm|yes,?) (the )?submi(t|ssion)\b|\byes,? submit\b|जमा करने की पुष्टि|हाँ,? जमा/],
  ["start", /\bstart (the )?(exam|examination|test)\b|\bbegin (the )?(exam|examination)\b|परीक्षा (शुरू|आरंभ)/],
  ["repeat_question", /\b(repeat|read|say)( the)? question( again)?\b|\bquestion again\b|प्रश्न (दोहराओ|दोहराएं|दोबारा|फिर से|पढ़ो)|सवाल (दोहराओ|दोबारा|पढ़ो)|रिपीट (क्वेश्चन|प्रश्न)/],
  ["read_last_sentence", /\bread (the |my )?last sentence\b|आखिरी वाक्य पढ़ो|अंतिम वाक्य पढ़ो/],
  ["change_last_sentence", /\b(change|replace|edit|correct|fix|redo) (the |my )?last sentence\b|आखिरी वाक्य (बदलो|बदलें)|अंतिम वाक्य बदलो/],
  ["delete_last_sentence", /\b(delete|remove|erase) (the |my )?last sentence\b|आखिरी वाक्य (हटाओ|मिटाओ)/],
  ["read_answer", /\b(read|play|repeat)( back)? (my |the )?answer\b|\bread (it )?back\b|(मेरा )?उत्तर (पढ़ो|सुनाओ)|जवाब (पढ़ो|सुनाओ)|(रीड|पढ़ो) (माय )?आंसर/],
  ["undo", /\bundo\b|पूर्ववत|वापस लो/],
  ["confirm_answer", /\b(confirm|save|accept|lock)( my| the| this)? answer\b|उत्तर (की पुष्टि|सहेजो|पक्का)|जवाब (सहेजो|पक्का)|कन्फर्म (आंसर|उत्तर)/],
  ["next", /\bnext( question)?\b|अगला( प्रश्न| सवाल)?|नेक्स्ट/],
  ["previous", /\b(previous|last|go back to the previous|back)( question)?\b|पिछला( प्रश्न| सवाल)?|प्रीवियस/],
  ["submit", /\bsubmit( the| my)?( exam| examination| test| paper)?\b|(परीक्षा )?जमा करो|सबमिट/],
  ["cancel", /\b(cancel|go back|no)\b|रद्द|नहीं/],
  ["time_left", /\b(time left|how much time|remaining time|time remaining)\b|कितना समय|समय बचा/],
  ["status", /\b(status|progress|where am i|summary)\b|स्थिति/],
  ["help", /\b(help|commands|what can i say)\b|मदद|सहायता/],
  ["stop", /\b(stop|quiet|silence|pause)( reading| speaking)?\b|रुको|बंद करो/],
  ["dictate", /\b(dictate|write|type)( my)? answer\b|उत्तर लिखो|बोलकर लिखो/],
];

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, सात: 7, आठ: 8, नौ: 9, दस: 10,
};

export function parseCommand(input: string): ParsedCommand {
  const text = input
    .toLowerCase()
    .replace(/[.,!?।"']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;

  const goTo = text.match(/\b(?:go to|open|jump to)?\s*question (?:number )?(\d+|[a-z]+)\b|प्रश्न (?:संख्या )?(\d+|\S+) पर/);
  if (goTo && !/\b(repeat|read|say|next|previous)\b/.test(text)) {
    const raw = goTo[1] ?? goTo[2];
    const n = /^\d+$/.test(raw) ? Number(raw) : NUMBER_WORDS[raw];
    if (n) return { id: "go_to", number: n };
  }
  for (const [id, re] of PATTERNS) if (re.test(text)) return { id };
  return null;
}

export const COMMAND_HELP: Array<{ say: string; does: string; key: string }> = [
  { say: "Start examination", does: "Begin the exam and hear the first question", key: "" },
  { say: "Repeat question", does: "Hear the current question again", key: "Alt+Q" },
  { say: "Read my answer", does: "Hear your full answer read back", key: "Alt+A" },
  { say: "Read last sentence", does: "Hear only the last sentence", key: "Alt+R" },
  { say: "Change the last sentence", does: "Select the last sentence so your next dictation replaces it", key: "Alt+L" },
  { say: "Delete last sentence", does: "Remove the last sentence", key: "Alt+X" },
  { say: "Undo", does: "Undo the last change made by a command", key: "Alt+U" },
  { say: "Confirm answer", does: "Save this answer as final", key: "Alt+C" },
  { say: "Next question / Previous question", does: "Move between questions", key: "Alt+N / Alt+P" },
  { say: "Go to question 3", does: "Jump to a question", key: "" },
  { say: "Time left", does: "Hear the remaining time", key: "Alt+T" },
  { say: "Status", does: "Hear how many answers are confirmed", key: "Alt+I" },
  { say: "Submit examination", does: "Review and submit (asks you to confirm)", key: "Alt+S" },
  { say: "Stop", does: "Stop reading aloud", key: "Esc" },
  { say: "Dictate answer", does: "Move to the answer box", key: "Alt+W" },
  { say: "Help", does: "Hear the list of commands", key: "Alt+H" },
];
