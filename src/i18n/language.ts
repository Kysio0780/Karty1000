export type Language = "pl" | "en";

export const DEFAULT_LANGUAGE: Language = "pl";

export function isLanguage(value: unknown): value is Language {
  return value === "pl" || value === "en";
}

export function normalizeLanguage(value: unknown): Language {
  return isLanguage(value) ? value : DEFAULT_LANGUAGE;
}
