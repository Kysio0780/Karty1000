import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { Flag, Hand, RotateCcw, Settings2, UsersRound, Check } from "lucide-react";
import { type Difficulty } from "../game";
import Modal from "../components/Modal";
import { TableLayout } from "../components/TableLayout";
import { getAvatarForPlayer } from "../utils/avatars";
import { chooseChinczykAIAction } from "./ai";
import {
  chinczykAILevel,
  chinczykColorLabel,
  chinczykExplainIllegal,
  chinczykGateIndex,
  chinczykIsHomePos,
  chinczykLegalMoves,
  chinczykMovesForDice,
  chinczykPawnPoint,
  chinczykPosLabel,
  chinczykReducer,
  chinczykSeatToMove,
  chinczykTrackIndex,
  chinczykWinReasonText,
  CHINCZYK_AI_DELAY,
  CHINCZYK_AUTO_MOVE_MS,
  CHINCZYK_AUTO_PASS_MS,
  CHINCZYK_AUTO_PASS_REDUCED_MS,
  CHINCZYK_BASE_INNER,
  CHINCZYK_BASE_SIZE,
  CHINCZYK_BASE_SLOTS,
  CHINCZYK_BASES,
  CHINCZYK_HOME_POINTS,
  CHINCZYK_MODAL_DELAY_MS,
  CHINCZYK_REDUCED_MODAL_DELAY_MS,
  CHINCZYK_START_INDEX,
  CHINCZYK_TRACK,
  CHINCZYK_TRACK_LAST,
  CHINCZYK_TRACK_LENGTH,
  type ChinczykAction,
  type ChinczykColor,
  type ChinczykGameState,
} from "./chinczyk";
import { loadChinczykGame, saveChinczykGame } from "./storage";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export interface ChinczykSnapshotPlayer {
  name: string;
  color: ChinczykColor;
  /** Liczba pionków w domu (0–4). */
  home: number;
  active: boolean;
  place: number | null;
  isHuman: boolean;
}

export interface ChinczykSnapshotEvent {
  text: string;
  kind: string;
}

export interface ChinczykSnapshot {
  players: ChinczykSnapshotPlayer[];
  events: ChinczykSnapshotEvent[];
}

function ColorChip({ color }: { color: ChinczykColor }) {
  return (
    <span className={`warcaby-color-chip chinczyk-color-chip is-${color}`}>
      <span
        className={`warcaby-mini-piece chinczyk-mini-dot is-${color}`}
        aria-hidden="true"
      />
      {chinczykColorLabel(color)}
    </span>
  );
}

const DICE_PIPS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [[30, 30], [70, 70]],
  3: [[30, 30], [50, 50], [70, 70]],
  4: [[30, 30], [70, 30], [30, 70], [70, 70]],
  5: [[30, 30], [70, 30], [50, 50], [30, 70], [70, 70]],
  6: [[30, 27], [70, 27], [30, 50], [70, 50], [30, 73], [70, 73]],
};

/** Kolory graczy w stałej kolejności renderowania (bazy, dom, defs). */
const ALL_COLORS: ChinczykColor[] = ["red", "blue", "yellow", "green"];

/**
 * Mały rożek (trójkąt) w rogu pola startowego/bramki, w kolorze
 * właściciela — dekoracyjny znak kierunku ruchu (≤22% pola, bez
 * gwiazdek bezpieczeństwa wg SPEC 32). Zwraca punkty trójkąta
 * w lokalnym układzie pola 96×96 albo null dla zwykłych pól toru.
 */
function startCornerMark(index: number): string | null {
  const cur = CHINCZYK_TRACK[index];
  const next = CHINCZYK_TRACK[(index + 1) % CHINCZYK_TRACK_LENGTH];
  const dx = Math.sign(next.col - cur.col);
  const dy = Math.sign(next.row - cur.row);
  const size = 20;
  const cx = dx > 0 ? 96 : dx < 0 ? 0 : dy > 0 ? 0 : 96;
  const cy = dy > 0 ? 96 : dy < 0 ? 0 : dx > 0 ? 0 : 96;
  const sx = cx > 0 ? -1 : 1;
  const sy = cy > 0 ? -1 : 1;
  return `${cx},${cy} ${cx + sx * size},${cy} ${cx},${cy + sy * size}`;
}

export default function ChinczykTable({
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
  onSnapshot?: (snapshot: ChinczykSnapshot) => void;
  link?: {
    state: ChinczykGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    role: "host" | "guest";
    send: (action: ChinczykAction) => void;
  };
  initialState?: ChinczykGameState;
  initialHumanSeats?: number[];
}) {
  const [localState, localDispatch] = useReducer(
    (previous: ChinczykGameState, action: ChinczykAction) =>
      chinczykReducer(previous, action),
    undefined,
    () => initialState ?? loadChinczykGame(playerName, difficulty),
  );
  const state = link ? link.state : localState;
  const humanSeats = link
    ? link.humanSeats
    : (initialHumanSeats ?? localState.humanSeats ?? [0]);
  const hotSeat = !link && humanSeats.length > 1;
  const humanSeat = link ? link.localSeat : (humanSeats[0] ?? 0);
  const dispatchAction = useCallback(
    (action: ChinczykAction) => {
      if (link) link.send(action);
      else localDispatch(action);
    },
    [link],
  );

  const [saved, setSaved] = useState(true);
  const [rollLocked, setRollLocked] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [nudge, setNudge] = useState(false);
  const [modalShown, setModalShown] = useState<boolean>(
    () => state.phase === "gameOver",
  );
  const [resignArmed, setResignArmed] = useState(false);
  const nudgeTimerRef = useRef<number | undefined>(undefined);
  const noticeTimerRef = useRef<number | undefined>(undefined);
  const prevPhaseRef = useRef(state.phase);
  const replayRef = useRef<HTMLButtonElement>(null);

  const online = !link || link.connected;
  const gameOver = state.phase === "gameOver";
  const draw = gameOver && state.winner === null;
  const playerCount = state.playerCount;
  const seatToMove = chinczykSeatToMove(state);
  const isLocalTurn =
    state.phase === "playing" &&
    (link ? seatToMove === humanSeat : humanSeats.includes(seatToMove));
  const isAiSeat = !humanSeats.includes(seatToMove);
  const interactive =
    state.phase === "playing" &&
    state.dice !== null &&
    (link ? seatToMove === humanSeat : humanSeats.includes(seatToMove));
  const legalMoves = useMemo(
    () => (interactive ? chinczykLegalMoves(state, seatToMove) : []),
    [interactive, state, seatToMove],
  );
  const canRoll =
    state.phase === "playing" &&
    state.dice === null &&
    online &&
    (link
      ? link.role === "host" && seatToMove === humanSeat
      : humanSeats.includes(seatToMove));

  // Ostatnia wyrzucona wartość z logu — kostka nie ma pola „ostatni rzut”
  // w stanie, więc czytamy zdarzenie `roll` (format stabilny: „… rzuca N.”).
  const lastRollValue = useMemo(() => {
    for (let index = state.log.length - 1; index >= 0; index -= 1) {
      const event = state.log[index];
      if (event.kind !== "roll") continue;
      const match = event.text.match(/rzuca (\d)\.$/);
      if (match) return Number(match[1]);
    }
    return null;
  }, [state.log]);

  // Licznik rzutów (SPEC 32b C): rośnie przy każdym zdarzeniu `roll`, więc
  // animacja kostki odpala się także przy6→6 i nie odpala po ruchu pionka.
  const rollSeq = useMemo(
    () => state.log.filter((event) => event.kind === "roll").length,
    [state.log],
  );

  useEffect(() => {
    if (link) return;
    setSaved(saveChinczykGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase !== "gameOver");
  }, [state.phase, onProgressChange]);

  useEffect(() => {
    onSnapshot?.({
      players: state.seats.map((entry) => ({
        name: entry.name,
        color: entry.color,
        home: entry.pawns.filter((pawn) => chinczykIsHomePos(pawn.pos)).length,
        active: entry.active,
        place: entry.place,
        isHuman: link
          ? entry.seat === humanSeat
          : humanSeats.includes(entry.seat),
      })),
      events: state.log.slice(-6).reverse().map((event) => ({
        text: event.text,
        kind: event.kind,
      })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, humanSeat, onSnapshot]);

  // Nowy stan czyści komunikaty i blokadę rzutu.
  useEffect(() => {
    setRollLocked(false);
    setNotice(null);
    setResignArmed(false);
  }, [state.eventId, state.turn, state.phase, state.gameNumber]);

  // Modal wyniku: ~800 ms po końcu partii (reduced-motion ~300 ms).
  useEffect(() => {
    if (state.phase !== "gameOver") {
      prevPhaseRef.current = state.phase;
      setModalShown(false);
      return;
    }
    if (prevPhaseRef.current === "gameOver") return;
    prevPhaseRef.current = "gameOver";
    setModalShown(false);
    const delay = prefersReducedMotion()
      ? CHINCZYK_REDUCED_MODAL_DELAY_MS
      : CHINCZYK_MODAL_DELAY_MS;
    const timer = window.setTimeout(() => setModalShown(true), delay);
    return () => window.clearTimeout(timer);
  }, [state.phase]);

  useEffect(() => {
    if (!modalShown || state.phase !== "gameOver") return;
    const raf = window.requestAnimationFrame(() => replayRef.current?.focus());
    return () => window.cancelAnimationFrame(raf);
  }, [modalShown, state.phase, state.gameNumber]);

  // Offline: ruchy automatyczne — AI, auto-ruch przy jednym wyborze i pas
  // przy braku ruchów (SPEC:900/450 ms, reduced-motion szybciej).
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing") return;
    const seat = state.turn;
    const localHuman = humanSeats.includes(seat);
    const reduced = prefersReducedMotion();
    if (state.dice === null) {
      if (localHuman) return;
      const delay = CHINCZYK_AI_DELAY[speed] ?? CHINCZYK_AI_DELAY.normal;
      const timer = window.setTimeout(() => {
        localDispatch({
          type: "ROLL",
          seat,
          value: 1 + Math.floor(Math.random() * 6),
        });
      }, delay);
      return () => window.clearTimeout(timer);
    }
    const legal = chinczykMovesForDice(state, seat, state.dice);
    if (legal.length === 0) {
      const timer = window.setTimeout(
        () => localDispatch({ type: "PASS", seat }),
        reduced ? CHINCZYK_AUTO_PASS_REDUCED_MS : CHINCZYK_AUTO_PASS_MS,
      );
      return () => window.clearTimeout(timer);
    }
    if (localHuman) {
      if (legal.length === 1) {
        const timer = window.setTimeout(
          () => localDispatch({ type: "MOVE", seat, pawnId: legal[0].pawnId }),
          reduced ? 0 : CHINCZYK_AUTO_MOVE_MS,
        );
        return () => window.clearTimeout(timer);
      }
      return;
    }
    const delay = CHINCZYK_AI_DELAY[speed] ?? CHINCZYK_AI_DELAY.normal;
    const timer = window.setTimeout(() => {
      const action = chooseChinczykAIAction(
        state,
        chinczykAILevel(state, seat),
        Math.random,
      );
      if (action) localDispatch(action);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeats]);

  useEffect(
    () => () => {
      if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    },
    [],
  );

  const triggerNudge = useCallback(() => {
    if (prefersReducedMotion()) return;
    setNudge(true);
    if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
    nudgeTimerRef.current = window.setTimeout(() => {
      setNudge(false);
      nudgeTimerRef.current = undefined;
    }, 420);
  }, []);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = undefined;
    }, 2600);
  }, []);

  function handleRoll() {
    if (!canRoll || rollLocked) return;
    setRollLocked(true);
    dispatchAction({
      type: "ROLL",
      seat: seatToMove,
      value: 1 + Math.floor(Math.random() * 6),
    });
  }

  function handlePawnActivate(seat: number, pawnId: number) {
    if (!interactive || seat !== seatToMove) return;
    const move = legalMoves.find((entry) => entry.pawnId === pawnId);
    if (!move) {
      showNotice(chinczykExplainIllegal(state, seatToMove, pawnId));
      triggerNudge();
      return;
    }
    dispatchAction({ type: "MOVE", seat: seatToMove, pawnId });
  }

  function handlePawnKeyDown(
    event: ReactKeyboardEvent<SVGGElement>,
    seat: number,
    pawnId: number,
  ) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handlePawnActivate(seat, pawnId);
      return;
    }
    // FIX 2: strzałki przenoszą fokus po pionkach z legalnym ruchem
    // (kolejność na planszy). Ruch nadal wykonuje tylko Enter/Spacja/klik.
    const delta =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (delta === 0) return;
    const svg = event.currentTarget.ownerSVGElement;
    const targets = svg
      ? Array.from(svg.querySelectorAll<SVGGElement>(".chinczyk-pawn.is-legal"))
      : [];
    if (targets.length === 0) return;
    event.preventDefault();
    const current = targets.indexOf(event.currentTarget);
    const nextIndex =
      current < 0
        ? delta > 0
          ? 0
          : targets.length - 1
        : (current + delta + targets.length) % targets.length;
    targets[nextIndex]?.focus();
  }

  const recentEvents = [...state.log].slice(-8).reverse();

  let statusText: string;
  if (notice) {
    statusText = notice;
  } else if (gameOver) {
    statusText = draw
      ? "Koniec partii — remis"
      : `Koniec partii — wygrywa ${state.seats[state.winner ?? 0].name}`;
  } else if (link && !online) {
    statusText = "Łączenie przez Wi-Fi…";
  } else if (state.phase === "playing" && state.dice === null) {
    const who = state.seats[seatToMove];
    if (state.awaitingExtraRoll) {
      statusText = `${who.name}: rzucasz jeszcze raz za 6`;
    } else if (isLocalTurn) {
      statusText = hotSeat
        ? `Tura: ${who.name} — rzuć kostką`
        : "Twój ruch — rzuć kostką";
    } else {
      statusText = `Tura: ${who.name}${isAiSeat ? " (AI myśli…)" : ""}`;
    }
  } else {
    const who = state.seats[seatToMove];
    if (legalMoves.length === 0 && interactive) {
      statusText = "Brak ruchu — tura przechodzi dalej";
    } else if (isLocalTurn) {
      statusText =
        state.dice === 6
          ? "Wyrzucono 6 — wybierz pionek i rzucasz jeszcze raz"
          : `Wyrzucono ${state.dice} — wybierz pionek`;
    } else {
      statusText = `Ruch: ${who.name}${isAiSeat ? " (AI myśli…)" : ""}`;
    }
  }

  const humanStatus = gameOver
    ? "Koniec gry"
    : isLocalTurn
      ? state.dice === null
        ? hotSeat
          ? `Ruch: ${state.seats[seatToMove].name}`
          : "Twój ruch"
        : "Twój ruch — wybierz pionek"
      : hotSeat
        ? `Ruch: ${state.seats[seatToMove].name}`
        : "Ruch przeciwnika";

  const resignerSeat = link ? humanSeat : hotSeat ? seatToMove : 0;
  const showResignButton = state.phase === "playing" && online && isLocalTurn;

  const winnerSeat = state.winner;
  const rowOrder = state.seats
    .slice()
    .sort((a, b) => {
      if (state.endMode === "full" && a.place !== null && b.place !== null) {
        return a.place - b.place;
      }
      if (state.endMode === "full" && a.place !== null) return -1;
      if (state.endMode === "full" && b.place !== null) return 1;
      if (a.seat === winnerSeat) return -1;
      if (b.seat === winnerSeat) return 1;
      return a.seat - b.seat;
    });

  let resultTitle = "Remis";
  let resultSubtitle = "";
  if (gameOver) {
    if (winnerSeat !== null) {
      const winner = state.seats[winnerSeat];
      const reason = chinczykWinReasonText(state.winReason);
      if (hotSeat || link) resultTitle = `Wygrywa ${winner.name}`;
      else resultTitle = winnerSeat === humanSeat ? "Wygrana" : "Przegrana";
      if (
        state.winReason === "resigned" ||
        state.winReason === "abandoned"
      ) {
        resultSubtitle = `${winner.name} (${chinczykColorLabel(
          winner.color,
        )}) zostaje jedynym graczem — ${reason}.`;
      } else {
        resultSubtitle = `${winner.name} (${chinczykColorLabel(
          winner.color,
        )}) — ${reason}.`;
      }
    } else {
      resultSubtitle = `${chinczykWinReasonText(state.winReason)}.`;
    }
  }

  // ── Renderowanie planszy ─────────────────────────────────────────────
  /** Kolory obecne w partii (bazy nieobecnych bez gniazd, przygaszone). */
  const presentColors = new Set(
    state.seats.filter((entry) => entry.active).map((entry) => entry.color),
  );
  /** Numery pionków legalnych wg kafelka toru — klik w kafelek = ruch. */
  const moverColor = state.seats[seatToMove]?.color;
  const legalCellIndexes = new Set<number>();
  if (interactive && moverColor) {
    for (const move of legalMoves) {
      if (move.to > CHINCZYK_TRACK_LAST) continue;
      legalCellIndexes.add(chinczykTrackIndex(moverColor, move.to));
    }
  }

  const legalKeys = new Set(
    legalMoves.map((move) => `${seatToMove}-${move.pawnId}`),
  );
  const lastMoveKey =
    state.lastMove !== null
      ? `${state.lastMove.seat}-${state.lastMove.pawn}`
      : null;

  // Każdy pionek rysowany w swoim punkcie (SPEC 32: brak grupowania).
  const pawnNodes: ReactNode[] = [];
  for (const entry of state.seats) {
    if (!entry.active) continue;
    for (const pawn of entry.pawns) {
      const point = chinczykPawnPoint(entry.color, pawn.pos, pawn.index);
      if (!point) continue;
      const keyId = `${entry.seat}-${pawn.index}`;
      const isLegal = legalKeys.has(keyId);
      const isInteractive = interactive && entry.seat === seatToMove;
      const isLast = lastMoveKey === keyId;
      const label = `Pionek ${pawn.index + 1}, ${chinczykPosLabel(pawn.pos)}${
        isLegal ? ", możliwy ruch" : ""
      }`;
      pawnNodes.push(
        <g
          key={keyId}
          className={`chinczyk-pawn is-${entry.color}${isLegal ? " is-legal" : ""}${
            isLast ? " is-last" : ""
          }`}
          style={{ transform: `translate(${point.x}px, ${point.y}px)` }}
          role={isInteractive ? "button" : undefined}
          tabIndex={isInteractive ? (isLegal ? 0 : -1) : undefined}
          aria-label={isInteractive ? label : undefined}
          onClick={
            isInteractive
              ? () => handlePawnActivate(entry.seat, pawn.index)
              : undefined
          }
          onKeyDown={
            isInteractive
              ? (event) => handlePawnKeyDown(event, entry.seat, pawn.index)
              : undefined
          }
        >
          {/* Pole dotyku większe niż dysk (SPEC 32 pkt 4). */}
          <circle className="chinczyk-pawn-hit" r={44} />
          <circle className="chinczyk-pawn-disc" r={36} fill={`url(#chinczyk-grad-${entry.color})`} />
          <circle className="chinczyk-pawn-ring" r={25} />
        </g>,
      );
    }
  }

  const statusLine = (
    <span className="warcaby-hud-status chinczyk-hud" aria-hidden="true">
      <span className="chinczyk-hud-item">
        Tura: <strong>{state.seats[seatToMove]?.name ?? "—"}</strong>
      </span>
      <span className="chinczyk-hud-sep">·</span>
      <span className="chinczyk-hud-item">
        Kostka: <strong>{state.dice ?? "—"}</strong>
      </span>
    </span>
  );

  // Kostka (SPEC 32a pkt19–20): bieżący rzut pełnym kryciem; po rzucie
  // w cudzej turze ostatnia wartość przygaszona do55%; „?” mały tylko
  // gdy kostka nigdy nie rzucała.
  const diceValue =
    state.dice ?? (lastRollValue !== null && isLocalTurn ? lastRollValue : null);
  const diceDim = state.dice === null && lastRollValue !== null && !isLocalTurn;
  const dicePips = diceValue !== null ? DICE_PIPS[diceValue] ?? [] : [];

  const opponents = state.seats
    .filter((entry) => entry.seat !== humanSeat)
    .map((entry) => {
      const ai = !humanSeats.includes(entry.seat);
      const active = state.phase === "playing" && seatToMove === entry.seat;
      return {
        seat: entry.seat as 1 | 2 | 3,
        name: entry.name,
        cards: 0,
        type: (ai ? "ai" : link ? "remote" : "human") as
          | "ai"
          | "human"
          | "remote",
        difficulty: ai ? chinczykAILevel(state, entry.seat) : undefined,
        active,
        status: active && ai ? ("thinking" as const) : null,
        avatar: getAvatarForPlayer(entry.name),
        extra: <ColorChip color={entry.color} />,
        variant: "standard" as const,
        disconnected: link && !ai ? !link.connected : false,
        showCards: false,
      };
    });

  return (
    <div className="game-layout warcaby-layout chinczyk-layout">
      <section className="play-column" aria-label="Stół do gry w Chińczyka">
        <div className="section-heading warcaby-heading">
          <h2 className="sr-only">Twój stolik — Chińczyk</h2>
          <span className="round-number">
            Partia {String(state.gameNumber).padStart(2, "0")}
          </span>
        </div>

        <TableLayout
          playerCount={playerCount}
          humanSeat={humanSeat}
          opponents={opponents}
          status={statusLine}
          bottomLeftLabel="TOR 52 POLA"
          tableClassName="warcaby-table chinczyk-table"
          center={
            <div className="warcaby-center chinczyk-center">
              <div className="warcaby-board-frame chinczyk-board-frame">
                <div
                  className={`chinczyk-board${gameOver ? " is-over" : ""}${
                    nudge ? " is-nudge" : ""
                  }`}
                  role="group"
                  aria-label={`Plansza Chińczyka: ${playerCount} graczy, 52 pola toru, 4 miejsca domu`}
                >
                  <svg
                    className="chinczyk-svg"
                    viewBox="0 0 1500 1500"
                    focusable="false"
                  >
                    {/* Gradienty dysków pionków (kolory z tokenów motywu) */}
                    <defs>
                      {ALL_COLORS.map((color) => (
                        <radialGradient
                          key={color}
                          id={`chinczyk-grad-${color}`}
                          cx="35%"
                          cy="30%"
                          r="75%"
                        >
                          <stop
                            offset="0%"
                            style={{
                              stopColor: `color-mix(in srgb, var(--on-green) 34%, var(--chinczyk-${color}))`,
                            }}
                          />
                          <stop
                            offset="52%"
                            style={{ stopColor: `var(--chinczyk-${color})` }}
                          />
                          <stop
                            offset="100%"
                            style={{
                              stopColor: `color-mix(in srgb, var(--chinczyk-${color}) 82%, var(--table-chip-bg))`,
                            }}
                          />
                        </radialGradient>
                      ))}
                      {/* SPEC 33 pkt 2: patterny PNG kafelków toru (userSpace
                          OnUse 96×96 = rect pola; tile PNG przycięte do bbox
                          kamienia 376×376, full-bleed). is-dark = neutralny
                          kafelek + czarny overlay opacity .22. */}
                      {(["neutral", "red", "yellow", "green", "blue"] as const).map(
                        (tone) => (
                          <pattern
                            key={`pat-${tone}`}
                            id={`chinczyk-pat-${tone}`}
                            patternUnits="userSpaceOnUse"
                            width={96}
                            height={96}
                          >
                            <image
                              href={`${import.meta.env.BASE_URL}chinczyk/tile-${tone}.png`}
                              x={0}
                              y={0}
                              width={96}
                              height={96}
                              preserveAspectRatio="none"
                            />
                          </pattern>
                        ),
                      )}
                      <pattern
                        id="chinczyk-pat-dark"
                        patternUnits="userSpaceOnUse"
                        width={96}
                        height={96}
                      >
                        <image
                          href={`${import.meta.env.BASE_URL}chinczyk/tile-neutral.png`}
                          x={0}
                          y={0}
                          width={96}
                          height={96}
                          preserveAspectRatio="none"
                        />
                        <rect
                          x={0}
                          y={0}
                          width={96}
                          height={96}
                          fill="#000000"
                          opacity={0.22}
                        />
                      </pattern>
                    </defs>

                    {/* SPEC 33 pkt 1: środek planszy — ornament krzyża z
                        rozetą (PNG 1500×1500, pod polami toru/baz/pionków). */}
                    <image
                      className="chinczyk-center-cross"
                      href={`${import.meta.env.BASE_URL}chinczyk/center-cross.png`}
                      x={0}
                      y={0}
                      width={1500}
                      height={1500}
                      preserveAspectRatio="none"
                    />

                    {/* Bazy narożne (SPEC 32:450×450 z marginesem24);
                        bazy nieobecnych kolorów przygaszone, bez gniazd */}
                    {ALL_COLORS.map((color) => {
                      const base = CHINCZYK_BASES[color];
                      const present = presentColors.has(color);
                      const innerOffset =
                        (CHINCZYK_BASE_SIZE - CHINCZYK_BASE_INNER) / 2;
                      return (
                        <g key={`base-${color}`}>
                          <rect
                            className={`chinczyk-base is-${color}${present ? "" : " is-empty"}`}
                            x={base.x}
                            y={base.y}
                            width={CHINCZYK_BASE_SIZE}
                            height={CHINCZYK_BASE_SIZE}
                            rx={32}
                          />
                          <rect
                            className={`chinczyk-base-inner is-${color}${present ? "" : " is-empty"}`}
                            x={base.x + innerOffset}
                            y={base.y + innerOffset}
                            width={CHINCZYK_BASE_INNER}
                            height={CHINCZYK_BASE_INNER}
                            rx={24}
                          />
                          {present &&
                            CHINCZYK_BASE_SLOTS[color].map((slot, slotIndex) => (
                              <circle
                                key={`slot-${slotIndex}`}
                                className={`chinczyk-base-slot is-${color}`}
                                cx={slot.x}
                                cy={slot.y}
                                r={26}
                              />
                            ))}
                        </g>
                      );
                    })}

                    {/* Pola toru: płaska szachownica edge-to-edge; pola
                        startowe i bramki w kolorze właściciela + rożek */}
                    {CHINCZYK_TRACK.map((cell, index) => {
                      const light = index % 2 === 0;
                      const startOwner = ALL_COLORS.find(
                        (color) => CHINCZYK_START_INDEX[color] === index,
                      );
                      const gateOwner = ALL_COLORS.find(
                        (color) => chinczykGateIndex(color) === index,
                      );
                      const owner = startOwner ?? gateOwner;
                      const legalHere = legalCellIndexes.has(index);
                      const moveHere = legalHere
                        ? legalMoves.find(
                            (move) =>
                              move.to <= CHINCZYK_TRACK_LAST &&
                              !!moverColor &&
                              chinczykTrackIndex(moverColor, move.to) === index,
                          )
                        : undefined;
                      const mark = owner ? startCornerMark(index) : null;
                      return (
                        <g key={`track-${index}`}>
                          <rect
                            className={`chinczyk-cell ${light ? "is-light" : "is-dark"}${
                              owner ? ` is-start is-${owner}` : ""
                            }${legalHere ? " is-playable" : ""}`}
                            x={cell.col * 100 + 2}
                            y={cell.row * 100 + 2}
                            width={96}
                            height={96}
                            rx={3}
                            onClick={
                              moveHere && interactive
                                ? () =>
                                    dispatchAction({
                                      type: "MOVE",
                                      seat: seatToMove,
                                      pawnId: moveHere.pawnId,
                                    })
                                : undefined
                            }
                          />
                          {mark && (
                            <polygon
                              className={`chinczyk-corner-mark is-${owner}`}
                              points={mark}
                              transform={`translate(${cell.col * 100 + 2} ${
                                cell.row * 100 + 2
                              })`}
                            />
                          )}
                        </g>
                      );
                    })}

                    {/* Narożniki pętli (SPEC 32b A): 4 neutralne kamienie w
                        komórkach (6,6),(8,6),(6,8),(8,8) + romb-echo środka;
                        niegrywalne (pointer-events: none, aria-hidden). */}
                    {(
                      [
                        [6, 6],
                        [8, 6],
                        [6, 8],
                        [8, 8],
                      ] as const
                    ).map(([col, row]) => {
                      const x = col * 100 + 2;
                      const y = row * 100 + 2;
                      const cx = x + 48;
                      const cy = y + 48;
                      return (
                        <g key={`corner-${col}-${row}`} aria-hidden="true">
                          <rect
                            className="chinczyk-corner-tile"
                            x={x}
                            y={y}
                            width={96}
                            height={96}
                            rx={3}
                          />
                          <rect
                            className="chinczyk-corner-gem"
                            x={cx - 16}
                            y={cy - 16}
                            width={32}
                            height={32}
                            rx={4}
                            transform={`rotate(45 ${cx} ${cy})`}
                          />
                        </g>
                      );
                    })}

                    {/* 4 osobne miejsca domu na kolor (bez wspólnej mety) */}
                    {ALL_COLORS.map((color) =>
                      CHINCZYK_HOME_POINTS[color].map((point, slot) => (
                        <rect
                          key={`home-${color}-${slot}`}
                          className={`chinczyk-home-slot is-${color}`}
                          x={point.x - 48}
                          y={point.y - 48}
                          width={96}
                          height={96}
                          rx={3}
                        />
                      )),
                    )}

                    {/* Ostatni ruch: obwódka wyrównana do pola (slot domu
                        też96×96); przy biciu w kolorze --danger */}
                    {state.lastMove !== null &&
                      (() => {
                        const mover = state.seats[state.lastMove.seat];
                        const point = chinczykPawnPoint(
                          mover.color,
                          state.lastMove.to,
                        );
                        if (!point) return null;
                        return (
                          <rect
                            className={`chinczyk-last-ring${
                              state.lastMove.captured.length > 0
                                ? " is-capture"
                                : ""
                            }`}
                            x={point.x - 45}
                            y={point.y - 45}
                            width={90}
                            height={90}
                            rx={6}
                          />
                        );
                      })()}

                    {pawnNodes}
                  </svg>

                  <button
                    type="button"
                    className={`chinczyk-dice${canRoll ? " is-ready" : ""}${
                      state.awaitingExtraRoll ? " is-bonus" : ""
                    }${moverColor ? ` is-thrower-${moverColor}` : ""}`}
                    onClick={handleRoll}
                    disabled={!canRoll}
                    aria-label={
                      canRoll
                        ? "Rzuć kostką"
                        : `Kostka${
                            state.dice !== null
                              ? ` — wyrzucono ${state.dice}`
                              : ""
                          }`
                    }
                    title={canRoll ? "Rzuć kostką" : undefined}
                  >
                    <svg
                      className="chinczyk-dice-svg"
                      viewBox="0 0 100 100"
                      aria-hidden="true"
                      focusable="false"
                    >
                      {/* SPEC 32b C: remont grupy przy każdym rzucie (klucz z
                          licznika `roll`) uruchamia animację kostki. */}
                      <g
                        key={`${rollSeq}-${diceValue ?? "idle"}`}
                        className={`chinczyk-dice-plate${
                          dicePips.length > 0 ? " is-rolled" : ""
                        }`}
                      >
                        <rect
                          className="chinczyk-dice-face"
                          x={4}
                          y={4}
                          width={92}
                          height={92}
                          rx={20}
                        />
                        {dicePips.map(([cx, cy], index) => (
                          <circle
                            key={index}
                            className={`chinczyk-dice-pip${diceDim ? " is-dim" : ""}`}
                            cx={cx}
                            cy={cy}
                            r={9}
                          />
                        ))}
                        {dicePips.length === 0 && (
                          <text
                            className="chinczyk-dice-idle"
                            x={50}
                            y={66}
                            textAnchor="middle"
                          >
                            ?
                          </text>
                        )}
                      </g>
                    </svg>
                    <span className="chinczyk-dice-hint">
                      {state.dice === null
                        ? canRoll
                          ? "Rzuć kostką"
                          : "Czekaj na rzut"
                        : `Wyrzucono ${state.dice}`}
                    </span>
                  </button>
                </div>
              </div>

              <div
                className={`warcaby-status-row chinczyk-status-row${
                  nudge ? " is-nudge" : ""
                }`}
              >
                <div
                  className="warcaby-status"
                  role="status"
                  aria-live="polite"
                >
                  <span className="warcaby-status-text">{statusText}</span>
                </div>

                {showResignButton && (
                  <button
                    type="button"
                    className="warcaby-resign-button"
                    onClick={() => setResignArmed(true)}
                    aria-label={`Poddaj partię — ${state.seats[resignerSeat].name}`}
                  >
                    <Flag size={12} aria-hidden="true" />
                    Poddaj się
                  </button>
                )}
              </div>
            </div>
          }
          hand={null}
          humanSeatNode={
            <div
              className={`human-seat warcaby-human-seat chinczyk-human-seat${
                state.phase === "playing" && seatToMove === humanSeat
                  ? " is-active-seat"
                  : ""
              }`}
            >
              <span className="avatar avatar-0 avatar-small">
                <Hand size={17} strokeWidth={1.5} />
              </span>
              <strong>{state.seats[humanSeat]?.name ?? playerName}</strong>
              {state.seats[humanSeat] && (
                <ColorChip color={state.seats[humanSeat].color} />
              )}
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
          <span>Chińczyk: 52 pola, 4 pionki, pierwszy w domu wygrywa.</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label="Przebieg partii Chińczyka">
        <section className="score-section">
          <div className="aside-heading">
            <h2>Przy stoliku</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>GRACZ</span>
            <span>DOM</span>
          </div>
          <div className="score-list">
            {state.seats.map((entry) => {
              const home = entry.pawns.filter((pawn) =>
                chinczykIsHomePos(pawn.pos),
              ).length;
              return (
                <div
                  className={`score-row ${
                    !hotSeat && entry.seat === humanSeat ? "your-score" : ""
                  }${entry.active ? "" : " is-out"}`}
                  key={entry.seat}
                >
                  <span className="score-position">
                    {String(entry.seat + 1).padStart(2, "0")}
                  </span>
                  <div className="score-name">
                    <strong>
                      {entry.name}
                      {!hotSeat && entry.seat === humanSeat && <span> to Ty</span>}
                    </strong>
                    <span className="warcaby-aside-meta">
                      <ColorChip color={entry.color} />
                      {!entry.active
                        ? " · poddany"
                        : entry.place !== null
                          ? ` · ${entry.place}. miejsce`
                          : ""}
                    </span>
                  </div>
                  <strong className="score-value">{home}/4</strong>
                </div>
              );
            })}
          </div>
          <div className="score-goal">
            <span>
              Plansza <strong>15×15</strong>, tor <strong>52 pola</strong>.
              Wygrywa pierwszy gracz z{" "}
              <strong>4 pionkami w domu</strong>
              {state.endMode === "full" ? " (gra trwa do ukończenia wszystkich)." : "."}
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
                  event.kind === "win" ||
                  event.kind === "draw" ||
                  event.kind === "capture"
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

        <section className="table-tip warcaby-tip chinczyk-tip">
          <span className="eyebrow">JAK GRAĆ</span>
          <h3>Rzuć szóstkę i wprowadź wszystkie pionki do domu.</h3>
          <p>
            Pionek wychodzi z bazy tylko po 6. Na jednym polu może stać
            tylko jeden pionek — lądując na pionku przeciwnika, bijesz go do
            bazy (także na polu startowym). Po pełnym okrążeniu pionek
            wchodzi do domu tylko dokładnym rzutem na wolne miejsce.
          </p>
        </section>
      </aside>

      {resignArmed && state.phase === "playing" && (
        <Modal
          title="Poddaj partię?"
          subtitle={`${state.seats[resignerSeat].name} (${chinczykColorLabel(
            state.seats[resignerSeat].color,
          )}) traci pionki — gra toczy się dalej między pozostałymi.`}
          onClose={() => setResignArmed(false)}
        >
          <div className="kolko-modal-actions warcaby-modal-actions">
            <button
              type="button"
              className="button button-danger modal-primary"
              onClick={() => {
                setResignArmed(false);
                dispatchAction({ type: "RESIGN", seat: resignerSeat });
              }}
            >
              Poddaję partię
            </button>
            <button
              type="button"
              className="button button-outline modal-primary"
              onClick={() => setResignArmed(false)}
            >
              Wracam do gry
            </button>
          </div>
        </Modal>
      )}

      {gameOver && modalShown && (
        <Modal
          title={resultTitle}
          subtitle={resultSubtitle}
          onClose={onMenu ?? onNewGame}
        >
          <div className="kolko-result warcaby-result">
            {rowOrder.map((entry) => (
              <div
                className={`kolko-result-row warcaby-result-row${
                  winnerSeat === entry.seat ? " is-winner" : ""
                }`}
                key={entry.seat}
              >
                <span className="kolko-result-side">
                  <ColorChip color={entry.color} />
                  <strong>{entry.name}</strong>
                </span>
                <span className="warcaby-result-stats">
                  {entry.place !== null
                    ? `${entry.place}. miejsce`
                    : `Dom ${
                        entry.pawns.filter((pawn) =>
                          chinczykIsHomePos(pawn.pos),
                        ).length
                      }/4`}
                </span>
              </div>
            ))}
            <p className="kolko-result-note">
              {state.endMode === "full"
                ? "„Nowa gra” zaczyna kolejny wyścig tymi samymi graczami i kolorami."
                : "„Nowa gra” zaczyna nowy wyścig tymi samymi graczami i kolorami."}
            </p>
          </div>
          <div className="kolko-modal-actions warcaby-modal-actions">
            <button
              ref={replayRef}
              type="button"
              className="button button-green modal-primary"
              onClick={onNewGame}
            >
              Nowa gra <RotateCcw size={15} />
            </button>
            <button
              type="button"
              className="button button-outline modal-primary"
              onClick={onMenu ?? onNewGame}
            >
              Menu <Settings2 size={15} />
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
