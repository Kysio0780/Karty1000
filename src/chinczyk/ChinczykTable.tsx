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
  chinczykIsSafeTrackIndex,
  chinczykLegalMoves,
  chinczykMovesForDice,
  chinczykPawnCell,
  chinczykPosLabel,
  chinczykReducer,
  chinczykSeatToMove,
  chinczykWinReasonText,
  CHINCZYK_AI_DELAY,
  CHINCZYK_AUTO_MOVE_MS,
  CHINCZYK_AUTO_PASS_MS,
  CHINCZYK_AUTO_PASS_REDUCED_MS,
  CHINCZYK_BASE_SLOTS,
  CHINCZYK_BASES,
  CHINCZYK_HOME_CELLS,
  CHINCZYK_META_POS,
  CHINCZYK_MODAL_DELAY_MS,
  CHINCZYK_REDUCED_MODAL_DELAY_MS,
  CHINCZYK_START_INDEX,
  CHINCZYK_TRACK,
  type ChinczykAction,
  type ChinczykCell,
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
  /** Liczba pionków na mecie (0–4). */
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

/** Gwiazdka pola startowego (pole bezpieczne), środek w (0,0). */
const SAFE_STAR =
  "M0,-26 L6.2,-8.5 L24.7,-8 L10,3.2 L15.3,21 L0,10.5 L-15.3,21 L-10,3.2 L-24.7,-8 L-6.2,-8.5 Z";

const META_TRIANGLES: Record<ChinczykColor, string> = {
  red: "600,600 600,900 750,750",
  blue: "600,900 900,900 750,750",
  yellow: "900,600 900,900 750,750",
  green: "600,600 900,600 750,750",
};

/** Rozkład wielu pionków na jednej komórce (stos/klaster). */
function clusterOffset(index: number, total: number): ChinczykCell {
  if (total <= 1) return { col: 0, row: 0 };
  if (total === 2) return index === 0 ? { col: -17, row: 0 } : { col: 17, row: 0 };
  if (total === 3) {
    return index === 0
      ? { col: -20, row: 10 }
      : index === 1
        ? { col: 0, row: -12 }
        : { col: 20, row: 10 };
  }
  if (total === 4) {
    return index === 0
      ? { col: -16, row: -16 }
      : index === 1
        ? { col: 16, row: -16 }
        : index === 2
          ? { col: -16, row: 16 }
          : { col: 16, row: 16 };
  }
  const col = (index % 3) - 1;
  const row = Math.floor(index / 3) - Math.floor((total - 1) / 6);
  return { col: col * 22, row: row * 26 };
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
        home: entry.pawns.filter((pawn) => pawn.pos === CHINCZYK_META_POS)
          .length,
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
  const startCells = (
    ["red", "blue", "yellow", "green"] as ChinczykColor[]
  ).map((color) => ({
    color,
    cell: CHINCZYK_TRACK[CHINCZYK_START_INDEX[color]],
  }));

  interface PlacedPawn {
    seat: number;
    pawnId: number;
    color: ChinczykColor;
    cell: ChinczykCell;
  }
  const placed: PlacedPawn[] = [];
  for (const entry of state.seats) {
    if (!entry.active) continue;
    for (const pawn of entry.pawns) {
      const cell =
        pawn.pos < 0
          ? CHINCZYK_BASE_SLOTS[entry.color][pawn.index]
          : chinczykPawnCell(entry.color, pawn.pos);
      if (!cell) continue;
      placed.push({
        seat: entry.seat,
        pawnId: pawn.index,
        color: entry.color,
        cell,
      });
    }
  }
  const groups = new Map<string, PlacedPawn[]>();
  for (const pawn of placed) {
    const key = `${pawn.cell.col},${pawn.cell.row}`;
    const list = groups.get(key) ?? [];
    list.push(pawn);
    groups.set(key, list);
  }

  const legalKeys = new Set(
    legalMoves.map((move) => `${seatToMove}-${move.pawnId}`),
  );
  const lastMoveKey =
    state.lastMove !== null
      ? `${state.lastMove.seat}-${state.lastMove.pawn}`
      : null;

  const pawnNodes: ReactNode[] = [];
  const badgeNodes: ReactNode[] = [];
  for (const [key, list] of groups) {
    if (list.length >= 2) {
      const head = list[0];
      const cx = head.cell.col * 100 + 50 + 34;
      const cy = head.cell.row * 100 + 50 - 34;
      badgeNodes.push(
        <g key={`badge-${key}`} className="chinczyk-count" aria-hidden="true">
          <circle cx={cx} cy={cy} r={15} className="chinczyk-count-disc" />
          <text x={cx} y={cy + 5} className="chinczyk-count-text">
            {list.length}
          </text>
        </g>,
      );
    }
    list.forEach((pawn, index) => {
      const offset = clusterOffset(index, list.length);
      const x = pawn.cell.col * 100 + 50 + offset.col;
      const y = pawn.cell.row * 100 + 50 + offset.row;
      const keyId = `${pawn.seat}-${pawn.pawnId}`;
      const isLegal = legalKeys.has(keyId);
      const isInteractive =
        interactive && pawn.seat === seatToMove;
      const isLast = lastMoveKey === keyId;
      const pos = state.seats[pawn.seat].pawns[pawn.pawnId]?.pos ?? -1;
      const label = `Pionek ${pawn.pawnId + 1}, ${chinczykPosLabel(pos)}${
        isLegal ? ", możliwy ruch" : ""
      }`;
      pawnNodes.push(
        <g
          key={keyId}
          className={`chinczyk-pawn is-${pawn.color}${isLegal ? " is-legal" : ""}${
            isLast ? " is-last" : ""
          }`}
          style={{ transform: `translate(${x}px, ${y}px)` }}
          role={isInteractive ? "button" : undefined}
          tabIndex={isInteractive ? (isLegal ? 0 : -1) : undefined}
          aria-label={isInteractive ? label : undefined}
          onClick={
            isInteractive
              ? () => handlePawnActivate(pawn.seat, pawn.pawnId)
              : undefined
          }
          onKeyDown={
            isInteractive
              ? (event) => handlePawnKeyDown(event, pawn.seat, pawn.pawnId)
              : undefined
          }
        >
          <circle className="chinczyk-pawn-disc" r={30} />
          <text className="chinczyk-pawn-num" y={11}>
            {pawn.pawnId + 1}
          </text>
        </g>,
      );
    });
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

  const dicePips =
    state.dice !== null ? DICE_PIPS[state.dice] ?? [] : [];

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
                  aria-label={`Plansza Chińczyka — ${playerCount} graczy, 52 pola toru`}
                >
                  <svg
                    className="chinczyk-svg"
                    viewBox="0 0 1500 1500"
                    focusable="false"
                  >
                    {/* Bazy 6×6 w narożnikach */}
                    {(["red", "blue", "yellow", "green"] as ChinczykColor[]).map(
                      (color) => {
                        const base = CHINCZYK_BASES[color];
                        return (
                          <g key={`base-${color}`}>
                            <rect
                              className={`chinczyk-base is-${color}`}
                              x={base.col * 100}
                              y={base.row * 100}
                              width={600}
                              height={600}
                              rx={34}
                            />
                            <rect
                              className={`chinczyk-base-inner is-${color}`}
                              x={base.col * 100 + 64}
                              y={base.row * 100 + 64}
                              width={472}
                              height={472}
                              rx={26}
                            />
                          </g>
                        );
                      },
                    )}

                    {/* Pola toru */}
                    {CHINCZYK_TRACK.map((cell, index) => {
                      const safe = chinczykIsSafeTrackIndex(index);
                      const owner = (
                        ["red", "green", "yellow", "blue"] as ChinczykColor[]
                      ).find(
                        (color) => CHINCZYK_START_INDEX[color] === index,
                      );
                      return (
                        <rect
                          key={`track-${index}`}
                          className={`chinczyk-cell${safe && owner ? ` is-start is-${owner}` : ""}`}
                          x={cell.col * 100 + 6}
                          y={cell.row * 100 + 6}
                          width={88}
                          height={88}
                          rx={16}
                        />
                      );
                    })}

                    {/* Pola startowe: gwiazdka oznaczająca ochronę */}
                    {startCells.map((entry) => (
                      <path
                        key={`safe-${entry.color}`}
                        className={`chinczyk-safe-star is-${entry.color}`}
                        d={SAFE_STAR}
                        transform={`translate(${entry.cell.col * 100 + 50} ${
                          entry.cell.row * 100 + 50
                        })`}
                      />
                    ))}

                    {/* Kolumny domu */}
                    {(["red", "blue", "yellow", "green"] as ChinczykColor[]).map(
                      (color) =>
                        CHINCZYK_HOME_CELLS[color].map((cell, index) => (
                          <rect
                            key={`home-${color}-${index}`}
                            className={`chinczyk-home is-${color}`}
                            x={cell.col * 100 + 6}
                            y={cell.row * 100 + 6}
                            width={88}
                            height={88}
                            rx={16}
                          />
                        )),
                    )}

                    {/* Bramki wejścia do kolumn domu (pola toru przy krawędzi) */}
                    {(["red", "blue", "yellow", "green"] as ChinczykColor[]).map(
                      (color) => {
                        const gate =
                          color === "red"
                            ? { col: 0, row: 7 }
                            : color === "blue"
                              ? { col: 7, row: 14 }
                              : color === "yellow"
                                ? { col: 14, row: 7 }
                                : { col: 7, row: 0 };
                        return (
                          <rect
                            key={`gate-${color}`}
                            className={`chinczyk-gate is-${color}`}
                            x={gate.col * 100 + 6}
                            y={gate.row * 100 + 6}
                            width={88}
                            height={88}
                            rx={16}
                          />
                        );
                      },
                    )}

                    {/* Środek: cztery trójkąty mety */}
                    {(["red", "blue", "yellow", "green"] as ChinczykColor[]).map(
                      (color) => (
                        <polygon
                          key={`meta-${color}`}
                          className={`chinczyk-meta is-${color}`}
                          points={META_TRIANGLES[color]}
                        />
                      ),
                    )}
                    <circle
                      className="chinczyk-meta-center"
                      cx={750}
                      cy={750}
                      r={46}
                    />

                    {/* Ostatni ruch: obwódka pola docelowego */}
                    {state.lastMove !== null &&
                      (() => {
                        const mover = state.seats[state.lastMove.seat];
                        const cell = chinczykPawnCell(
                          mover.color,
                          state.lastMove.to,
                        );
                        if (!cell) return null;
                        return (
                          <rect
                            className="chinczyk-last-ring"
                            x={cell.col * 100 + 2}
                            y={cell.row * 100 + 2}
                            width={96}
                            height={96}
                            rx={18}
                          />
                        );
                      })()}

                    {badgeNodes}
                    {pawnNodes}
                  </svg>
                </div>
              </div>

              <div
                className={`warcaby-status-row chinczyk-status-row${
                  nudge ? " is-nudge" : ""
                }`}
              >
                <button
                  type="button"
                  className={`chinczyk-dice${canRoll ? " is-ready" : ""}${
                    state.awaitingExtraRoll ? " is-bonus" : ""
                  }`}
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
                        className="chinczyk-dice-pip"
                        cx={cx}
                        cy={cy}
                        r={9}
                      />
                    ))}
                    {state.dice === null && (
                      <text
                        className="chinczyk-dice-idle"
                        x={50}
                        y={66}
                        textAnchor="middle"
                      >
                        ?
                      </text>
                    )}
                  </svg>
                  <span className="chinczyk-dice-hint">
                    {state.dice === null
                      ? canRoll
                        ? "Rzuć kostką"
                        : "Czekaj na rzut"
                      : `Wyrzucono ${state.dice}`}
                  </span>
                </button>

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
              const home = entry.pawns.filter(
                (pawn) => pawn.pos === CHINCZYK_META_POS,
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
            Pionek wychodzi z bazy tylko po 6. Bijesz, lądując na polu toru z
            pionkiem przeciwnika — poza polami startowymi, które są
            bezpieczne. Dwa własne pionki na jednym polu tworzą blokadę.
            Do mety potrzebny jest dokładny rzut.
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
                        entry.pawns.filter(
                          (pawn) => pawn.pos === CHINCZYK_META_POS,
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
