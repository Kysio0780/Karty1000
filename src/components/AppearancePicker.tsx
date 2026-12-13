import { useEffect, useRef, useState } from "react";
import { CardBack } from "./Cards";
import {
  CARD_BACK_PATTERNS,
  CARD_BACK_THEMES,
  CUSTOM_ID,
  DEFAULT_CARD_BACK_PATTERN_ID,
  DEFAULT_CARD_BACK_THEME_ID,
  DEFAULT_TABLE_THEME_ID,
  DEFAULT_UI_THEME,
  TABLE_THEMES,
  checkPairContrast,
  getCardBackColor,
  getCustomTableStops,
  getTableStops,
  normalizeUiTheme,
  type UiTheme,
} from "../themes";
import type { Settings } from "../storage";

const CONTRAST_MESSAGE =
  "Ten kolor za słabo odróżnia się od rewersu (stołu). Wybierz inny.";

/**
 * Przycisk „Własny": ukryte `<input type=color>` zapisuje wybór dopiero na
 * natywnym zdarzeniu `change` (SPEC 12), nie przy każdym ruchu w palecie.
 */
function CustomColorOption({
  value,
  label,
  active,
  onPick,
}: {
  value: string;
  label: string;
  active: boolean;
  onPick: (color: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.value = value;
  }, [value]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const handleChange = () => pickRef.current(input.value);
    input.addEventListener("change", handleChange);
    return () => input.removeEventListener("change", handleChange);
  }, []);

  return (
    <label
      className={`appearance-option appearance-custom ${active ? "is-active" : ""}`}
    >
      <input ref={inputRef} type="color" defaultValue={value} aria-label={label} />
      <span
        className="appearance-dot"
        style={{ background: value }}
        aria-hidden="true"
      />
      <span className="appearance-label">Własny</span>
    </label>
  );
}

/**
 * Wygląd (SPEC 11/12): motyw interfejsu, stół, rewers i wzór. Edytowany tylko
 * w menu głównym, zapisywany globalnie w `tysiac.settings.v1`.
 */
export default function AppearancePicker({
  settings,
  onSettings,
}: {
  settings: Settings;
  onSettings: (settings: Settings) => void;
}) {
  const [error, setError] = useState<{
    group: "table" | "back";
    text: string;
  } | null>(null);

  const backColor = getCardBackColor(
    settings.cardBackTheme,
    settings.cardBackCustomColor,
  );
  const tableStops = getTableStops(settings);

  function chooseTheme(theme: UiTheme) {
    onSettings({ ...settings, uiTheme: normalizeUiTheme(theme) });
  }

  function chooseTablePreset(id: string) {
    const stops = getTableStops({
      tableTheme: id,
      tableCustomColor: settings.tableCustomColor,
    });
    if (!checkPairContrast(stops, backColor)) {
      setError({ group: "table", text: CONTRAST_MESSAGE });
      return;
    }
    setError(null);
    onSettings({ ...settings, tableTheme: id });
  }

  function chooseTableCustom(color: string) {
    const stops = getCustomTableStops(color);
    if (!checkPairContrast(stops, backColor)) {
      setError({ group: "table", text: CONTRAST_MESSAGE });
      return;
    }
    setError(null);
    onSettings({ ...settings, tableTheme: CUSTOM_ID, tableCustomColor: color });
  }

  function chooseBackPreset(id: string) {
    const back = getCardBackColor(id, settings.cardBackCustomColor);
    if (!checkPairContrast(tableStops, back)) {
      setError({ group: "back", text: CONTRAST_MESSAGE });
      return;
    }
    setError(null);
    onSettings({ ...settings, cardBackTheme: id });
  }

  function chooseBackCustom(color: string) {
    if (!checkPairContrast(tableStops, color)) {
      setError({ group: "back", text: CONTRAST_MESSAGE });
      return;
    }
    setError(null);
    onSettings({
      ...settings,
      cardBackTheme: CUSTOM_ID,
      cardBackCustomColor: color,
    });
  }

  return (
    <div className="appearance-picker">
      <div className="appearance-field">
        <span className="config-label" id="appearance-theme-label">
          Motyw
        </span>
        <div
          className="appearance-options"
          role="group"
          aria-labelledby="appearance-theme-label"
        >
          {(
            [
              ["light", "Jasny"],
              ["dark", "Ciemny"],
            ] as const
          ).map(([id, label]) => {
            const active = settings.uiTheme === id;
            return (
              <button
                key={id}
                type="button"
                className={`appearance-option appearance-theme-option ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => chooseTheme(id)}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="appearance-field">
        <span className="config-label" id="appearance-table-label">
          Kolor stołu
        </span>
        <div
          className="appearance-options"
          role="group"
          aria-labelledby="appearance-table-label"
        >
          {TABLE_THEMES.map((theme) => {
            const active = settings.tableTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                className={`appearance-option ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => chooseTablePreset(theme.id)}
              >
                <span
                  className="appearance-dot"
                  style={{ background: theme.gradient }}
                  aria-hidden="true"
                />
                <span className="appearance-label">{theme.label}</span>
              </button>
            );
          })}
          <CustomColorOption
            value={settings.tableCustomColor}
            label="Własny kolor stołu"
            active={settings.tableTheme === CUSTOM_ID}
            onPick={chooseTableCustom}
          />
        </div>
        {error?.group === "table" && (
          <p className="appearance-error" role="alert">
            {error.text}
          </p>
        )}
      </div>

      <div className="appearance-field">
        <span className="config-label" id="appearance-back-label">
          Kolor rewersu
        </span>
        <div
          className="appearance-options"
          role="group"
          aria-labelledby="appearance-back-label"
        >
          {CARD_BACK_THEMES.map((theme) => {
            const active = settings.cardBackTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                className={`appearance-option ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => chooseBackPreset(theme.id)}
              >
                <span
                  className="appearance-dot"
                  style={{ background: theme.back }}
                  aria-hidden="true"
                />
                <span className="appearance-label">{theme.label}</span>
              </button>
            );
          })}
          <CustomColorOption
            value={settings.cardBackCustomColor}
            label="Własny kolor rewersu"
            active={settings.cardBackTheme === CUSTOM_ID}
            onPick={chooseBackCustom}
          />
        </div>
        {error?.group === "back" && (
          <p className="appearance-error" role="alert">
            {error.text}
          </p>
        )}
      </div>

      <div className="appearance-field">
        <span className="config-label" id="appearance-pattern-label">
          Wzór rewersu
        </span>
        <div
          className="pattern-options"
          role="group"
          aria-labelledby="appearance-pattern-label"
        >
          {CARD_BACK_PATTERNS.map((pattern) => {
            const active = settings.cardBackPattern === pattern.id;
            return (
              <button
                key={pattern.id}
                type="button"
                className={`pattern-option ${active ? "is-active" : ""}`}
                aria-pressed={active}
                aria-label={`Wzór: ${pattern.label}`}
                onClick={() =>
                  onSettings({ ...settings, cardBackPattern: pattern.id })
                }
              >
                <CardBack
                  className="pattern-option-back"
                  theme={settings.cardBackTheme}
                  pattern={pattern.id}
                  customColor={settings.cardBackCustomColor}
                />
                <span className="appearance-label">{pattern.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        className="button button-outline appearance-reset"
        onClick={() =>
          onSettings({
            ...settings,
            uiTheme: DEFAULT_UI_THEME,
            tableTheme: DEFAULT_TABLE_THEME_ID,
            cardBackTheme: DEFAULT_CARD_BACK_THEME_ID,
            cardBackPattern: DEFAULT_CARD_BACK_PATTERN_ID,
            tableCustomColor: "#184734",
            cardBackCustomColor: "#7fae9b",
          })
        }
      >
        Przywróć domyślne
      </button>
    </div>
  );
}
