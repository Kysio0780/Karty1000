/**
 * Palety kolorów wyglądu (SPEC 09 — personalizacja).
 *
 * Wszystkie motywy mapują się tutaj (jeden punkt definicji): gradient stołu
 * (`tableTheme`) oraz kolory SVG rewersu kart (`cardBackTheme`).
 * Aktualny wybór trafia do DOM przez `--table-gradient` (stół)
 * i do `CardBack` przez provider `CardBackThemeContext` (w `App`).
 */

import { createContext, useContext } from "react";

export interface TableTheme {
  id: string;
  label: string;
  /** Składy gradientu w formie CSS (tak jak obecnie w `.game-table`). */
  gradient: string;
}

export interface CardBackTheme {
  id: string;
  label: string;
  /** Kolor podstawy (romb) rewersu. */
  back: string;
  /** Kolor ramki / detali złotych. */
  border: string;
  /** Kolor szufladki w wzórce. */
  pattern: string;
}

export const DEFAULT_TABLE_THEME_ID = "green";
export const DEFAULT_CARD_BACK_THEME_ID = "green";

export const TABLE_THEMES: TableTheme[] = [
  {
    id: "green",
    label: "Zielony",
    gradient:
      "radial-gradient(ellipse at 50% 45%, #20523f 0, #184734 55%, #123d2e 100%)",
  },
  {
    id: "granat",
    label: "Granat",
    gradient:
      "radial-gradient(ellipse at 50% 45%, #243b5c 0, #1f2f4d 55%, #1a2740 100%)",
  },
  {
    id: "bordo",
    label: "Bordo",
    gradient:
      "radial-gradient(ellipse at 50% 45%, #4b3d28 0, #413322 55%, #392c1b 100%)",
  },
  {
    id: "grafit",
    label: "Grafit",
    gradient:
      "radial-gradient(ellipse at 50% 45%, #2f2a4d 0, #282348 55%, #221e3a 100%)",
  },
  {
    id: "brąz",
    label: "Brąz",
    gradient:
      "radial-gradient(ellipse at 50% 45%, #4a3626 0, #3f2c1c 55%, #362a1b 100%)",
  },
];

/*
 * Rewersy są jasne celowo: wszystkie stoły są ciemne, a kontrast rewers↔stół
 * ma być ≥3:1 dla każdej pary (SPEC 09). Ciemne rewersy (np. dawny #16483D)
 * dawały ~1,0:1 względem ciemnego stołu. Złote obramowanie zostaje, tylko
 * przyciemnione do brązowego złota, żeby było czytelne na jasnym rombie.
 */
export const CARD_BACK_THEMES: CardBackTheme[] = [
  { id: "green", label: "Zielony", back: "#7fae9b", border: "#6e5526", pattern: "#4a3a1c" },
  { id: "granat", label: "Granat", back: "#8aa9c9", border: "#6e5526", pattern: "#4a3a1c" },
  { id: "bordo", label: "Bordo", back: "#c99a8c", border: "#6e5526", pattern: "#4a3a1c" },
  { id: "czerń", label: "Szary", back: "#a8a49c", border: "#6e5526", pattern: "#4a3a1c" },
  { id: "fiolet", label: "Fiolet", back: "#b49acd", border: "#6e5526", pattern: "#4a3a1c" },
];

/** Wzory wypełnienia rewersu (SPEC 11) — niezależne od koloru. */
export interface CardBackPattern {
  id: string;
  label: string;
}

export const DEFAULT_CARD_BACK_PATTERN_ID = "romb";

export const CARD_BACK_PATTERNS: CardBackPattern[] = [
  { id: "romb", label: "Romb" },
  { id: "pasy", label: "Pasy" },
  { id: "krata", label: "Krata" },
  { id: "kola", label: "Kółka" },
  { id: "szewron", label: "Szewron" },
];


export function isTableThemeId(value: unknown): value is string {
  return typeof value === "string" && TABLE_THEMES.some((t) => t.id === value);
}

export function isCardBackThemeId(value: unknown): value is string {
  return typeof value === "string" && CARD_BACK_THEMES.some((t) => t.id === value);
}

export function normalizeTableTheme(value: unknown): string {
  return isTableThemeId(value) ? value : DEFAULT_TABLE_THEME_ID;
}

export function normalizeCardBackTheme(value: unknown): string {
  return isCardBackThemeId(value) ? value : DEFAULT_CARD_BACK_THEME_ID;
}

export function getTableTheme(id: string): TableTheme {
  return TABLE_THEMES.find((theme) => theme.id === id) ?? TABLE_THEMES[0];
}

export function getCardBackTheme(id: string): CardBackTheme {
  return CARD_BACK_THEMES.find((theme) => theme.id === id) ?? CARD_BACK_THEMES[0];
}

export function isCardBackPatternId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    CARD_BACK_PATTERNS.some((pattern) => pattern.id === value)
  );
}

export function normalizeCardBackPattern(value: unknown): string {
  return isCardBackPatternId(value) ? value : DEFAULT_CARD_BACK_PATTERN_ID;
}

export function getCardBackPattern(id: string): CardBackPattern {
  return (
    CARD_BACK_PATTERNS.find((pattern) => pattern.id === id) ??
    CARD_BACK_PATTERNS[0]
  );
}

export interface CardBackStyle {
  theme: string;
  pattern: string;
}

/**
 * Styl rewersu kart dla `CardBack`, które nie dostaje propów.
 * `App` podaje wybór gracza przez provider (kolor + wzór, SPEC 11).
 */
export const CardBackStyleContext = createContext<CardBackStyle>({
  theme: DEFAULT_CARD_BACK_THEME_ID,
  pattern: DEFAULT_CARD_BACK_PATTERN_ID,
});

export function useCardBackStyle(): CardBackStyle {
  return useContext(CardBackStyleContext);
}

/** Adapter dla starszych użyć: zwraca sam identyfikator koloru rewersu. */
export function useCardBackThemeId(): string {
  return useCardBackStyle().theme;
}
