import { Check } from "lucide-react";
import { CardBack } from "./Cards";
import {
  CARD_BACK_PATTERNS,
  CARD_BACK_THEMES,
  DEFAULT_CARD_BACK_PATTERN_ID,
  DEFAULT_CARD_BACK_THEME_ID,
  DEFAULT_TABLE_THEME_ID,
  TABLE_THEMES,
  getTableTheme,
} from "../themes";
import type { Settings } from "../storage";

/**
 * Wygląd stołu i rewersów kart (SPEC 10): edytowany tylko w menu głównym,
 * zapisywany globalnie w `tysiac.settings.v1` (bez nowych kluczy).
 */
export default function AppearancePicker({
  settings,
  onSettings,
}: {
  settings: Settings;
  onSettings: (settings: Settings) => void;
}) {
  const table = getTableTheme(settings.tableTheme);

  return (
    <div className="appearance-picker">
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
                onClick={() =>
                  onSettings({ ...settings, tableTheme: theme.id })
                }
              >
                <span
                  className="appearance-dot"
                  style={{ background: theme.gradient }}
                  aria-hidden="true"
                />
                <span className="appearance-label">{theme.label}</span>
                {active && <Check size={12} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="appearance-field">
        <span className="config-label" id="appearance-back-label">
          Rewers kart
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
                onClick={() =>
                  onSettings({ ...settings, cardBackTheme: theme.id })
                }
              >
                <span
                  className="appearance-dot"
                  style={{ background: theme.back }}
                  aria-hidden="true"
                />
                <span className="appearance-label">{theme.label}</span>
                {active && <Check size={12} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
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
                />
                <span className="appearance-label">{pattern.label}</span>
                {active && <Check size={12} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="appearance-field">
        <span className="config-label">Podgląd</span>
        <div className="appearance-preview" aria-hidden="true">
          <div
            className="settings-preview-table"
            style={{ background: table.gradient }}
          >
            {[0, 1, 2].map((index) => (
              <CardBack
                key={`table-${index}`}
                theme={settings.cardBackTheme}
                pattern={settings.cardBackPattern}
              />
            ))}
          </div>
          <div className="settings-preview-cardbacks">
            {CARD_BACK_THEMES.map((theme) => (
              <CardBack
                key={`back-${theme.id}`}
                theme={theme.id}
                pattern={settings.cardBackPattern}
              />
            ))}
          </div>
        </div>
      </div>

      <button
        type="button"
        className="button button-outline appearance-reset"
        onClick={() =>
          onSettings({
            ...settings,
            tableTheme: DEFAULT_TABLE_THEME_ID,
            cardBackTheme: DEFAULT_CARD_BACK_THEME_ID,
            cardBackPattern: DEFAULT_CARD_BACK_PATTERN_ID,
          })
        }
      >
        Przywróć domyślne
      </button>
    </div>
  );
}
