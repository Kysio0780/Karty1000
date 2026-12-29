import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  type ReactNode,
} from "react";
import { pl, type MessageKey } from "./pl";
import { en } from "./en";
import { ENGINE_EN_PATTERNS, applyEnginePostTokens } from "./engine";
import {
  DEFAULT_LANGUAGE,
  isLanguage,
  normalizeLanguage,
  type Language,
} from "./language";

export type { Language };
export { DEFAULT_LANGUAGE, isLanguage, normalizeLanguage };
export type TranslationVars = Record<string, string | number>;

let activeLanguage: Language = DEFAULT_LANGUAGE;

const LanguageContext = createContext<Language>(DEFAULT_LANGUAGE);

function interpolate(template: string, vars?: TranslationVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

export function translate(
  key: MessageKey,
  vars?: TranslationVars,
  language: Language = activeLanguage,
): string {
  const template = language === "en" ? en[key] : pl[key];
  return interpolate(template ?? key, vars);
}

/** Tłumaczenie klucza w bieżącym języku (używane w komponentach). */
export function t(key: MessageKey, vars?: TranslationVars): string {
  return translate(key, vars, activeLanguage);
}

/**
 * Tłumaczenie tekstu spoza słownika UI (np. zdarzeń silnika) w miejscu
 * renderu. Nie modyfikuje stanu gry ani zapisu.
 */
export function tr(text: string, vars?: TranslationVars): string {
  if (typeof text !== "string") return text;
  if (activeLanguage === "pl") {
    const polish = (pl as Record<string, string>)[text];
    return interpolate(polish ?? text, vars);
  }
  const dictionary = en as Record<string, string>;
  const direct = dictionary[text];
  if (direct !== undefined) return interpolate(direct, vars);
  for (const [pattern, replacement] of ENGINE_EN_PATTERNS) {
    if (pattern.test(text)) {
      return interpolate(
        applyEnginePostTokens(text.replace(pattern, replacement)),
        vars,
      );
    }
  }
  return interpolate(applyEnginePostTokens(text), vars);
}

export function setActiveLanguage(language: Language): void {
  activeLanguage = language;
  if (typeof document !== "undefined") {
    document.documentElement.lang = language;
  }
}

export function LanguageProvider({
  language,
  children,
}: {
  language: Language;
  children: ReactNode;
}) {
  activeLanguage = language;
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return (
    <LanguageContext.Provider value={language}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): Language {
  return useContext(LanguageContext);
}

export function useT() {
  const language = useContext(LanguageContext);
  return useCallback(
    (key: MessageKey, vars?: TranslationVars) =>
      translate(key, vars, language),
    [language],
  );
}

export type { MessageKey };
