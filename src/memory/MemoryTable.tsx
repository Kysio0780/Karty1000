import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { ArrowRight, Check, Hand, RotateCcw, UsersRound } from "lucide-react";
import { type AIDifficulty, type Difficulty } from "../game";
import { CardBack, PlayingCard } from "../components/Cards";
import Modal from "../components/Modal";
import { TableLayout } from "../components/TableLayout";
import { TrophyIcon } from "../components/TrophyIcon";
import { getAvatarForPlayer } from "../utils/avatars";
import { competitionRanks, trophyRank } from "../utils/trophies";
import {
  chooseMemoryAIAction,
  MEMORY_CARD_COUNT,
  MEMORY_PAIR_COUNT,
  memoryMatchedCount,
  memoryReducer,
  type MemoryAction,
  type MemoryGameState,
} from "./memory";
import { loadMemoryGame, saveMemoryGame } from "./storage";
import { t, tr } from "../i18n";


const speedDelay = { slow: 1500, normal: 900, fast: 350 };

export interface MemorySnapshotPlayer {
  name: string;
  pairs: number;
  attempts: number;
  isHuman: boolean;
}

export interface MemorySnapshotEvent {
  text: string;
  kind: string;
}

export interface MemorySnapshot {
  pairs: number;
  attempts: number;
  players: MemorySnapshotPlayer[];
  events: MemorySnapshotEvent[];
}

function pairsText(count: number): string {
  if (count === 1) return t("1 para");
  const lastTwo = count % 100;
  const last = count % 10;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return t("{count} pary", { count });
  }
  return t("{count} par", { count });
}

export default function MemoryTable({
  playerName,
  difficulty,
  speed = "normal",
  onNewGame,
  onMenu,
  onProgressChange,
  onSnapshot,
  link,
  initialState,
  initialHumanSeats,
}: {
  playerName: string;
  difficulty: Difficulty;
  speed?: "slow" | "normal" | "fast";
  onNewGame: () => void;
  onMenu?: () => void;
  onProgressChange?: (inProgress: boolean) => void;
  onSnapshot?: (snapshot: MemorySnapshot) => void;
  link?: {
    state: MemoryGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    send: (action: MemoryAction) => void;
  };
  /** Nowa partia z panelu: gotowy stan zamiast wczytywania zapisu. */
  initialState?: MemoryGameState;
  initialHumanSeats?: number[];
}) {
  const [localState, localDispatch] = useReducer(
    (previous: MemoryGameState, action: MemoryAction) =>
      memoryReducer(previous, action),
    undefined,
    () => initialState ?? loadMemoryGame(playerName, difficulty),
  );
  const state = link ? link.state : localState;
  // SPEC 25: w Hot Seat wszystkie wybrane miejsca są ludzkie (stały układ
  // plakietek: miejsce 1 u dołu, pozostałe u góry). Online rządzi localSeat.
  const humanSeats = link
    ? link.humanSeats
    : (initialHumanSeats ?? localState.humanSeats ?? [0]);
  const hotSeat = !link && humanSeats.length > 1;
  const humanSeat = link ? link.localSeat : (humanSeats[0] ?? 0);
  const dispatch = useCallback(
    (action: MemoryAction) => {
      if (link) link.send(action);
      else localDispatch(action);
    },
    [link],
  );
  const [saved, setSaved] = useState(true);
  const [flashPair, setFlashPair] = useState<number[]>([]);
  const prevMatchedRef = useRef<Set<number>>(new Set());
  const solo = state.playerCount <= 1;
  const online = !link || link.connected;
  const activeSeatIsHuman =
    state.phase === "playing" &&
    (link ? state.turn === humanSeat : humanSeats.includes(state.turn));
  const myTurn = activeSeatIsHuman && online;
  const localTurn = state.phase === "playing" && state.turn === humanSeat && online;
  const matchedPairs = memoryMatchedCount(state);
  const hiddenCards = MEMORY_CARD_COUNT - matchedPairs * 2;
  const recentEvents = [...state.log].slice(-6).reverse();
  const gameOver = state.phase === "gameOver";

  useEffect(() => {
    if (link) return;
    setSaved(saveMemoryGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase === "playing" || state.phase === "resolve");
  }, [state.phase, onProgressChange]);

  useEffect(() => {
    onSnapshot?.({
      pairs: matchedPairs,
      attempts: state.attempts[humanSeat] ?? 0,
      players: state.playerNames.map((name, player) => ({
        name,
        pairs: state.pairs[player],
        attempts: state.attempts[player] ?? 0,
        isHuman: link ? player === humanSeat : humanSeats.includes(player),
      })),
      events: state.log.slice(-6).reverse().map((event) => ({
        text: event.text,
        kind: event.kind,
      })),
    });
  }, [state, humanSeat, matchedPairs, onSnapshot]);

  // Krótki złoty błysk nowo znalezionej pary (bez animacji przy reduced-motion).
  useEffect(() => {
    const matchedNow = new Set<number>();
    state.cards.forEach((card, index) => {
      if (card.matched) matchedNow.add(index);
    });
    const fresh: number[] = [];
    matchedNow.forEach((index) => {
      if (!prevMatchedRef.current.has(index)) fresh.push(index);
    });
    prevMatchedRef.current = matchedNow;
    if (!fresh.length) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setFlashPair(fresh);
    const timer = window.setTimeout(() => setFlashPair([]), 500);
    return () => window.clearTimeout(timer);
  }, [state.cards]);

  // Offline: AI odkrywa karty w tempie, a po chybieniu próba zamyka się sama.
  useEffect(() => {
    if (link) return;
    if (state.phase === "resolve") {
      const timer = window.setTimeout(
        () => localDispatch({ type: "RESOLVE" }),
        Math.max(650, speedDelay[speed]),
      );
      return () => window.clearTimeout(timer);
    }
    // SPEC 25: Hot Seat wyłącza AI dla wszystkich miejsc ludzkich.
    if (state.phase !== "playing" || humanSeats.includes(state.turn)) return;
    const level = state.aiLevels?.[Math.max(0, state.turn - 1)] ?? "hard";
    const action = chooseMemoryAIAction(state, state.turn, level);
    if (!action) return;
    const timer = window.setTimeout(
      () => localDispatch(action),
      Math.max(650, speedDelay[speed]),
    );
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeats]);

  function flip(index: number) {
    if (!myTurn) return;
    if (!link && !online) return;
    dispatch({ type: "FLIP", seat: state.turn, index });
  }

  // Kolejność ekranowa zgodna ze wskazówkami zegara od gracza na dole:
  // +1 = lewo, +2 = góra (przy 4 graczach), +3 = prawo. TableLayout
  // przypisuje kolejno górę, lewo, prawo, więc dla 4 graczy lista idzie
  // jako [+2, +1, +3] (wzór Kierki).
  const opponentSeats = Array.from(
    { length: state.playerCount },
    (_, seat) => seat,
  )
    .filter((seat) => seat !== humanSeat)
    .sort(
      (a, b) =>
        ((a - humanSeat + state.playerCount) % state.playerCount) -
        ((b - humanSeat + state.playerCount) % state.playerCount),
    );
  const opponentDisplaySeats =
    opponentSeats.length === 3
      ? [opponentSeats[1], opponentSeats[0], opponentSeats[2]]
      : opponentSeats;
  const opponents = opponentDisplaySeats.map((seat, index) => {
      // Sala Wi-Fi: tylko realnie połączony człowiek dostaje „Wi-Fi";
      // brakujące miejsce (albo po rozłączeniu gościa) zajmuje AI.
      const remote = Boolean(link && humanSeats.includes(seat));
      const ai = !remote && (Boolean(link) || !hotSeat);
      return {
      seat: (index + 1) as 1 | 2 | 3,
      name: state.playerNames[seat],
      cards: hiddenCards,
      type: remote ? ("remote" as const) : ai ? ("ai" as const) : ("human" as const),
      difficulty: (ai
        ? (state.aiLevels?.[Math.max(0, seat - 1)] ?? "hard")
        : undefined) as AIDifficulty | undefined,
      active: !gameOver && state.turn === seat,
      status:
        hotSeat && !gameOver && state.turn === seat
          ? ("playing" as const)
          : null,
      avatar: getAvatarForPlayer(state.playerNames[seat]),
      extra: (
        <span className="memory-pairs-pill">{t("Pary:")} {state.pairs[seat]}</span>
      ),
      variant: "standard" as const,
      disconnected: remote && link ? !link.connected : false,
      // Memory: na plakietce tylko „Pary: n” (bez liczby i ikon kart).
      showCards: false,
      };
    });

  const statusLine = (
    <span className="memory-hud-status">
       {t("Pary:")} {matchedPairs} / {MEMORY_PAIR_COUNT}
      {solo
        ? t(" · Próby: {attempts}", { attempts: state.attempts[0] ?? 0 })
        : t(" · Tura: {name}", { name: state.playerNames[state.turn] })}
    </span>
  );

  const humanStatus = gameOver
    ? t("Koniec gry")
    : state.phase === "resolve"
      ? t("Zakrywanie kart…")
      : localTurn
        ? t("Twój ruch")
        : hotSeat
          ? t("Ruch: {name}", { name: state.playerNames[state.turn] })
          : t("{name} myśli…", { name: state.playerNames[state.turn] });

  // Puchary 1–3 w modalu końca gry: pary malejąco, competition ranking.
  const finalRanks = gameOver
    ? competitionRanks(state.pairs, "desc")
    : null;
  const soloAttempts = state.attempts[0] ?? 0;
  const resultTitle = gameOver
    ? solo
      ? t("Koniec gry")
      : state.winner !== null
        ? t("{name} wygrywa Memory!", { name: state.playerNames[state.winner] })
        : t("Remis!")
    : "";
  const resultSubtitle = gameOver
    ? solo
      ? t("Wszystkie {count} par znalezione. Próby: {attempts}.", {
          count: MEMORY_PAIR_COUNT,
          attempts: soloAttempts,
        })
      : state.winner !== null
        ? t("Najwięcej par przy stole: {pairs}.", {
            pairs: state.pairs[state.winner],
          })
        : t("Równa liczba par.")
    : "";

  return (
    <div className="game-layout">
      <section className="play-column" aria-label={t("Stół do gry w Memory")}>
        <div className="section-heading">
          <h2>
             {t("Twój stolik")}<span className="table-mode">{t("Memory")}</span>
          </h2>
          <span className="round-number">{t("Gra 01")}</span>
        </div>

        <TableLayout
          playerCount={state.playerCount as 1 | 2 | 3 | 4}
          humanSeat={humanSeat}
          opponents={opponents}
          status={statusLine}
          bottomLeftLabel={t("TWOJE PARY")}
          tableClassName={`memory-table memory-count-${state.playerCount}${solo ? " is-solo" : ""}${hotSeat ? " memory-hotseat" : ""}`}
          center={
            <div
              className="memory-grid"
              role="grid"
              aria-label={t("Pole Memory — 24 karty")}
            >
              {state.cards.map((card, index) => {
                const picked = state.currentPicks.includes(index);
                const isFirstPick = picked && state.currentPicks[0] === index;
                const cellClass = [
                  "memory-cell",
                  card.matched ? "is-matched" : "",
                  flashPair.includes(index) ? "is-pair" : "",
                ]
                  .filter(Boolean)
                  .join(" ");

                if (card.revealed || card.matched) {
                  return (
                    <div
                      key={card.id}
                      className={`${cellClass} is-revealed ${isFirstPick ? "is-first" : ""}`}
                      data-index={index}
                    >
                      <span className="memory-card-inner">
                        <PlayingCard
                          card={card}
                          interactive
                          disabled={false}
                        />
                      </span>
                    </div>
                  );
                }
                return (
                  <button
                    key={card.id}
                    type="button"
                    className="memory-cell memory-cell-back"
                    data-index={index}
                    onClick={() => flip(index)}
                    disabled={!myTurn}
                    aria-label={t("Karta {number}, zakryta", {
                      number: index + 1,
                    })}
                  >
                    <span className="memory-card-inner">
                      <CardBack className="memory-card-back" />
                    </span>
                  </button>
                );
              })}
            </div>
          }
          hand={null}
          humanSeatNode={
            <div
              className={`human-seat memory-human-seat ${localTurn ? "your-turn" : ""}`}
            >
              <span className="avatar avatar-0 avatar-small">
                <Hand size={17} strokeWidth={1.5} />
              </span>
              <strong>{state.playerNames[humanSeat]}</strong>
              <span className="human-seat-divider" />
              <span className="memory-seat-counters">
                <span className="memory-count-pill">
                   {t("Pary:")} {state.pairs[humanSeat]} / {MEMORY_PAIR_COUNT}
                </span>
                {solo && (
                  <span className="memory-count-pill">
                     {t("Próby:")} {soloAttempts}
                  </span>
                )}
              </span>
              <span className="human-status">{humanStatus}</span>
            </div>
          }
          actions={null}
        />

        <footer className="table-footer">
          <span>
            <Check size={13} />
            {link
              ? link.connected
                ? t("Gra przez Wi-Fi — partia nie zapisuje się lokalnie")
                : t("Łączenie przez Wi-Fi…")
              : saved
                ? t("Twoja partia zapisuje się automatycznie")
                : t("Zapis niedostępny w tej przeglądarce")}
          </span>
          <span>{t("Memory: para to ta sama ranga i kolor.")}</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label={t("Pary i przebieg partii")}>
        <section className="score-section">
          <div className="aside-heading">
            <h2>{t("Przy stoliku")}</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>{t("GRACZ")}</span>
            <span>{t("PARY")}</span>
          </div>
          <div className="score-list">
            {state.playerNames.map((name, player) => (
              <div
                className={`score-row ${!hotSeat && player === humanSeat ? "your-score" : ""}`}
                key={player}
              >
                <span className="score-position">
                  {String(player + 1).padStart(2, "0")}
                </span>
                <div className="score-name">
                  <strong>
                    {name}
                    {!hotSeat && player === humanSeat && <span>  {t("to Ty")}</span>}
                  </strong>
                  <span className="memory-round-points">
                     {t("Próby:")} {state.attempts[player] ?? 0}
                  </span>
                </div>
                <strong className="score-value">{state.pairs[player]}</strong>
              </div>
            ))}
          </div>
          <div className="score-goal">
            <FlagIcon />
            <span>
               {t("Wszystkie")} <strong>{MEMORY_PAIR_COUNT}  {t("par")}</strong>  {t("kończą grę.")} </span>
          </div>
        </section>

        <section className="activity-section activity-open">
          <div className="aside-heading">
            <h2>{t("Przebieg partii")}</h2>
          </div>
          <div className="activity-list" aria-live="polite">
            {recentEvents.map((event, index) => (
              <div
                className={`activity-item event-${event.kind === "pair" || event.kind === "game" ? "meld" : "info"} ${index === 0 ? "latest-event" : ""}`}
                key={event.id}
              >
                <span className="activity-bullet" />
                <p>{tr(event.text)}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="table-tip memory-tip">
          <span className="eyebrow">{t("JAK GRAĆ")}</span>
          <h3>{t("Znajdź parę i odkrywaj dalej.")}</h3>
          <p>
             {t("Para to ta sama ranga i ten sam kolor: czerwone kiery i karo albo czarne piki i trefle. Po trafionej parze odkrywasz kolejne karty. Po chybieniu karty się zakrywają, a tura przechodzi dalej.")} </p>
        </section>
      </aside>

      {gameOver && (
        <Modal
          title={resultTitle}
          subtitle={resultSubtitle}
          onClose={onNewGame}
        >
          <div className="pan-result memory-result">
            {state.playerNames.map((name, player) => {
              const rank = finalRanks?.[player] ?? player + 1;
              const podium = trophyRank(rank);
              return (
                <div
                  className={`pan-result-row ${
                    state.winner === player ||
                    (state.winner === null && state.tied.includes(player))
                      ? "is-winner"
                      : ""
                  }`}
                  key={player}
                >
                  <span className="trophy-row-lead">
                    <span
                      className={`trophy-slot ${podium !== null ? "has-trophy" : ""}`}
                    >
                      {podium !== null ? (
                        <TrophyIcon rank={rank} />
                      ) : (
                        <span className="trophy-rank">
                          {String(rank).padStart(2, "0")}
                        </span>
                      )}
                    </span>
                    <span className="trophy-row-name">{name}</span>
                  </span>
                  <span className="memory-result-points">
                    <strong>{pairsText(state.pairs[player])}</strong>
                    {solo && (
                      <small>{t("Próby:")} {state.attempts[player] ?? 0}</small>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="memory-modal-actions">
            <button
              type="button"
              className="button button-green modal-primary"
              onClick={onNewGame}
            >
               {t("Nowa gra")} <RotateCcw size={15} />
            </button>
            {onMenu && (
              <button
                type="button"
                className="button button-outline modal-primary"
                onClick={onMenu}
              >
                 {t("Menu")} <ArrowRight size={15} />
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

function FlagIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <path d="M5 21V4m0 0h11l-2 4 2 4H5" />
    </svg>
  );
}
