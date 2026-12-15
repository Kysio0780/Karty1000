import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { ArrowRight, Check, Hand, RotateCcw, UsersRound } from "lucide-react";
import { type AIDifficulty, type Difficulty } from "../game";
import Modal from "../components/Modal";
import { TableLayout } from "../components/TableLayout";
import { TrophyIcon } from "../components/TrophyIcon";
import { getAvatarForPlayer } from "../utils/avatars";
import {
  chooseConnectAIAction,
  CONNECT_CELLS,
  CONNECT_COLS,
  connectColorForSeat,
  connectColorLabel,
  connectColumnFull,
  connectCountTokens,
  connectReducer,
  type ConnectAction,
  type ConnectColor,
  type ConnectGameState,
} from "./connect";
import { loadConnectGame, saveConnectGame } from "./storage";

const speedDelay = { slow: 1300, normal: 800, fast: 380 };
const DROP_MS = 380;

export interface ConnectSnapshotPlayer {
  name: string;
  color: ConnectColor;
  tokens: number;
  isHuman: boolean;
}

export interface ConnectSnapshotEvent {
  text: string;
  kind: string;
}

export interface ConnectSnapshot {
  players: ConnectSnapshotPlayer[];
  events: ConnectSnapshotEvent[];
}

function colorTone(color: ConnectColor): "gold" | "danger" {
  return color === "yellow" ? "gold" : "danger";
}

export default function ConnectTable({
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
  onSnapshot?: (snapshot: ConnectSnapshot) => void;
  link?: {
    state: ConnectGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    send: (action: ConnectAction) => void;
  };
  initialState?: ConnectGameState;
  initialHumanSeats?: number[];
}) {
  const [localState, localDispatch] = useReducer(
    (previous: ConnectGameState, action: ConnectAction) =>
      connectReducer(previous, action),
    undefined,
    () => initialState ?? loadConnectGame(playerName, difficulty),
  );
  const state = link ? link.state : localState;
  const humanSeats = link ? link.humanSeats : (initialHumanSeats ?? [0]);
  const humanSeat = link ? link.localSeat : (humanSeats[0] ?? 0);
  const dispatch = useCallback(
    (action: ConnectAction) => {
      if (link) link.send(action);
      else localDispatch(action);
    },
    [link],
  );
  const [saved, setSaved] = useState(true);
  const [hoverCol, setHoverCol] = useState<number | null>(null);
  const [shakeCol, setShakeCol] = useState<number | null>(null);
  const [dropping, setDropping] = useState<number | null>(null);
  const prevLastMoveRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | undefined>(undefined);
  const online = !link || link.connected;
  const gameOver = state.phase === "gameOver";
  const myTurn =
    state.phase === "playing" &&
    state.turn === humanSeat &&
    online &&
    dropping === null;
  const turnColor = connectColorForSeat(state.turn);
  const humanColor = connectColorForSeat(humanSeat);
  const opponentSeat = humanSeat === 0 ? 1 : 0;
  const opponentColor = connectColorForSeat(opponentSeat);
  const [yellowTokens, redTokens] = connectCountTokens(state);
  const tokenCounts = [yellowTokens, redTokens];
  const recentEvents = [...state.log].slice(-8).reverse();

  useEffect(() => {
    if (link) return;
    setSaved(saveConnectGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase === "playing");
  }, [state.phase, onProgressChange]);

  useEffect(() => {
    onSnapshot?.({
      players: state.playerNames.map((name, seat) => ({
        name,
        color: connectColorForSeat(seat),
        tokens: tokenCounts[seat] ?? 0,
        isHuman: seat === humanSeat,
      })),
      events: state.log.slice(-6).reverse().map((event) => ({
        text: event.text,
        kind: event.kind,
      })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, humanSeat, onSnapshot]);

  // Animacja wrzutu: blokuje kolejny ruch do końca spadania żetonu.
  useEffect(() => {
    const lastMove = state.lastMove;
    if (lastMove === null || lastMove === prevLastMoveRef.current) return;
    prevLastMoveRef.current = lastMove;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDropping(null);
      return;
    }
    setDropping(lastMove);
    const timer = window.setTimeout(() => {
      setDropping((current) => (current === lastMove ? null : current));
    }, DROP_MS);
    return () => window.clearTimeout(timer);
  }, [state.lastMove]);

  useEffect(
    () => () => {
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    },
    [],
  );

  // Offline: AI wrzuca żeton w tempie po zakończeniu animacji poprzedniego.
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing" || state.turn === humanSeat) return;
    if (dropping !== null) return;
    const seat = state.turn;
    const level = (state.aiLevels?.[Math.max(0, seat - 1)] ??
      (state.aiDifficulty === "random" ? "hard" : state.aiDifficulty) ??
      "hard") as AIDifficulty;
    const action = chooseConnectAIAction(state, seat, level);
    if (!action) return;
    const timer = window.setTimeout(
      () => localDispatch(action),
      Math.max(520, speedDelay[speed]),
    );
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeat, dropping]);

  function triggerShake(column: number) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setShakeCol(column);
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => {
      setShakeCol((current) => (current === column ? null : current));
      shakeTimerRef.current = undefined;
    }, 160);
  }

  function handleColumnClick(column: number) {
    if (connectColumnFull(state.board, column)) {
      triggerShake(column);
      return;
    }
    if (!myTurn) return;
    if (!link && !online) return;
    dispatch({ type: "DROP", seat: humanSeat, column });
  }

  const statusLine = (
    <span className="connect-hud-status">
      <span
        className={`connect-chip-dot connect-chip-${turnColor}`}
        aria-hidden="true"
      />
      {gameOver
        ? state.draw
          ? "Remis"
          : `Wygrana: ${state.playerNames[state.winner ?? 0]}`
        : myTurn
          ? "Twój ruch"
          : `Ruch: ${state.playerNames[state.turn]}`}
    </span>
  );

  const humanStatus = gameOver
    ? "Koniec gry"
    : myTurn
      ? "Twój ruch"
      : `Ruch: ${state.playerNames[state.turn]}`;

  const resultTitle = gameOver
    ? state.winner !== null
      ? `Wygrana: ${state.playerNames[state.winner]}`
      : "Remis"
    : "";
  const resultSubtitle = gameOver
    ? state.winner !== null
      ? `Cztery żetony w linii — kolor ${connectColorLabel(
          connectColorForSeat(state.winner),
        )}.`
      : "Plansza pełna — nikt nie ułożył czterech żetonów w linii."
    : "";
  const rowOrder =
    state.winner !== null ? [state.winner, 1 - state.winner] : [0, 1];

  return (
    <div className="game-layout">
      <section className="play-column" aria-label="Stół do gry w Connect">
        <div className="section-heading">
          <h2>
            Twój stolik<span className="table-mode">Connect</span>
          </h2>
          <span className="round-number">Gra 01</span>
        </div>

        <TableLayout
          playerCount={2}
          humanSeat={humanSeat}
          opponents={[
            {
              seat: 1,
              name: state.playerNames[opponentSeat],
              cards: 0,
              type: link ? "remote" : "ai",
              difficulty: link
                ? undefined
                : ((state.aiLevels?.[0] ?? "hard") as AIDifficulty),
              active: !gameOver && state.turn === opponentSeat,
              status: null,
              avatar: getAvatarForPlayer(state.playerNames[opponentSeat]),
              extra: (
                <span className="connect-color-chip">
                  <span
                    className={`connect-chip-dot connect-chip-${opponentColor}`}
                    aria-hidden="true"
                  />
                  <span className="connect-chip-label">
                    {connectColorLabel(opponentColor)}
                  </span>
                </span>
              ),
              variant: "standard" as const,
              disconnected: link ? !link.connected : false,
              showCards: false,
              activeTone: colorTone(opponentColor),
            },
          ]}
          status={statusLine}
          bottomLeftLabel="PLANSZA 7 × 6"
          tableClassName="connect-table"
          center={
            <div
              className={`connect-board${gameOver ? " is-over" : ""}${
                shakeCol !== null ? " is-shaking" : ""
              }`}
              role="grid"
              aria-label="Plansza Connect — 7 kolumn na 6 wierszy"
              style={
                {
                  "--connect-turn-color":
                    turnColor === "yellow" ? "var(--gold)" : "var(--danger)",
                } as CSSProperties
              }
            >
              {Array.from({ length: CONNECT_CELLS }, (_, index) => {
                const row = Math.floor(index / CONNECT_COLS);
                const col = index % CONNECT_COLS;
                const value = state.board[index];
                const colFull = connectColumnFull(state.board, col);
                const isWinning = state.winningLine.includes(index);
                const highlight =
                  hoverCol === col && !colFull && !gameOver && online;
                const cellClass = [
                  "connect-cell",
                  value !== null ? "is-filled" : "is-empty",
                  colFull ? "is-full" : "",
                  highlight ? "is-col-active" : "",
                  isWinning ? "is-winning" : "",
                  shakeCol === col ? "is-shake" : "",
                ]
                  .filter(Boolean)
                  .join(" ");

                if (value !== null) {
                  return (
                    <div
                      key={index}
                      className={cellClass}
                      role="gridcell"
                      data-index={index}
                      data-row={row}
                      data-col={col}
                      aria-disabled={colFull ? "true" : undefined}
                      onClick={colFull ? () => triggerShake(col) : undefined}
                    >
                      <span
                        className={`connect-token connect-token-${
                          value === 0 ? "yellow" : "red"
                        }${dropping === index ? " is-dropping" : ""}`}
                        style={
                          {
                            "--row": row,
                            "--fall": `calc(${row + 1} * (var(--cell) + 4px) + 8px)`,
                          } as CSSProperties
                        }
                      />
                    </div>
                  );
                }

                return (
                  <button
                    key={index}
                    type="button"
                    className={cellClass}
                    role="gridcell"
                    data-index={index}
                    data-row={row}
                    data-col={col}
                    aria-label={
                      colFull
                        ? `Kolumna ${col + 1}: pełna`
                        : `Kolumna ${col + 1}: wrzuć żeton`
                    }
                    aria-disabled={colFull ? "true" : undefined}
                    onClick={() => handleColumnClick(col)}
                    onMouseEnter={() => {
                      if (!colFull) setHoverCol(col);
                    }}
                    onMouseLeave={() =>
                      setHoverCol((current) => (current === col ? null : current))
                    }
                    onFocus={() => {
                      if (!colFull) setHoverCol(col);
                    }}
                    onBlur={() =>
                      setHoverCol((current) => (current === col ? null : current))
                    }
                  >
                    <span className="connect-hole" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          }
          hand={null}
          humanSeatNode={
            <div
              className={`human-seat connect-human-seat tone-${colorTone(
                humanColor,
              )} ${myTurn ? "your-turn" : ""}`}
            >
              <span className="avatar avatar-0 avatar-small">
                <Hand size={17} strokeWidth={1.5} />
              </span>
              <strong>{state.playerNames[humanSeat]}</strong>
              <span className="human-seat-divider" />
              <span className="connect-color-chip">
                <span
                  className={`connect-chip-dot connect-chip-${humanColor}`}
                  aria-hidden="true"
                />
                <span className="connect-chip-label">
                  {connectColorLabel(humanColor)}
                </span>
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
                ? "Gra przez Wi-Fi — partia nie zapisuje się lokalnie"
                : "Łączenie przez Wi-Fi…"
              : saved
                ? "Twoja partia zapisuje się automatycznie"
                : "Zapis niedostępny w tej przeglądarce"}
          </span>
          <span>Connect: cztery żetony w linii wygrywają.</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label="Przebieg partii Connect">
        <section className="score-section">
          <div className="aside-heading">
            <h2>Przy stoliku</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>GRACZ</span>
            <span>ŻETONY</span>
          </div>
          <div className="score-list">
            {state.playerNames.map((name, seat) => {
              const color = connectColorForSeat(seat);
              return (
                <div
                  className={`score-row ${seat === humanSeat ? "your-score" : ""}`}
                  key={seat}
                >
                  <span className="score-position">
                    {String(seat + 1).padStart(2, "0")}
                  </span>
                  <div className="score-name">
                    <strong>
                      {name}
                      {seat === humanSeat && <span> to Ty</span>}
                    </strong>
                    <span className="connect-result-color">
                      <span
                        className={`connect-chip-dot connect-chip-${color}`}
                        aria-hidden="true"
                      />
                      {connectColorLabel(color)}
                    </span>
                  </div>
                  <strong className="score-value">
                    {tokenCounts[seat] ?? 0}
                  </strong>
                </div>
              );
            })}
          </div>
          <div className="score-goal">
            <span>
              Cztery żetony w linii kończą partię. Pełna plansza to remis.
            </span>
          </div>
        </section>

        <section className="activity-section activity-open">
          <div className="aside-heading">
            <h2>Przebieg partii</h2>
          </div>
          <div className="activity-list" aria-live="polite">
            {recentEvents.map((event, index) => (
              <div
                className={`activity-item event-${
                  event.kind === "win" || event.kind === "draw"
                    ? "meld"
                    : "info"
                } ${index === 0 ? "latest-event" : ""}`}
                key={event.id}
              >
                <span className="activity-bullet" />
                <p>{event.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="table-tip connect-tip">
          <span className="eyebrow">JAK GRAĆ</span>
          <h3>Wrzuć żeton i ułóż cztery w linii.</h3>
          <p>
            Kliknij wolne pole w kolumnie, żeby wrzucić żeton na jej dół.
            Pierwszy gracz jest losowany przy starcie partii. Wygrywa ten,
            kto pierwszy ułoży cztery żetony poziomo, pionowo albo po
            przekątnej.
          </p>
        </section>
      </aside>

      {gameOver && (
        <Modal
          title={resultTitle}
          subtitle={resultSubtitle}
          onClose={onNewGame}
        >
          <div className="pan-result connect-result">
            {rowOrder.map((seat, index) => {
              const color = connectColorForSeat(seat);
              const isWinner = state.winner === seat;
              return (
                <div
                  className={`pan-result-row connect-result-row ${
                    isWinner ? "is-winner" : ""
                  }`}
                  key={seat}
                >
                  <span className="trophy-row-lead">
                    <span
                      className={`trophy-slot ${isWinner ? "has-trophy" : ""}`}
                    >
                      {isWinner ? (
                        <TrophyIcon rank={1} />
                      ) : (
                        <span className="trophy-rank">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      )}
                    </span>
                    <span className="trophy-row-name">
                      {state.playerNames[seat]}
                    </span>
                  </span>
                  <span className="connect-result-color">
                    <span
                      className={`connect-chip-dot connect-chip-${color}`}
                      aria-hidden="true"
                    />
                    {connectColorLabel(color)}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="connect-modal-actions">
            <button
              type="button"
              className="button button-green modal-primary"
              onClick={onNewGame}
            >
              Nowa partia <RotateCcw size={15} />
            </button>
            {onMenu && (
              <button
                type="button"
                className="button button-outline modal-primary"
                onClick={onMenu}
              >
                Menu <ArrowRight size={15} />
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
