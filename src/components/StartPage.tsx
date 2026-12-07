import { useEffect, useState } from "react";
import { ArrowRight, Play, RotateCcw } from "lucide-react";
import { GAMES, getGame, type GameId } from "../games/registry";

/**
 * Strona startowa: „Kontynuuj" (zapis ostatniej gry) + „Nowa gra" (lista gier
 * z rejestru). Renderuje się przy pierwszym uruchomieniu, bez zapisu i po
 * kliknięciu „Nowa gra" w trakcie partii (wtedy najpierw potwierdzenie).
 */
export default function StartPage({
  playerName,
  lastGameId,
  canContinue,
  notice,
  roundInProgress,
  switchBlocked,
  onContinue,
  onPickGame,
  onStay,
}: {
  playerName: string;
  lastGameId: GameId;
  canContinue: boolean;
  notice: string;
  roundInProgress: boolean;
  switchBlocked: boolean;
  onContinue: () => void;
  onPickGame: (id: GameId) => void;
  onStay: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);

  // Nowe rozdanie w toku (np. gracz wrócił do stołu) — potwierdzenie od nowa.
  useEffect(() => {
    if (!roundInProgress) setConfirmed(false);
  }, [roundInProgress]);

  // Komunikat „brak zapisu" prowadzi wzrok do listy gier.
  useEffect(() => {
    if (!notice) return;
    const grid = document.getElementById("start-games");
    grid?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [notice]);

  function focusGames() {
    const grid = document.getElementById("start-games");
    grid?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    grid?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }

  const lastGameName = getGame(lastGameId).name;
  const confirmAbandon = roundInProgress && !confirmed;

  return (
    <main className="start-page" aria-label="Strona startowa">
      <div className="start-inner">
        <header className="start-hero">
          <div className="start-brand" aria-hidden="true">
            <span className="brand-emblem">
              <span />
              <span />
              <span />
              <span />
            </span>
            karty<span className="brand-period">.</span>
          </div>
          <span className="start-eyebrow">DOBRZE ROZEGRANY CZAS</span>
          <h1>{playerName ? `Usiądź do stolika, ${playerName}.` : "Usiądź do stolika."}</h1>
          <p>
            Wróć do przerwanej partii albo wybierz grę i zacznij od nowa.
          </p>
        </header>

        {confirmAbandon ? (
          <section className="start-confirm" role="alert">
            <h2>Trwa nierozstrzygnięte rozdanie.</h2>
            <p>
              Nowa partia porzuci bieżący stolik gry {lastGameName} i wyzeruje
              jego zapis. Statystyki zostaną zachowane.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={onStay}
              >
                Zostaję przy stole
              </button>
              <button
                type="button"
                className="button button-green"
                onClick={() => setConfirmed(true)}
              >
                Porzuć rozdanie <RotateCcw size={16} />
              </button>
            </div>
          </section>
        ) : (
          <>
            <div className="start-actions">
              <button
                type="button"
                className="start-action start-action-primary"
                onClick={onContinue}
              >
                <span className="start-action-icon">
                  <Play size={20} strokeWidth={1.6} />
                </span>
                <span className="start-action-copy">
                  <strong>Kontynuuj</strong>
                  <small>
                    {canContinue
                      ? `Wróć do stołu: ${lastGameName}`
                      : "Brak zapisanej partii"}
                  </small>
                </span>
                <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="start-action"
                onClick={focusGames}
              >
                <span className="start-action-icon">
                  <RotateCcw size={20} strokeWidth={1.6} />
                </span>
                <span className="start-action-copy">
                  <strong>Nowa gra</strong>
                  <small>Wybierz grę i poziom przeciwników</small>
                </span>
                <ArrowRight size={17} />
              </button>
            </div>

            {notice && (
              <p className="start-notice" role="status">
                {notice}
              </p>
            )}

            <section className="start-games" id="start-games" aria-label="Lista gier">
              <h2>Nowa gra</h2>
              <div className="game-select-grid">
                {GAMES.map((entry) => {
                  const soon = entry.status === "wkrotce";
                  const active = entry.id === lastGameId;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className={`game-tile ${active ? "is-active" : ""} ${soon ? "is-soon" : ""}`}
                      disabled={soon || switchBlocked}
                      aria-label={
                        soon
                          ? `${entry.name} — wkrótce`
                          : `Nowa partia: ${entry.name}`
                      }
                      onClick={() => onPickGame(entry.id)}
                    >
                      <span className="game-tile-top">
                        <strong>{entry.name}</strong>
                        <span
                          className={`game-tile-status ${soon ? "is-soon" : "is-ready"}`}
                        >
                          {soon ? "wkrótce" : active ? "ostatnia gra" : "gotowa"}
                        </span>
                      </span>
                      <p>{entry.tagline}</p>
                    </button>
                  );
                })}
              </div>
              {switchBlocked && (
                <p className="settings-note" role="status">
                  Trwa sesja gry przez WiFi — wybór gry wróci po zakończeniu
                  połączenia.
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
