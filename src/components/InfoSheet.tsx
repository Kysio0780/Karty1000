import {
  useEffect,
  useRef,
  type RefObject,
} from "react";
import {
  BookOpen,
  ChevronRight,
  History,
  LogOut,
  Play,
  Settings2,
  Trophy,
  X,
} from "lucide-react";
import { t, tr } from "../i18n";


export interface InfoPlayer {
  name: string;
  detail: string;
  value: string;
  isHuman?: boolean;
}

export interface InfoEvent {
  text: string;
  kind?: string;
}

interface InfoSheetProps {
  open: boolean;
  onClose: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
  players: InfoPlayer[];
  events: InfoEvent[];
  /** Krótki opis zasad bieżącej gry (już przetłumaczony). */
  summary?: string;
  onRules: () => void;
  onSettings: () => void;
  onNewGame: () => void;
  onExit: () => void;
}

export function InfoSheet({
  open,
  onClose,
  triggerRef,
  players,
  events,
  summary,
  onRules,
  onSettings,
  onNewGame,
  onExit,
}: InfoSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dragStartY = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !sheetRef.current) return;
      const focusable = Array.from(
        sheetRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (triggerRef.current) triggerRef.current.focus();
      else previouslyFocused?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  const onDragStart = (event: React.PointerEvent<HTMLDivElement>) => {
    dragStartY.current = event.clientY;
  };
  const onDragEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null) return;
    if (event.clientY - dragStartY.current > 64) onClose();
    dragStartY.current = null;
  };

  return (
    <div
      className="info-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="info-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="info-title"
        ref={sheetRef}
      >
        <div
          className="info-handle"
          onPointerDown={onDragStart}
          onPointerUp={onDragEnd}
        />
        <div className="info-header">
          <h2 id="info-title">{t("Stolik")}</h2>
          <button
            ref={closeRef}
            type="button"
            className="info-close"
            aria-label={t("Zamknij panel")}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <div className="info-body">
          {summary && (
            <section className="info-section" aria-label={t("Zasady gry")}>
              <p className="info-summary">{summary}</p>
            </section>
          )}
          <section className="info-section" aria-label={t("Wyniki")}>
            <div className="info-section-head">
              <Trophy size={16} />
               {t("Wyniki")} </div>
            <div className="info-players">
              {players.map((player) => (
                <div
                  className={`info-player ${player.isHuman ? "is-you" : ""}`}
                  key={player.name}
                >
                  <span className="info-player-name">
                    {player.name}
                    {player.isHuman && <em>  {t("Ty")}</em>}
                  </span>
                  <span className="info-player-detail">{player.detail}</span>
                  <strong>{player.value}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="info-section" aria-label={t("Przebieg")}>
            <div className="info-section-head">
              <History size={16} />
               {t("Przebieg")} </div>
            {events.length === 0 ? (
              <p className="info-empty">{t("Brak zdarzeń w tym rozdaniu.")}</p>
            ) : (
              <ol className="info-events">
                {events.map((event, index) => (
                  <li key={`${event.text}-${index}`}>{tr(event.text)}</li>
                ))}
              </ol>
            )}
          </section>

          <button type="button" className="info-row" onClick={onRules}>
            <span className="info-icon">
              <BookOpen size={18} />
            </span>
            <span className="info-label">{t("Zasady gry")}</span>
            <ChevronRight size={16} />
          </button>
          <button type="button" className="info-row" onClick={onSettings}>
            <span className="info-icon">
              <Settings2 size={18} />
            </span>
            <span className="info-label">{t("Ustawienia")}</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="info-footer">
          <button type="button" className="button button-outline" onClick={onNewGame}>
            <Play size={15} />
             {t("Nowa gra")} </button>
          <button
            type="button"
            className="button button-danger"
            onClick={onExit}
          >
            <LogOut size={15} />
             {t("Wyjdź do menu")} </button>
        </div>
      </div>
    </div>
  );
}