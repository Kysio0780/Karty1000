/**
 * Palety kolorów wyglądu (SPEC 09, 11, 12 — personalizacja).
 *
 * Jeden punkt definicji: gradient stołu (`tableTheme`), kolory SVG rewersu kart
 * (`cardBackTheme`) oraz wzory rewersu (`cardBackPattern`). Aktualny wybór trafia
 * do DOM przez `--table-gradient` (stół) i do `CardBack` przez provider
 * `CardBackStyleContext` (w `App`).
 */

import { createContext, useContext } from "react";

export interface TableTheme {
  id: string;
  label: string;
  /** Składy gradientu w formie CSS (tak jak obecnie w `.game-table`). */
  gradient: string;
  /** Trzy odcienie gradientu — do walidacji kontrastu (SPEC 12). */
  stops: [string, string, string];
}

export interface CardBackTheme {
  id: string;
  label: string;
  /** Kolor podstawy (romb) rewersu. */
  back: string;
  /** Kolor ramki / detali. */
  border: string;
  /** Kolor linii wzoru (presety). */
  pattern: string;
}

export type UiTheme = "light" | "dark";

export const DEFAULT_TABLE_THEME_ID = "green";
export const DEFAULT_CARD_BACK_THEME_ID = "green";
export const DEFAULT_UI_THEME: UiTheme = "light";
/** ID wyboru „Własny" dla stołu i rewersu (kolor z pola hex). */
export const CUSTOM_ID = "custom";

export const TABLE_THEMES: TableTheme[] = [
  {
    id: "green",
    label: "Zielony",
    gradient:
      "radial-gradient(ellipse at 50% 45%, #20523f 0, #184734 55%, #123d2e 100%)",
    stops: ["#20523f", "#184734", "#123d2e"],
  },
  {
    id: "granat",
    label: "Granat",
    gradient:
      "radial-gradient(ellipse at 50% 45%, #243b5c 0, #1f2f4d 55%, #1a2740 100%)",
    stops: ["#243b5c", "#1f2f4d", "#1a2740"],
  },
  {
    id: "bordo",
    label: "Bordo",
    gradient:
      "radial-gradient(ellipse at 50% 45%, #4b3d28 0, #413322 55%, #392c1b 100%)",
    stops: ["#4b3d28", "#413322", "#392c1b"],
  },
];

/*
 * Rewersy są jasne celowo: wszystkie stoły są ciemne, a kontrast rewers↔stół
 * ma być ≥3:1 dla każdej pary (SPEC 09). Ciemne rewersy (np. dawny #16483D)
 * dawały ~1,0:1 względem ciemnego stołu.
 */
export const CARD_BACK_THEMES: CardBackTheme[] = [
  { id: "green", label: "Zielony", back: "#7fae9b", border: "#6e5526", pattern: "#4a3a1c" },
  { id: "granat", label: "Granat", back: "#8aa9c9", border: "#6e5526", pattern: "#4a3a1c" },
  { id: "bordo", label: "Bordo", back: "#c99a8c", border: "#6e5526", pattern: "#4a3a1c" },
];

/** Stare ID presetów — mapowane przy odczycie na najbliższy zachowany (SPEC 12 B). */
export const LEGACY_TABLE_THEME_IDS: Record<string, string> = {
  grafit: "granat",
  brąz: "bordo",
};

export const LEGACY_CARD_BACK_THEME_IDS: Record<string, string> = {
  czerń: "bordo",
  fiolet: "granat",
};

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
  return (
    typeof value === "string" &&
    (value === CUSTOM_ID || TABLE_THEMES.some((t) => t.id === value))
  );
}

export function isCardBackThemeId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value === CUSTOM_ID || CARD_BACK_THEMES.some((t) => t.id === value))
  );
}

export function normalizeTableTheme(value: unknown): string {
  return isTableThemeId(value) ? value : DEFAULT_TABLE_THEME_ID;
}

export function normalizeCardBackTheme(value: unknown): string {
  return isCardBackThemeId(value) ? value : DEFAULT_CARD_BACK_THEME_ID;
}

export function normalizeUiTheme(value: unknown): UiTheme {
  return value === "dark" ? "dark" : DEFAULT_UI_THEME;
}

export function getTableTheme(id: string): TableTheme {
  return TABLE_THEMES.find((theme) => theme.id === id) ?? TABLE_THEMES[0];
}

export function getCardBackTheme(id: string): CardBackTheme {
  return CARD_BACK_THEMES.find((theme) => theme.id === id) ?? CARD_BACK_THEMES[0];
}

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

function hexToRgb(hex: string): [number, number, number] {
  const raw = hex.replace("#", "");
  return [
    parseInt(raw.slice(0, 2), 16),
    parseInt(raw.slice(2, 4), 16),
    parseInt(raw.slice(4, 6), 16),
  ];
}

function rgbToHex(rgb: [number, number, number]): string {
  return (
    "#" +
    rgb
      .map((n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0"))
      .join("")
  );
}

/** Mieszanie koloru z białym (`ratio > 0`) albo czarnym (`ratio < 0`). */
export function mixHex(hex: string, ratio: number): string {
  const [r, g, b] = hexToRgb(hex);
  const target = ratio >= 0 ? 255 : 0;
  const amount = Math.abs(ratio);
  return rgbToHex([r + (target - r) * amount, g + (target - g) * amount, b + (target - b) * amount]);
}

/** Gradient własnego stołu: ten sam kształt co presety, z jednego koloru. */
export function buildCustomTableGradient(color: string): string {
  const base = isHexColor(color) ? color : "#184734";
  return `radial-gradient(ellipse at 50% 45%, ${mixHex(base, 0.08)} 0, ${base} 55%, ${mixHex(base, -0.15)} 100%)`;
}

export function getCustomTableStops(color: string): [string, string, string] {
  const base = isHexColor(color) ? color : "#184734";
  return [mixHex(base, 0.08), base, mixHex(base, -0.15)];
}

export function getTableGradient(settings: {
  tableTheme: string;
  tableCustomColor: string;
}): string {
  if (settings.tableTheme === CUSTOM_ID) {
    return buildCustomTableGradient(settings.tableCustomColor);
  }
  return getTableTheme(settings.tableTheme).gradient;
}

export function getTableStops(settings: {
  tableTheme: string;
  tableCustomColor: string;
}): [string, string, string] {
  if (settings.tableTheme === CUSTOM_ID) {
    return getCustomTableStops(settings.tableCustomColor);
  }
  return getTableTheme(settings.tableTheme).stops;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((n) => n / 255) as [number, number, number];
  const channel = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

/** Kontrast rewersu ≥ 3:1 względem każdego z trzech odcieni stołu. */
export function checkPairContrast(
  tableStops: readonly string[],
  back: string,
): boolean {
  return tableStops.every((stop) => contrastRatio(stop, back) >= 3);
}

export function getCardBackColor(theme: string, customColor: string): string {
  return theme === CUSTOM_ID
    ? isHexColor(customColor)
      ? customColor
      : "#7fae9b"
    : getCardBackTheme(theme).back;
}

/** Kolor linii wzoru: presety ciemne, własny rewers dostaje czytelniejszy wariant. */
export function getPatternColor(back: string, custom: boolean): string {
  if (!custom) return "#4a3a1c";
  return contrastRatio(back, "#4a3a1c") >= contrastRatio(back, "#f1e7c9")
    ? "#4a3a1c"
    : "#f1e7c9";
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
  customColor?: string;
}

/**
 * Styl rewersu kart dla `CardBack`, które nie dostaje propów.
 * `App` podaje wybór gracza przez provider (kolor + wzór, SPEC 11/12).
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
