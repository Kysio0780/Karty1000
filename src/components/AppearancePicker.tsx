import { useState } from "react";
import { CardBack } from "./Cards";
import {
  CARD_BACK_PATTERNS,
  CARD_BACK_THEMES,
  DEFAULT_CARD_BACK_PATTERN_ID,
  DEFAULT_CARD_BACK_THEME_ID,
  DEFAULT_MOTYW,
  DEFAULT_TABLE_THEME_ID,
  MOTYWY,
  checkPairContrast,
  getCardBackTheme,
  getMotyw,
  getTableGradient,
  getTableStops,
} from "../themes";
import type { Settings } from "../storage";
import { t, type MessageKey } from "../i18n";


const CONTRAST_MESSAGE =
  t("Ten kolor za słabo odróżnia się od rewersu (stołu). Wybierz inny.");

/**
 * Wygląd (SPEC 11/12/13/34): motyw (tło, panele, przyciski, stół), kolor
 * i wzór rewersu. Edytowany w menu głównym, zapisywany globalnie w
 * `tysiac.settings.v1`. Karty i plansze gier zostają bez zmian.
 */
export default function AppearancePicker({
  settings,
  onSettings,
}: {
  settings: Settings;
  onSettings: (settings: Settings) => void;
}) {
  const [error, setError] = useState<string | null>(null);

  const activeMotyw = getMotyw(settings.motyw);
  const tableStops = getTableStops(settings);
  // Tło opcji rewersu = gradient aktualnie wybranego motywu (SPEC 34),
  // tekst w kolorze czytelnym na stole motywu.
  const tableGradient = getTableGradient(settings);

  function chooseMotyw(id: string) {
    const motif = getMotyw(id);
    setError(null);
    onSettings({ ...settings, motyw: motif.id, uiTheme: motif.uiTheme });
  }

  function chooseBackPreset(id: string) {
    const back = getCardBackTheme(id).back;
    // W motywach ciemnych pilnujemy kontrastu rewers↔stół ≥ 3:1 (SPEC 09).
    // Jasny krem ma jasny stół, a rewersy kart zostają bez zmian (SPEC 34).
    if (
      activeMotyw.uiTheme === "dark" &&
      !checkPairContrast(tableStops, back)
    ) {
      setError(CONTRAST_MESSAGE);
      return;
    }
    setError(null);
    onSettings({ ...settings, cardBackTheme: id });
  }

  return (
    <div className="appearance-picker">
      <div className="appearance-field">
        <span className="config-label" id="appearance-motyw-label">
           {t("Motyw")} </span>
        <div
          className="appearance-theme-grid"
          role="group"
          aria-labelledby="appearance-motyw-label"
        >
          {MOTYWY.map((motyw) => {
            const active = activeMotyw.id === motyw.id;
            return (
              <button
                key={motyw.id}
                type="button"
                className={`appearance-theme-card ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => chooseMotyw(motyw.id)}
              >
                <span
                  className="appearance-theme-thumb"
                  style={{ background: motyw.gradient }}
                  aria-hidden="true"
                >
                  <span
                    className="appearance-theme-accent"
                    style={{ background: motyw.accent }}
                  />
                </span>
                <span className="appearance-label">{t(motyw.label as MessageKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="appearance-field">
        <span className="config-label" id="appearance-back-label">
           {t("Kolor rewersu")} </span>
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
                style={{ background: tableGradient, color: "var(--table-text)" }}
                aria-pressed={active}
                onClick={() => chooseBackPreset(theme.id)}
              >
                <span
                  className="appearance-dot"
                  style={{ background: theme.back }}
                  aria-hidden="true"
                />
                <span className="appearance-label">{t(theme.label as MessageKey)}</span>
              </button>
            );
          })}
        </div>
        {error && (
          <p className="appearance-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="appearance-field">
        <span className="config-label" id="appearance-pattern-label">
           {t("Wzór rewersu")} </span>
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
                aria-label={t("Wzór: {pattern}", {
                  pattern: t(pattern.label as MessageKey),
                })}
                onClick={() =>
                  onSettings({ ...settings, cardBackPattern: pattern.id })
                }
              >
                <CardBack
                  className="pattern-option-back"
                  theme={settings.cardBackTheme}
                  pattern={pattern.id}
                />
                <span className="appearance-label">{t(pattern.label as MessageKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        className="button button-outline appearance-reset"
        onClick={() => {
          setError(null);
          onSettings({
            ...settings,
            motyw: DEFAULT_MOTYW,
            uiTheme: getMotyw(DEFAULT_MOTYW).uiTheme,
            tableTheme: DEFAULT_TABLE_THEME_ID,
            cardBackTheme: DEFAULT_CARD_BACK_THEME_ID,
            cardBackPattern: DEFAULT_CARD_BACK_PATTERN_ID,
          });
        }}
      >
         {t("Przywróć domyślne")} </button>
    </div>
  );
}
