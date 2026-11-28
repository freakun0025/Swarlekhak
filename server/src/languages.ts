import fs from "node:fs";
import path from "node:path";

const file = process.env.LANGUAGES_FILE || path.resolve(process.cwd(), "../shared/languages.json");
export const LANGUAGES: Array<{ code: string; name: string }> = JSON.parse(fs.readFileSync(file, "utf8"));

export function languageName(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.name.split(" – ")[0] ?? code;
}
