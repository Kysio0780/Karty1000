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
  type ChinczykAction,
  type ChinczykColor,
  type ChinczykGameState,
} from "./chinczyk";
import { loadChinczykGame, saveChinczykGame } from "./storage";
import {
  diceAnimationRemaining,
  diceFinalSrc,
  dicePauseRemaining,
  diceRollSrc,
  diceLoopSrc,
  prefersReducedMotion,
  useDicePreload,
  useDiceRollAnimation,
  type DiceStage,
} from "../components/DiceRoll";
import { t, tr } from "../i18n";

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
      {tr(chinczykColorLabel(color))}
    </span>
  );
}

/** Kolory graczy w stałej kolejności renderowania (bazy, dom, defs). */
const ALL_COLORS: ChinczykColor[] = ["red", "blue", "yellow", "green"];

/**
 * Gwiazda 6-ramienna (pole startowe, styl 2D). Zwraca punkty wielokąta
 * w jednostkach viewBox planszy wokół środka (cx, cy).
 */
function starPoints(cx: number, cy: number, outer: number, inner: number): string {
  const points: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI / 6) * i - Math.PI / 2;
    points.push(
      `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`,
    );
  }
  return points.join(" ");
}

/** Współrzędne środka pola (96×96) na siatce 15×15. */
function cellCenter(col: number, row: number): [number, number] {
  return [col * 100 + 50, row * 100 + 50];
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
  // Człowiek może wybrać pionek dopiero po zakończeniu animacji kości
  // (DiceRoll): w trakcie animacji pionki i pola nie są klikalne, a po
  // klatce końcowej `interactive` (poniżej, po hooku animacji) włącza się sam.
  const humanTurnWithDice =
    state.phase === "playing" &&
    state.dice !== null &&
    (link ? seatToMove === humanSeat : humanSeats.includes(seatToMove));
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

  // Licznik rzutów (SPEC 32b C): identyfikator ostatniego zdarzenia `roll`
  // rośnie przy każdym rzucie (także 6→6) i nie zmienia się po ruchu pionka.
  // Wcześniej liczono zdarzenia w oknie logu (80), które po dłuższej partii
  // przestaje rosnąć, gdy stare wpisy wypadają — nowe rzuty nie animowały się.
  const rollSeq = useMemo(() => {
    for (let index = state.log.length - 1; index >= 0; index -= 1) {
      if (state.log[index].kind === "roll") return state.log[index].id;
    }
    return 0;
  }, [state.log]);
  // Wspólna animacja kości (DiceRoll): pętla → roll_N → final_N.
  useDicePreload();
  const diceAnim = useDiceRollAnimation(rollSeq);
  // Wybór pionka/pola przez człowieka dopiero po animacji rzutu.
  const interactive = humanTurnWithDice && !diceAnim.animating;
  const legalMoves = useMemo(
    () => (interactive ? chinczykLegalMoves(state, seatToMove) : []),
    [interactive, state, seatToMove],
  );
  // AI: znacznik klatki końcowej animacji ostatniego rzutu AI (pauza 2 s).
  const prevRollSeqRef = useRef(rollSeq);
  const lastAiRollEndRef = useRef(0);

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

  // Nowa partia oraz wyjście z ekranu: zerują pauzę AI.
  useEffect(() => {
    lastAiRollEndRef.current = 0;
  }, [state.gameNumber]);

  useEffect(
    () => () => {
      lastAiRollEndRef.current = 0;
    },
    [],
  );

  // Nowy rzut (nowe zdarzenie `roll`): jeśli rzucało AI (miejsce bez
  // człowieka), zapamiętuje moment klatki końcowej animacji. Od niego AI
  // czeka 2 s, zanim wykona kolejną akcję (ruch, pas, dodatkowy rzut za 6,
  // przejście na następne AI). Rzut człowieka — także gościa, za którego
  // host losuje kość — nie ustawia tej pauzy. Efekt jest po hooku animacji,
  // więc `endsAtRef` jest już ustawione dla nowego rollSeq.
  useEffect(() => {
    if (prevRollSeqRef.current === rollSeq) return;
    prevRollSeqRef.current = rollSeq;
    if (!humanSeats.includes(state.turn)) {
      lastAiRollEndRef.current = diceAnim.endsAtRef.current;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollSeq]);

  // Offline: ruchy automatyczne — AI, auto-ruch przy jednym wyborze i pas
  // przy braku ruchów (SPEC:900/450 ms, reduced-motion szybciej).
  // Każda akcja po rzucie (także człowieka: auto-ruch, pas) czeka do klatki
  // końcowej animacji kości; po rzucie AI dodatkowo 2 s od tej klatki.
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing") return;
    const seat = state.turn;
    const localHuman = humanSeats.includes(seat);
    const reduced = prefersReducedMotion();
    const waitAnimation = (base: number) =>
      Math.max(base, diceAnimationRemaining(diceAnim.endsAtRef.current));
    const withAiPause = (base: number) =>
      localHuman
        ? waitAnimation(base)
        : Math.max(
            waitAnimation(base),
            dicePauseRemaining(lastAiRollEndRef.current),
          );
    if (state.dice === null) {
      if (localHuman) return;
      const delay = withAiPause(
        CHINCZYK_AI_DELAY[speed] ?? CHINCZYK_AI_DELAY.normal,
      );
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
        withAiPause(
          reduced ? CHINCZYK_AUTO_PASS_REDUCED_MS : CHINCZYK_AUTO_PASS_MS,
        ),
      );
      return () => window.clearTimeout(timer);
    }
    if (localHuman) {
      if (legal.length === 1) {
        const timer = window.setTimeout(
          () => localDispatch({ type: "MOVE", seat, pawnId: legal[0].pawnId }),
          waitAnimation(reduced ? 0 : CHINCZYK_AUTO_MOVE_MS),
        );
        return () => window.clearTimeout(timer);
      }
      return;
    }
    const delay = withAiPause(
      CHINCZYK_AI_DELAY[speed] ?? CHINCZYK_AI_DELAY.normal,
    );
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
    statusText = notice ? tr(notice) : notice;
  } else if (gameOver) {
    statusText = draw
      ? t("Koniec partii — remis")
      : t("Koniec partii — wygrywa {name}", {
          name: state.seats[state.winner ?? 0].name,
        });
  } else if (link && !online) {
    statusText = t("Łączenie przez Wi-Fi…");
  } else if (state.phase === "playing" && state.dice === null) {
    const who = state.seats[seatToMove];
    if (state.awaitingExtraRoll) {
      statusText = t("{name}: rzucasz jeszcze raz za 6", { name: who.name });
    } else if (isLocalTurn) {
      statusText = hotSeat
        ? t("Tura: {name} — rzuć kostką", { name: who.name })
        : t("Twój ruch — rzuć kostką");
    } else {
      statusText = t("Tura: {name}{ai}", {
        name: who.name,
        ai: isAiSeat ? t(" (AI myśli…)") : "",
      });
    }
  } else {
    const who = state.seats[seatToMove];
    if (legalMoves.length === 0 && interactive) {
      statusText = t("Brak ruchu — tura przechodzi dalej");
    } else if (isLocalTurn) {
      statusText =
        state.dice === 6
          ? t("Wyrzucono 6 — wybierz pionek i rzucasz jeszcze raz")
          : t("Wyrzucono {dice} — wybierz pionek", { dice: state.dice ?? 0 });
    } else {
      statusText = t("Ruch: {name}{ai}", {
        name: who.name,
        ai: isAiSeat ? t(" (AI myśli…)") : "",
      });
    }
  }

  const humanStatus = gameOver
    ? t("Koniec gry")
    : isLocalTurn
      ? state.dice === null
        ? hotSeat
          ? t("Ruch: {name}", { name: state.seats[seatToMove].name })
          : t("Twój ruch")
        : t("Twój ruch — wybierz pionek")
      : hotSeat
        ? t("Ruch: {name}", { name: state.seats[seatToMove].name })
        : t("Ruch przeciwnika");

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

  let resultTitle = t("Remis");
  let resultSubtitle = "";
  if (gameOver) {
    if (winnerSeat !== null) {
      const winner = state.seats[winnerSeat];
      const reason = chinczykWinReasonText(state.winReason);
      if (hotSeat || link)
        resultTitle = t("Wygrywa {name}", { name: winner.name });
      else resultTitle = winnerSeat === humanSeat ? t("Wygrana") : t("Przegrana");
      if (
        state.winReason === "resigned" ||
        state.winReason === "abandoned"
      ) {
        resultSubtitle = t(
          "{name} ({color}) zostaje jedynym graczem — {reason}.",
          {
            name: winner.name,
            color: tr(chinczykColorLabel(winner.color)),
            reason: tr(reason),
          },
        );
      } else {
        resultSubtitle = t("{name} ({color}) — {reason}.", {
          name: winner.name,
          color: tr(chinczykColorLabel(winner.color)),
          reason: tr(reason),
        });
      }
    } else {
      resultSubtitle = `${tr(chinczykWinReasonText(state.winReason))}.`;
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
      const label = t("Pionek {number}, {position}{legal}", {
        number: pawn.index + 1,
        position: tr(chinczykPosLabel(pawn.pos)),
        legal: isLegal ? t(", możliwy ruch") : "",
      });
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
          {/* Pole dotyku większe niż pionek (SPEC 32 pkt 4). */}
          <circle className="chinczyk-pawn-hit" r={44} />
          {/* Styl 2D: cień, złoty pierścień u podstawy, kolista podstawa,
              dzwonowaty korpus, kołnierz, głowa i refleks. */}
          <circle className="chinczyk-pawn-legal-ring" r={42} />
          <ellipse className="chinczyk-pawn-shadow" cx={0} cy={29} rx={27} ry={10} />
          <ellipse className="chinczyk-pawn-base-dark" cx={0} cy={24} rx={26} ry={11.5} />
          <ellipse
            className="chinczyk-pawn-base-gold"
            cx={0}
            cy={20.5}
            rx={26}
            ry={11.5}
            fill="url(#chinczyk-gold)"
          />
          <path
            className="chinczyk-pawn-body"
            d="M -17.6 21.2 C -14.3 3.4 -9.5 -6.9 -7.4 -11.4 L 7.4 -11.4 C 9.5 -6.9 14.3 3.4 17.6 21.2 Z"
          />
          <ellipse className="chinczyk-pawn-collar" cx={0} cy={-12.4} rx={11.5} ry={7.8} />
          <circle className="chinczyk-pawn-head" cx={0} cy={-26} r={14} />
          <circle className="chinczyk-pawn-shine" cx={-4.8} cy={-30.8} r={4.2} />
        </g>,
      );
    }
  }

  const statusLine = (
    <span className="warcaby-hud-status chinczyk-hud" aria-hidden="true">
      <span className="chinczyk-hud-item">
         {t("Tura:")} <strong>{state.seats[seatToMove]?.name ?? "—"}</strong>
      </span>
      <span className="chinczyk-hud-sep">·</span>
      <span className="chinczyk-hud-item">
         {t("Kostka:")} <strong>{state.dice ?? "—"}</strong>
      </span>
    </span>
  );

  // Kostka (SPEC 32a pkt19–20): bieżący rzut pełnym kryciem; po rzucie
  // w cudzej turze ostatnia wartość przygaszona do55%; „?” mały tylko
  // gdy kostka nigdy nie rzucała.
  const diceValue =
    state.dice ?? (lastRollValue !== null && isLocalTurn ? lastRollValue : null);
  const diceDim = state.dice === null && lastRollValue !== null && !isLocalTurn;
  // Animacja (DiceRoll): pętla → roll_N → final_N. W trakcie animacji
  // kostka pokazuje wartość właśnie wyrzuconą (z dziennika), a po niej
  // dotychczasową regułę `diceValue` (bieżąca kość albo ostatni rzut).
  const diceAnimating = diceAnim.animating;
  const dieStage: DiceStage = diceAnimating ? diceAnim.stage : "final";
  const shownDiceValue = diceAnimating
    ? (lastRollValue ?? diceValue)
    : diceValue;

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
      <section className="play-column" aria-label={t("Stół do gry w Chińczyka")}>
        <div className="section-heading warcaby-heading">
          <h2 className="sr-only">{t("Twój stolik — Chińczyk")}</h2>
          <span className="round-number">
             {t("Partia")} {String(state.gameNumber).padStart(2, "0")}
          </span>
        </div>

        <TableLayout
          playerCount={playerCount}
          humanSeat={humanSeat}
          opponents={opponents}
          status={statusLine}
          bottomLeftLabel={t("TOR 52 POLA")}
          tableClassName="warcaby-table chinczyk-table"
          center={
            <div className="warcaby-center chinczyk-center">
              <div className="warcaby-board-frame chinczyk-board-frame">
                <div
                  className={`chinczyk-board${gameOver ? " is-over" : ""}${
                    nudge ? " is-nudge" : ""
                  }`}
                  role="group"
                  aria-label={t("Plansza Chińczyka: {players} graczy, 52 pola toru, 4 miejsca domu", {
                    players: playerCount,
                  })}
                >
                  <svg
                    className="chinczyk-svg"
                    viewBox="0 0 1500 1500"
                    focusable="false"
                  >
                    {/* Złoto 2D (bazy, pierścienie pionków, środek planszy). */}
                    <defs>
                      <linearGradient
                        id="chinczyk-gold"
                        x1="0"
                        y1="0"
                        x2="1"
                        y2="1"
                      >
                        <stop offset="0" stopColor="#f2dc9f" />
                        <stop offset="0.5" stopColor="#c19a55" />
                        <stop offset="1" stopColor="#e7cc8a" />
                      </linearGradient>
                    </defs>

                    {/* Styl 2D: środek planszy — 4 trójkąty domów (zielony góra,
                        żółty prawo, niebieski dół, czerwony lewo) ze złotym
                        rombem i punktem zamiast ornamentu PNG. */}
                    <g aria-hidden="true">
                      <polygon
                        className="chinczyk-mid-tri is-green"
                        points="600,600 900,600 750,750"
                      />
                      <polygon
                        className="chinczyk-mid-tri is-yellow"
                        points="900,600 900,900 750,750"
                      />
                      <polygon
                        className="chinczyk-mid-tri is-blue"
                        points="900,900 600,900 750,750"
                      />
                      <polygon
                        className="chinczyk-mid-tri is-red"
                        points="600,900 600,600 750,750"
                      />
                      <polygon
                        className="chinczyk-mid-diamond"
                        points="750,668 832,750 750,832 668,750"
                      />
                      <circle className="chinczyk-mid-dot" cx={750} cy={750} r={16} />
                    </g>

                    {/* Bazy narożne (SPEC 32:450×450 z marginesem24);
                        bazy nieobecnych kolorów przygaszone, bez gniazd */}
                    {ALL_COLORS.map((color) => {
                      const base = CHINCZYK_BASES[color];
                      const present = presentColors.has(color);
                      const innerOffset =
                        (CHINCZYK_BASE_SIZE - CHINCZYK_BASE_INNER) / 2;
                      const activeBase =
                        state.phase === "playing" &&
                        present &&
                        moverColor === color;
                      return (
                        <g key={`base-${color}`}>
                          <rect
                            className={`chinczyk-base is-${color}${
                              present ? "" : " is-empty"
                            }${activeBase ? " is-active" : ""}`}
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
                                r={40}
                              />
                            ))}
                        </g>
                      );
                    })}

                    {/* Pola toru (styl 2D): kremowa szachownica na ciemnej
                        zieleni; pole startowe = kolor gracza + gwiazda,
                        bramka = kolor gracza + kremowa kropka. */}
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
                      const [cx, cy] = cellCenter(cell.col, cell.row);
                      return (
                        <g key={`track-${index}`}>
                          <rect
                            className={`chinczyk-cell ${light ? "is-light" : "is-dark"}${
                              owner
                                ? ` is-start is-${owner}${startOwner ? "" : " is-gate"}`
                                : ""
                            }${legalHere ? " is-playable" : ""}`}
                            x={cell.col * 100 + 2}
                            y={cell.row * 100 + 2}
                            width={96}
                            height={96}
                            rx={12}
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
                          {startOwner && (
                            <polygon
                              className="chinczyk-start-star"
                              points={starPoints(cx, cy, 27, 11.5)}
                            />
                          )}
                          {!startOwner && gateOwner && (
                            <circle
                              className="chinczyk-home-dot"
                              cx={cx}
                              cy={cy}
                              r={9}
                            />
                          )}
                        </g>
                      );
                    })}

                    {/* 4 osobne miejsca domu na kolor (bez wspólnej mety):
                        kolorowe pola przy środku z kremową kropką. */}
                    {ALL_COLORS.map((color) =>
                      CHINCZYK_HOME_POINTS[color].map((point, slot) => (
                        <g key={`home-${color}-${slot}`}>
                          <rect
                            className={`chinczyk-home-slot is-${color}`}
                            x={point.x - 48}
                            y={point.y - 48}
                            width={96}
                            height={96}
                            rx={12}
                          />
                          <circle
                            className="chinczyk-home-dot"
                            cx={point.x}
                            cy={point.y}
                            r={10}
                          />
                        </g>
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
                        ? t("Rzuć kostką")
                        : t("Kostka{roll}", {
                            roll:
                              state.dice !== null
                                ? t(" — wyrzucono {dice}", { dice: state.dice })
                                : "",
                          })
                    }
                    title={canRoll ? t("Rzuć kostką") : undefined}
                  >
                    <span className="chinczyk-dice-view" aria-hidden="true">
                      {dieStage === "loop" ? (
                        <img
                          key={`loop-${rollSeq}`}
                          className="chinczyk-dice-img is-loop"
                          src={diceLoopSrc()}
                          alt=""
                          draggable={false}
                        />
                      ) : shownDiceValue !== null ? (
                        <img
                          key={`${dieStage}-${rollSeq}-${shownDiceValue}`}
                          className={`chinczyk-dice-img${
                            diceDim && !diceAnimating ? " is-dim" : ""
                          }`}
                          src={
                            dieStage === "roll"
                              ? diceRollSrc(shownDiceValue)
                              : diceFinalSrc(shownDiceValue)
                          }
                          alt=""
                          draggable={false}
                        />
                      ) : (
                        <span className="chinczyk-dice-empty">?</span>
                      )}
                    </span>
                    <span className="chinczyk-dice-hint">
                      {state.dice === null
                        ? canRoll
                          ? t("Rzuć kostką")
                          : t("Czekaj na rzut")
                        : t("Wyrzucono {dice}", { dice: state.dice })}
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
                    aria-label={t("Poddaj partię — {name}", {
                      name: state.seats[resignerSeat].name,
                    })}
                  >
                    <Flag size={12} aria-hidden="true" />
                     {t("Poddaj się")} </button>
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
                ? t("Gra przez Wi-Fi — partia nie zapisuje się lokalnie")
                : t("Łączenie przez Wi-Fi…")
              : saved
                ? t("Twoja partia zapisuje się automatycznie")
                : t("Zapis niedostępny w tej przeglądarce")}
          </span>
          <span>{t("Chińczyk: 52 pola, 4 pionki, pierwszy w domu wygrywa.")}</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label={t("Przebieg partii Chińczyka")}>
        <section className="score-section">
          <div className="aside-heading">
            <h2>{t("Przy stoliku")}</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>{t("GRACZ")}</span>
            <span>{t("DOM")}</span>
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
                      {!hotSeat && entry.seat === humanSeat && <span>  {t("to Ty")}</span>}
                    </strong>
                    <span className="warcaby-aside-meta">
                      <ColorChip color={entry.color} />
                      {!entry.active
                        ? t(" · poddany")
                        : entry.place !== null
                          ? t(" · {place}. miejsce", { place: entry.place })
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
               {t("Plansza")} <strong>15×15</strong>{t(", tor")} <strong>{t("52 pola")}</strong>{t(". Wygrywa pierwszy gracz z")}{" "}
              <strong>{t("4 pionkami w domu")}</strong>
              {state.endMode === "full" ? t(" (gra trwa do ukończenia wszystkich).") : "."}
            </span>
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
                  event.kind === "win" ||
                  event.kind === "draw" ||
                  event.kind === "capture"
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

        <section className="table-tip warcaby-tip chinczyk-tip">
          <span className="eyebrow">{t("JAK GRAĆ")}</span>
          <h3>{t("Rzuć szóstkę i wprowadź wszystkie pionki do domu.")}</h3>
          <p>
             {t("Pionek wychodzi z bazy tylko po 6. Na jednym polu może stać tylko jeden pionek — lądując na pionku przeciwnika, bijesz go do bazy (także na polu startowym). Po pełnym okrążeniu pionek wchodzi do domu tylko dokładnym rzutem na wolne miejsce.")} </p>
        </section>
      </aside>

      {resignArmed && state.phase === "playing" && (
        <Modal
          title={t("Poddaj partię?")}
          subtitle={t(
            "{name} ({color}) traci pionki — gra toczy się dalej między pozostałymi.",
            {
              name: state.seats[resignerSeat].name,
              color: tr(chinczykColorLabel(state.seats[resignerSeat].color)),
            },
          )}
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
               {t("Poddaję partię")} </button>
            <button
              type="button"
              className="button button-outline modal-primary"
              onClick={() => setResignArmed(false)}
            >
               {t("Wracam do gry")} </button>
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
                ? t("„Nowa gra” zaczyna kolejny wyścig tymi samymi graczami i kolorami.")
                : t("„Nowa gra” zaczyna nowy wyścig tymi samymi graczami i kolorami.")}
            </p>
          </div>
          <div className="kolko-modal-actions warcaby-modal-actions">
            <button
              ref={replayRef}
              type="button"
              className="button button-green modal-primary"
              onClick={onNewGame}
            >
               {t("Nowa gra")} <RotateCcw size={15} />
            </button>
            <button
              type="button"
              className="button button-outline modal-primary"
              onClick={onMenu ?? onNewGame}
            >
               {t("Menu")} <Settings2 size={15} />
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
