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
import { t, tr } from "../i18n";


const speedDelay = { slow: 1300, normal: 800, fast: 380 };
const DROP_MS = 380;
/** Sekwencja końca gry po wygrywającym wrzucie (zgodna z connect-win w CSS). */
const WIN_DROP_MS = 550;
const WIN_TOTAL_MS = 2500;
const WIN_REDUCED_MS = 600;
const WIN_FIRST_DELAY_MS = 850;
const WIN_STEP_MS = 180;
const WIN_LINE_DELAY_MS = 1550;
const WIN_LINE_STEP_MS = 500 / 3;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Kolejność prezentacji wygrywającej linii. Silnik nie zapisuje kolejności
 * starszych żetonów, więc ścieżka linii biegnie od końca dalszego od
 * ostatniego wrzutu (ciągle, od najstarszego żetonu), a ostatnio wrzucony
 * żeton podświetla się zawsze na końcu. `path` = kierunek rysowania linii,
 * `order` = kolejność zapalania żetonów (co 180 ms).
 */
export function connectWinSequence(
  line: number[],
  lastMove: number | null,
): { path: number[]; order: number[] } {
  if (line.length < 2) return { path: line.slice(), order: line.slice() };
  const at = lastMove === null ? -1 : line.indexOf(lastMove);
  const forward = at < 0 || at * 2 >= line.length - 1;
  const path = forward ? line.slice() : line.slice().reverse();
  const order = path.slice();
  if (lastMove !== null) {
    const position = order.indexOf(lastMove);
    if (position >= 0 && position !== order.length - 1) {
      order.splice(position, 1);
      order.push(lastMove);
    }
  }
  return { path, order };
}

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
  // SPEC 25: w Hot Seat oba miejsca są ludzkie (stały układ: miejsce 1 u dołu,
  // miejsce 2 u góry). Online: link.localSeat wyznacza miejsce lokalne.
  const humanSeats = link
    ? link.humanSeats
    : (initialHumanSeats ?? localState.humanSeats ?? [0]);
  const hotSeat = !link && humanSeats.length > 1;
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
  // Stan gameOver zastany przy montowaniu (zapis) = bez animacji, modal od razu.
  const [modalShown, setModalShown] = useState<boolean>(
    () => state.phase === "gameOver",
  );
  const [liveWin, setLiveWin] = useState(false);
  const lastOverStateRef = useRef<ConnectGameState | null>(
    state.phase === "gameOver" ? state : null,
  );
  const prevLastMoveRef = useRef<number | null>(state.lastMove);
  const shakeTimerRef = useRef<number | undefined>(undefined);
  const boardRef = useRef<HTMLDivElement>(null);
  const [boardBox, setBoardBox] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const online = !link || link.connected;
  const gameOver = state.phase === "gameOver";
  const activeSeatIsHuman =
    state.phase === "playing" &&
    (link ? state.turn === humanSeat : humanSeats.includes(state.turn));
  const myTurn = activeSeatIsHuman && online && dropping === null;
  const localTurn = state.phase === "playing" && state.turn === humanSeat && online;
  const turnColor = connectColorForSeat(state.turn);
  const humanColor = connectColorForSeat(humanSeat);
  const opponentSeat = humanSeat === 0 ? 1 : 0;
  // Sala Wi-Fi bez gościa: brakujące miejsce zajmuje AI, więc plakietka nie
  // może pokazywać „Wi-Fi" (link.humanSeats zawiera tylko realnych ludzi).
  const opponentIsAi = link
    ? !humanSeats.includes(opponentSeat)
    : !hotSeat;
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
        isHuman: link ? seat === humanSeat : humanSeats.includes(seat),
      })),
      events: state.log.slice(-6).reverse().map((event) => ({
        text: event.text,
        kind: event.kind,
      })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, humanSeat, onSnapshot]);

  // Animacja wrzutu: blokuje kolejny ruch do końca spadania żetonu.
  // Odtworzenie zapisu (lastMove obecny już przy montowaniu) nie animuje.
  const lastMove = state.lastMove;
  const statePhase = state.phase;
  const stateWinner = state.winner;
  const stateHasWinningLine = state.winningLine.length > 0;
  useEffect(() => {
    if (lastMove === null) {
      prevLastMoveRef.current = null;
      return;
    }
    if (lastMove === prevLastMoveRef.current) return;
    prevLastMoveRef.current = lastMove;
    if (prefersReducedMotion()) {
      setDropping(null);
      return;
    }
    // Decydujący żeton wygranej spada 0,55 s (potem odbicie i podświetlenia).
    const winDrop =
      statePhase === "gameOver" && stateWinner !== null && stateHasWinningLine;
    setDropping(lastMove);
    const timer = window.setTimeout(
      () => {
        setDropping((current) => (current === lastMove ? null : current));
      },
      winDrop ? WIN_DROP_MS : DROP_MS,
    );
    return () => window.clearTimeout(timer);
  }, [lastMove, statePhase, stateWinner, stateHasWinningLine]);

  // Koniec partii: wygrana czeka na pełną sekwencję (~2,5 s, reduced-motion
  // 0,6 s), remis na normalny wrzut (~0,38 s). Jedyny timer modala, czyszczony
  // przy zmianie stanu lub odmontowaniu (brak podwójnych modali).
  useEffect(() => {
    if (state.phase !== "gameOver") {
      setLiveWin(false);
      setModalShown(false);
      return;
    }
    if (lastOverStateRef.current === state) {
      setLiveWin(false);
      setModalShown(true);
      return;
    }
    lastOverStateRef.current = state;
    const isWin = state.winner !== null && state.winningLine.length > 0;
    const reduced = prefersReducedMotion();
    setLiveWin(isWin);
    setModalShown(false);
    const delay = isWin
      ? (reduced ? WIN_REDUCED_MS : WIN_TOTAL_MS)
      : (reduced ? 0 : DROP_MS);
    const timer = window.setTimeout(() => setModalShown(true), delay);
    return () => window.clearTimeout(timer);
  }, [state]);

  // Pomiar planszy do nakładki SVG (viewBox w pikselach siatki).
  useEffect(() => {
    const element = boardRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (width <= 0 || height <= 0) return;
      setBoardBox((previous) =>
        previous && previous.width === width && previous.height === height
          ? previous
          : { width, height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(
    () => () => {
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    },
    [],
  );

  // Offline: AI wrzuca żeton w tempie po zakończeniu animacji poprzedniego.
  // SPEC 25: w Hot Seat pętla AI jest wyłączona dla wszystkich miejsc ludzkich.
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing" || humanSeats.includes(state.turn)) return;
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
  }, [state, speed, link, humanSeats, dropping]);

  function triggerShake(column: number) {
    if (gameOver) return;
    if (prefersReducedMotion()) return;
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
    dispatch({ type: "DROP", seat: state.turn, column });
  }

  const statusLine = (
    <span className="connect-hud-status">
      <span
        className={`connect-chip-dot connect-chip-${turnColor}`}
        aria-hidden="true"
      />
      {gameOver
        ? state.draw
          ? t("Remis")
          : t("Wygrana: {name}", { name: state.playerNames[state.winner ?? 0] })
        : activeSeatIsHuman && online
          ? hotSeat
            ? t("Twój ruch: {name}", { name: state.playerNames[state.turn] })
            : t("Twój ruch")
          : t("Ruch: {name}", { name: state.playerNames[state.turn] })}
    </span>
  );

  const humanStatus = gameOver
    ? t("Koniec gry")
    : localTurn
      ? t("Twój ruch")
      : t("Ruch: {name}", { name: state.playerNames[state.turn] });

  const resultTitle = gameOver
    ? state.winner !== null
      ? t("Wygrana: {name}", { name: state.playerNames[state.winner] })
      : t("Remis")
    : "";
  const resultSubtitle = gameOver
    ? state.winner !== null
      ? t("Cztery żetony w linii — kolor {color}.", {
          color: tr(connectColorLabel(connectColorForSeat(state.winner))),
        })
      : t("Plansza pełna — nikt nie ułożył czterech żetonów w linii.")
    : "";
  const rowOrder =
    state.winner !== null ? [state.winner, 1 - state.winner] : [0, 1];

  const winSequence =
    gameOver && state.winner !== null && state.winningLine.length >= 2
      ? connectWinSequence(state.winningLine, state.lastMove)
      : null;
  const winLitOrder = winSequence ? winSequence.order : [];
  const boardCell =
    boardBox !== null ? (boardBox.width - 40) / CONNECT_COLS : 0;
  const winPoints = winSequence
    ? winSequence.path.map((index) => {
        const row = Math.floor(index / CONNECT_COLS);
        const col = index % CONNECT_COLS;
        return {
          x: 8 + col * (boardCell + 4) + boardCell / 2,
          y: 8 + row * (boardCell + 4) + boardCell / 2,
        };
      })
    : [];
  const winPathD = winPoints
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${point.x.toFixed(2)} ${point.y.toFixed(2)}`,
    )
    .join(" ");
  const showWinOverlay =
    gameOver && winSequence !== null && boardBox !== null && winPoints.length >= 2;

  return (
    <div className="game-layout">
      <section className="play-column" aria-label={t("Stół do gry w Connect")}>
        <div className="section-heading">
          <h2>
             {t("Twój stolik")}<span className="table-mode">{t("Connect")}</span>
          </h2>
          <span className="round-number">{t("Gra 01")}</span>
        </div>

        <TableLayout
          playerCount={2}
          humanSeat={humanSeat}
          opponents={[
            {
              seat: 1,
              name: state.playerNames[opponentSeat],
              cards: 0,
              type: opponentIsAi ? "ai" : link ? "remote" : "human",
              difficulty: opponentIsAi
                ? ((state.aiLevels?.[0] ?? "hard") as AIDifficulty)
                : undefined,
              active: !gameOver && state.turn === opponentSeat,
              status:
                hotSeat && !gameOver && state.turn === opponentSeat
                  ? "playing"
                  : null,
              avatar: getAvatarForPlayer(state.playerNames[opponentSeat]),
              extra: (
                <span className="connect-color-chip">
                  <span
                    className={`connect-chip-dot connect-chip-${opponentColor}`}
                    aria-hidden="true"
                  />
                  <span className="connect-chip-label">
                    {tr(connectColorLabel(opponentColor))}
                  </span>
                </span>
              ),
              variant: "standard" as const,
              disconnected: link && !opponentIsAi ? !link.connected : false,
              showCards: false,
              activeTone: colorTone(opponentColor),
            },
          ]}
          status={statusLine}
          bottomLeftLabel={t("PLANSZA 7 × 6")}
          tableClassName="connect-table"
          center={
            <div
              ref={boardRef}
              className={`connect-board${gameOver ? " is-over" : ""}${
                liveWin ? " is-win-live" : ""
              }${shakeCol !== null ? " is-shaking" : ""}`}
              role="grid"
              aria-label={t("Plansza Connect — 7 kolumn na 6 wierszy")}
              style={
                {
                  "--connect-turn-color":
                    turnColor === "yellow" ? "var(--gold)" : "var(--danger)",
                } as CSSProperties
              }
            >
              <div className="connect-board-tabs" aria-hidden="true">
                {Array.from({ length: CONNECT_COLS }, (_, col) => (
                  <span key={col} />
                ))}
              </div>
              {Array.from({ length: CONNECT_CELLS }, (_, index) => {
                const row = Math.floor(index / CONNECT_COLS);
                const col = index % CONNECT_COLS;
                const value = state.board[index];
                const colFull = connectColumnFull(state.board, col);
                const isWinning = state.winningLine.includes(index);
                const highlight =
                  hoverCol === col && !colFull && !gameOver && online;
                const isDropping = dropping === index;
                // Kolejne zapalane żetony czwórki tylko w sekwencji na żywo;
                // odtworzony zapis pokazuje gotowy stan statycznie.
                const winStep =
                  liveWin && isWinning ? winLitOrder.indexOf(index) : -1;
                const cellClass = [
                  "connect-cell",
                  value !== null ? "is-filled" : "is-empty",
                  colFull ? "is-full" : "",
                  highlight ? "is-col-active" : "",
                  isWinning ? "is-winning" : "",
                  shakeCol === col ? "is-shake" : "",
                  isDropping ? "is-dropping" : "",
                  isDropping && liveWin && isWinning ? "is-final-drop" : "",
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
                      data-win-step={winStep >= 0 ? winStep : undefined}
                      aria-disabled={colFull ? "true" : undefined}
                      onClick={colFull ? () => triggerShake(col) : undefined}
                      style={
                        {
                          "--row": row,
                          "--fall": `calc(${row + 1} * (var(--cell) + 4px) + 8px)`,
                          ...(winStep >= 0
                            ? {
                                "--win-delay": `${
                                  (WIN_FIRST_DELAY_MS + winStep * WIN_STEP_MS) /
                                  1000
                                }s`,
                              }
                            : {}),
                        } as CSSProperties
                      }
                    >
                      <span
                        className={`connect-token connect-token-${
                          value === 0 ? "yellow" : "red"
                        }`}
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
                        ? t("Kolumna {col}: pełna", { col: col + 1 })
                        : t("Kolumna {col}: wrzuć żeton", { col: col + 1 })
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
                  />
                );
              })}
              {showWinOverlay && (
                <svg
                  className="connect-win-overlay"
                  viewBox={`0 0 ${boardBox.width} ${boardBox.height}`}
                  aria-hidden="true"
                  focusable="false"
                >
                  <path
                    className="connect-win-line connect-win-line-halo"
                    d={winPathD}
                    pathLength={3}
                    strokeWidth={Math.max(5, boardCell * 0.16)}
                  />
                  <path
                    className="connect-win-line connect-win-line-core"
                    d={winPathD}
                    pathLength={3}
                    strokeWidth={Math.max(2.2, boardCell * 0.075)}
                  />
                  {winPoints.map((point, pointIndex) => (
                    <circle
                      key={pointIndex}
                      className="connect-win-node"
                      cx={point.x}
                      cy={point.y}
                      r={Math.max(2.2, boardCell * 0.062)}
                      strokeWidth={Math.max(1, boardCell * 0.03)}
                      style={
                        {
                          "--node-delay": `${
                            (WIN_LINE_DELAY_MS +
                              pointIndex * WIN_LINE_STEP_MS) /
                            1000
                          }s`,
                        } as CSSProperties
                      }
                    />
                  ))}
                </svg>
              )}
            </div>
          }
          hand={null}
          humanSeatNode={
            <div
              className={`human-seat connect-human-seat tone-${colorTone(
                humanColor,
              )} ${localTurn ? "your-turn" : ""}`}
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
                  {tr(connectColorLabel(humanColor))}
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
                ? t("Gra przez Wi-Fi — partia nie zapisuje się lokalnie")
                : t("Łączenie przez Wi-Fi…")
              : saved
                ? t("Twoja partia zapisuje się automatycznie")
                : t("Zapis niedostępny w tej przeglądarce")}
          </span>
          <span>{t("Connect: cztery żetony w linii wygrywają.")}</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label={t("Przebieg partii Connect")}>
        <section className="score-section">
          <div className="aside-heading">
            <h2>{t("Przy stoliku")}</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>{t("GRACZ")}</span>
            <span>{t("ŻETONY")}</span>
          </div>
          <div className="score-list">
            {state.playerNames.map((name, seat) => {
              const color = connectColorForSeat(seat);
              return (
                <div
                  className={`score-row ${!hotSeat && seat === humanSeat ? "your-score" : ""}`}
                  key={seat}
                >
                  <span className="score-position">
                    {String(seat + 1).padStart(2, "0")}
                  </span>
                  <div className="score-name">
                    <strong>
                      {name}
                      {!hotSeat && seat === humanSeat && <span>  {t("to Ty")}</span>}
                    </strong>
                    <span className="connect-result-color">
                      <span
                        className={`connect-chip-dot connect-chip-${color}`}
                        aria-hidden="true"
                      />
                      {tr(connectColorLabel(color))}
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
               {t("Cztery żetony w linii kończą partię. Pełna plansza to remis.")} </span>
          </div>
        </section>

        <section className="activity-section activity-open">
          <div className="aside-heading">
            <h2>{t("Przebieg partii")}</h2>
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
                <p>{tr(event.text)}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="table-tip connect-tip">
          <span className="eyebrow">{t("JAK GRAĆ")}</span>
          <h3>{t("Wrzuć żeton i ułóż cztery w linii.")}</h3>
          <p>
             {t("Kliknij wolne pole w kolumnie, żeby wrzucić żeton na jej dół. Pierwszy gracz jest losowany przy starcie partii. Wygrywa ten, kto pierwszy ułoży cztery żetony poziomo, pionowo albo po przekątnej.")} </p>
        </section>
      </aside>

      {gameOver && modalShown && (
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
                    {tr(connectColorLabel(color))}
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
               {t("Nowa partia")} <RotateCcw size={15} />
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
