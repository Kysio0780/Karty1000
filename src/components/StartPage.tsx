import { useEffect, useState, useRef, type KeyboardEvent } from "react";
import { RotateCcw, SkipForward } from "lucide-react";
import { GAMES, getGame, type GameId } from "../games/registry";

/**
 * Strona startowa: wybór gry z listy. Brak przycisków Kontynuuj/Nowa gra.
 * Renderuje się przy pierwszym uruchomieniu i po opuszczeniu stołu.
 */
export default function StartPage({
  lastGameId,
  notice,
  roundInProgress,
  switchBlocked,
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

  // Nowe rozdanie w toku (np. gracz wrócił do stołu) - potwierdzenie od nowa.
  useEffect(() => {
    if (!roundInProgress) setConfirmed(false);
  }, [roundInProgress]);

  // Komunikat "brak zapisu" prowadzi wzrok do listy gier.
  useEffect(() => {
    if (!notice) return;
    const grid = document.getElementById("start-games");
    grid?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [notice]);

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
          <h1>Wybierz grę</h1>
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
                          ? `${entry.name} - wkrótce`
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
                  Trwa sesja gry przez WiFi - wybór gry wróci po zakończeniu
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

/**
 * Wideo przejścia przed planszą gry.
 * Autoodtwarzanie (muted), 3 s timeout, skip klik/Esc/Space, prefers-reduced-motion.
 * play() wywoływane w onCanPlay - gwarantuje, że wideo jest gotowe.
 */
export function TransitionVideo({ onDone }: { onDone: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const doneRef = useRef(false);
  const prefersReducedMotion = useRef(false);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    videoRef.current?.pause();
    onDone();
  };

  useEffect(() => {
    prefersReducedMotion.current = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReducedMotion.current) {
      finish();
      return;
    }
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    v.preload = "auto";
    const onCanPlay = () => {
      v.play().catch(() => finish());
    };
    const onError = () => finish();
    v.addEventListener("canplay", onCanPlay, { once: true });
    v.addEventListener("error", onError, { once: true });
    timerRef.current = window.setTimeout(finish, 3000);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      v.removeEventListener("canplay", onCanPlay);
      v.removeEventListener("error", onError);
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
      e.preventDefault();
      finish();
    }
  };

  return (
    <div
      className="transition-video"
      role="presentation"
      aria-hidden="true"
      onClick={finish}
      onKeyDown={onKeyDown}
      tabIndex={0}
    >
      <div className="transition-frame">
        <video
          ref={videoRef}
          src={`${import.meta.env.BASE_URL}przejscie-karty-pion.mp4`}
          playsInline
          muted
        />
        <button
          className="transition-skip"
          type="button"
          aria-label="Pomiń wideo"
          onClick={finish}
        >
          <SkipForward size={20} />
        </button>
      </div>
    </div>
  );
}