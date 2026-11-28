import list from "./languages.json";
export const LANGUAGES: Array<{ code: string; name: string }> = list;
export function languageName(code: string) {
  return LANGUAGES.find((l) => l.code === code)?.name ?? code;
}
