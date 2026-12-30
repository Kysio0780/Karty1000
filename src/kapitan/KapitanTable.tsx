import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  Anchor,
  Check,
  Crown,
  Flag,
  Hand,
  RotateCcw,
  Settings2,
  User,
  UsersRound,
} from "lucide-react";
import { type Difficulty } from "../game";
import Modal from "../components/Modal";
import { TableLayout } from "../components/TableLayout";
import { getAvatarForPlayer } from "../utils/avatars";
import { chooseKapitanAIAction } from "./ai";
import {
  kapitanAILevel,
  kapitanCanConfirm,
  kapitanCanRerollCargo,
  kapitanCanRoll,
  kapitanCargoSum,
  kapitanReducer,
  kapitanRoundsPlayed,
  kapitanSeatToMove,
  kapitanTotal,
  normalizeKapitanRounds,
  KAPITAN_AI_DELAY,
  KAPITAN_DICE,
  KAPITAN_MODAL_DELAY_MS,
  KAPITAN_QUALIFY_ORDER,
  KAPITAN_REDUCED_MODAL_DELAY_MS,
  type KapitanAction,
  type KapitanEvent,
  type KapitanGameState,
  type KapitanWinReason,
} from "./kapitan";
import { loadKapitanGame, saveKapitanGame } from "./storage";
import {
  diceFinalSrc,
  diceLoopSrc,
  dicePauseRemaining,
  diceRollSrc,
  prefersReducedMotion,
  useDicePreload,
  useDiceRollAnimation,
  type DiceStage,
} from "../components/DiceRoll";
import { t, tr } from "../i18n";

export interface KapitanSnapshotPlayer {
  name: string;
  total: number;
  seat: number;
  isHuman: boolean;
}

export interface KapitanSnapshotEvent {
  text: string;
  kind: string;
}

export interface KapitanSnapshot {
  players: KapitanSnapshotPlayer[];
  events: KapitanSnapshotEvent[];
}

const KEPT_META = [
  { label: "Kapitan", value: 6, Icon: Crown },
  { label: "Statek", value: 5, Icon: Anchor },
  { label: "Załoga", value: 4, Icon: User },
] as const;

/**
 * Ostatni rzut z dziennika silnika („… rzut N/3 — 1, 2, 3."). Potrzebny,
 * gdy silnik od razu zamknął turę (3. rzut) i wyzerował `dice`/`kept` —
 * wtedy stan nie niesie już ścianek, a klatka końcowa animacji ma pokazać
 * prawdziwy wynik rzutu. Wartości w zdarzeniu to kości niezakwalifikowane;
 * odłożone to prefiks [6] / [6,5] / [6,5,4].
 */
function parseKapitanRollEvent(
  events: KapitanEvent[],
): { dice: number[]; kept: number[] } | null {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.kind !== "roll") continue;
    const match = event.text.match(/ — (\d+(?:, \d+)*)\.$/);
    if (!match) return null;
    const dice = match[1].split(", ").map(Number);
    if (
      dice.length === 0 ||
      dice.length > KAPITAN_DICE ||
      dice.some((value) => !Number.isInteger(value) || value < 1 || value > 6)
    ) {
      return null;
    }
    const keptCount = KAPITAN_DICE - dice.length;
    if (keptCount > KAPITAN_QUALIFY_ORDER.length) return null;
    return {
      dice,
      kept: KAPITAN_QUALIFY_ORDER.slice(0, keptCount) as number[],
    };
  }
  return null;
}

function Scoreboard({
  state,
  seatToMove,
  humanSeat,
  humanSeats,
  hotSeat,
}: {
  state: KapitanGameState;
  seatToMove: number;
  humanSeat: number;
  humanSeats: number[];
  hotSeat: boolean;
}) {
  const totalRounds = normalizeKapitanRounds(state.totalRounds);
  const rounds = Math.max(
    totalRounds,
    kapitanRoundsPlayed(state),
    state.round > totalRounds ? state.round : 0,
  );
  const roundNumbers = Array.from({ length: rounds }, (_, index) => index + 1);
  return (
    <div
      className="kapitan-scoreboard"
      role="table"
      aria-label={t("Karta wyników Kapitana")}
    >
      <div className="kapitan-scoreboard-row is-header" role="row">
        <span className="kapitan-scoreboard-name" role="columnheader">
          {t("GRACZ")}
        </span>
        {roundNumbers.map((round) => (
          <span
            key={round}
            className={`kapitan-scoreboard-cell${
              round > totalRounds ? " is-extra" : ""
            }`}
            role="columnheader"
          >
            R{round}
          </span>
        ))}
        <span className="kapitan-scoreboard-cell is-total" role="columnheader">
          {t("SUMA")}
        </span>
      </div>
      {state.playerNames.slice(0, state.playerCount).map((name, seat) => {
        const row = state.scores[seat] ?? [];
        const isTurn = state.phase === "playing" && seatToMove === seat;
        const isWinner = state.phase === "gameOver" && state.winner === seat;
        const isHuman = isHumanPlayer(seat, humanSeat, humanSeats, hotSeat);
        return (
          <div
            key={seat}
            className={`kapitan-scoreboard-row${isTurn ? " is-turn" : ""}${
              isWinner ? " is-winner" : ""
            }${state.outSeats.includes(seat) ? " is-out" : ""}`}
            role="row"
          >
            <span className="kapitan-scoreboard-name" role="rowheader">
              <strong>{name}</strong>
              {isHuman && <span className="kapitan-you">{t("to Ty")}</span>}
            </span>
            {roundNumbers.map((round) => {
              const value = row[round - 1];
              return (
                <span
                  key={round}
                  className={`kapitan-scoreboard-cell${
                    round > totalRounds ? " is-extra" : ""
                  }`}
                  role="cell"
                >
                  {typeof value === "number" ? value : "—"}
                </span>
              );
            })}
            <span className="kapitan-scoreboard-cell is-total" role="cell">
              {kapitanTotal(state, seat)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Kto jest człowiekiem w tym widoku (lokalnie / link). */
function isHumanPlayer(
  seat: number,
  humanSeat: number,
  humanSeats: number[],
  hotSeat: boolean,
): boolean {
  return hotSeat ? humanSeats.includes(seat) : seat === humanSeat;
}

export default function KapitanTable({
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
  onSnapshot?: (snapshot: KapitanSnapshot) => void;
  link?: {
    state: KapitanGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    role: "host" | "guest";
    send: (action: KapitanAction) => void;
  };
  initialState?: KapitanGameState;
  initialHumanSeats?: number[];
}) {
  useDicePreload();
  const [localState, localDispatch] = useReducer(
    (previous: KapitanGameState, action: KapitanAction) =>
      kapitanReducer(previous, action),
    undefined,
    () => initialState ?? loadKapitanGame(playerName, difficulty),
  );
  const state = link ? link.state : localState;
  // Wspólna animacja kości (DiceRoll): pętla → roll_N → final_N.
  const diceAnim = useDiceRollAnimation(state.rollSeq);
  const humanSeats = link
    ? link.humanSeats
    : (initialHumanSeats ?? localState.humanSeats ?? [0]);
  const hotSeat = !link && humanSeats.length > 1;
  const humanSeat = link ? link.localSeat : (humanSeats[0] ?? 0);
  const dispatchAction = useCallback(
    (action: KapitanAction) => {
      if (link) link.send(action);
      else localDispatch(action);
    },
    [link],
  );

  const [saved, setSaved] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalShown, setModalShown] = useState<boolean>(
    () => state.phase === "gameOver",
  );
  const [resignArmed, setResignArmed] = useState(false);
  const noticeTimerRef = useRef<number | undefined>(undefined);
  const prevPhaseRef = useRef(state.phase);
  const prevRollSeqRef = useRef(state.rollSeq);
  // Liczba odłożonych kości po poprzednim stanie (do animacji nowych kości).
  const keptCountRef = useRef(state.kept.length);
  const fromKeptRef = useRef(0);
  // Ostatni rzut (ścianki wyniku): pokazywany także po zakończeniu animacji,
  // gdy silnik od razu zamknął turę (3. rzut) i wyzerował `dice`/`kept`.
  const lastRollRef = useRef<{ dice: number[]; kept: number[] }>({
    dice: [],
    kept: [],
  });
  // AI: znacznik klatki końcowej animacji ostatniego rzutu AI oraz numer
  // rollSeq, którego dotyczy w drodze akcja AI będąca rzutem (0 = brak).
  const lastAiRollEndRef = useRef(0);
  const aiRollPendingRef = useRef(0);
  const replayRef = useRef<HTMLButtonElement>(null);

  const online = !link || link.connected;
  const gameOver = state.phase === "gameOver";
  const playerCount = state.playerCount;
  const seatToMove = kapitanSeatToMove(state);
  const isLocalTurn =
    state.phase === "playing" &&
    (link ? seatToMove === humanSeat : humanSeats.includes(seatToMove));
  const isAiSeat = !humanSeats.includes(seatToMove);
  const canAct = isLocalTurn && online;
  const canRoll = canAct && kapitanCanRoll(state);
  const canConfirm = canAct && kapitanCanConfirm(state);
  const canReroll = canAct && kapitanCanRerollCargo(state);
  const cargoSum = kapitanCargoSum(state);
  const totalRounds = normalizeKapitanRounds(state.totalRounds);

  useEffect(() => {
    if (link) return;
    setSaved(saveKapitanGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase !== "gameOver");
  }, [state.phase, onProgressChange]);

  useEffect(() => {
    onSnapshot?.({
      players: state.playerNames.slice(0, state.playerCount).map((name, seat) => ({
        name,
        total: kapitanTotal(state, seat),
        seat,
        isHuman: link
          ? seat === humanSeat
          : humanSeats.includes(seat),
      })),
      events: state.events.slice(-8).reverse().map((event) => ({
        text: event.text,
        kind: event.kind,
      })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, humanSeat, onSnapshot]);

  useEffect(() => {
    setNotice(null);
    setResignArmed(false);
  }, [state.eventId, state.turn, state.phase, state.gameNumber]);

  // Nowa partia oraz wyjście z ekranu: zerują pauzę AI.
  useEffect(() => {
    lastAiRollEndRef.current = 0;
    aiRollPendingRef.current = 0;
  }, [state.gameNumber]);

  useEffect(
    () => () => {
      lastAiRollEndRef.current = 0;
      aiRollPendingRef.current = 0;
    },
    [],
  );

  // Nowy rzut (rollSeq wzrósł): zapamiętuje liczbę kości sprzed rzutu (dla
  // animacji nowo odłożonych), ścianki wyniku i — gdy rzucało AI — moment
  // klatki końcowej animacji. Efekt jest zadeklarowany po hooku animacji,
  // więc `endsAtRef` zdążył już ustawić się dla nowego rollSeq.
  useEffect(() => {
    if (prevRollSeqRef.current === state.rollSeq) return;
    prevRollSeqRef.current = state.rollSeq;
    if (state.rollSeq <= 0) {
      fromKeptRef.current = 0;
      lastRollRef.current = { dice: [], kept: [] };
      return;
    }
    fromKeptRef.current = keptCountRef.current;
    if (state.dice.length > 0) {
      lastRollRef.current = { dice: [...state.dice], kept: [...state.kept] };
    } else {
      // Silnik od razu zamknął turę (3. rzut) — wynik czytamy z dziennika.
      const parsed = parseKapitanRollEvent(state.events);
      if (parsed) lastRollRef.current = parsed;
    }
    if (aiRollPendingRef.current === state.rollSeq) {
      aiRollPendingRef.current = 0;
      lastAiRollEndRef.current = diceAnim.endsAtRef.current;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.rollSeq]);

  // Liczba odłożonych kości po bieżącym stanie (wartość sprzed następnego rzutu).
  useEffect(() => {
    keptCountRef.current = state.kept.length;
  });

  // Modal wyniku po zakończeniu partii.
  useEffect(() => {
    if (state.phase !== "gameOver") {
      prevPhaseRef.current = state.phase;
      setModalShown(false);
      return;
    }
    if (prevPhaseRef.current === "gameOver") return;
    prevPhaseRef.current = "gameOver";
    setModalShown(false);
    const base = prefersReducedMotion()
      ? KAPITAN_REDUCED_MODAL_DELAY_MS
      : KAPITAN_MODAL_DELAY_MS;
    // Jeśli partia skończyła się rzutem AI (np. jego 3. rzut w ostatniej
    // rundzie), modal nie zasłania wyniku: czeka do klatki końcowej + 2 s
    // jej widoczności. Gdy ostatnia akcja AI to CONFIRM (po pauzie) albo
    // partię kończy człowiek, znacznik jest już przeszły/zerowy — zostaje
    // dotychczasowe `base`.
    const delay = Math.max(base, dicePauseRemaining(lastAiRollEndRef.current));
    const timer = window.setTimeout(() => setModalShown(true), delay);
    return () => window.clearTimeout(timer);
  }, [state.phase]);

  useEffect(() => {
    if (!modalShown || state.phase !== "gameOver") return;
    const raf = window.requestAnimationFrame(() => replayRef.current?.focus());
    return () => window.cancelAnimationFrame(raf);
  }, [modalShown, state.phase, state.gameNumber]);

  // Offline: AI wykonuje swoje akcje po chwili (RNG w silniku). Po rzucie AI
  // następna akcja AI (kolejny rzut, REROLL_CARGO, CONFIRM, przejście na
  // następne AI) czeka co najmniej 2 s od klatki końcowej animacji rzutu.
  // Człowiek (także hotseat) nie dostaje tej pauzy.
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing") return;
    const seat = state.turn;
    if (humanSeats.includes(seat)) return;
    if (!kapitanCanRoll(state) && !kapitanCanConfirm(state)) return;
    const base = KAPITAN_AI_DELAY[speed] ?? KAPITAN_AI_DELAY.normal;
    const delay = Math.max(
      base,
      dicePauseRemaining(lastAiRollEndRef.current),
    );
    const timer = window.setTimeout(() => {
      const action = chooseKapitanAIAction(
        state,
        kapitanAILevel(state, seat),
        Math.random,
      );
      if (!action) return;
      if (action.type === "ROLL" || action.type === "REROLL_CARGO") {
        // Każdy rzut (ROLL i REROLL_CARGO) zwiększa rollSeq o 1.
        aiRollPendingRef.current = state.rollSeq + 1;
      }
      localDispatch(action);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeats]);

  useEffect(
    () => () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    },
    [],
  );

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = undefined;
    }, 2600);
  }, []);

  function handleRoll() {
    if (!canRoll) return;
    dispatchAction({ type: "ROLL", seat: seatToMove });
  }
  function handleReroll() {
    if (!canReroll) return;
    dispatchAction({ type: "REROLL_CARGO", seat: seatToMove });
  }
  function handleConfirm() {
    if (!canConfirm) return;
    if (state.kept.length < KAPITAN_QUALIFY_ORDER.length) {
      showNotice(t("Najpierw zdobądź komplet 6-5-4."));
      return;
    }
    dispatchAction({ type: "CONFIRM", seat: seatToMove });
  }

  const recentEvents = [...state.events].slice(-8).reverse();

  let statusText: string;
  if (notice) {
    statusText = notice;
  } else if (gameOver) {
    statusText =
      state.winner === null
        ? t("Koniec partii — remis")
        : t("Koniec partii — wygrywa {name}", {
            name: state.playerNames[state.winner] ?? "",
          });
  } else if (link && !online) {
    statusText = t("Łączenie przez Wi-Fi…");
  } else if (kapitanCanConfirm(state)) {
    const who = state.playerNames[seatToMove] ?? "";
    if (isLocalTurn) {
      statusText = t("Komplet 6-5-4! Zatwierdź ładunek ({points} pkt) albo przerzuć.", {
        points: cargoSum,
      });
    } else {
      statusText = t("Tura: {name}{ai} — komplet 6-5-4", {
        name: who,
        ai: isAiSeat ? t(" (AI myśli…)") : "",
      });
    }
  } else if (isLocalTurn) {
    statusText =
      state.rollsLeft === 3
        ? t("Twój ruch — rzuć 5 kośćmi")
        : t("Rzuć ponownie (zostało rzutów: {left})", {
            left: state.rollsLeft,
          });
  } else {
    statusText = t("Tura: {name}{ai}", {
      name: state.playerNames[seatToMove] ?? "",
      ai: isAiSeat ? t(" (AI myśli…)") : "",
    });
  }

  const humanStatus = gameOver
    ? t("Koniec gry")
    : isLocalTurn
      ? t("Twój ruch")
      : hotSeat
        ? t("Ruch: {name}", { name: state.playerNames[seatToMove] ?? "" })
        : t("Ruch przeciwnika");

  const resignerSeat = link ? humanSeat : hotSeat ? seatToMove : 0;
  const showResignButton = state.phase === "playing" && online && isLocalTurn;

  const winnerSeat = state.winner;
  const rowOrder = state.playerNames
    .slice(0, playerCount)
    .map((name, seat) => ({ name, seat, total: kapitanTotal(state, seat) }))
    .sort((a, b) => {
      if (a.seat === winnerSeat) return -1;
      if (b.seat === winnerSeat) return 1;
      if (b.total !== a.total) return b.total - a.total;
      return a.seat - b.seat;
    });

  function winReasonLabel(reason: KapitanWinReason | null): string {
    switch (reason) {
      case "score":
        return "najwyższa suma punktów";
      case "tiebreak":
        return "wygrana po dogrywce";
      case "resigned":
        return "przeciwnik poddał partię";
      case "abandoned":
        return "przeciwnik opuścił grę";
      case "draw":
        return "brak graczy";
      default:
        return "";
    }
  }

  let resultTitle = t("Remis");
  let resultSubtitle = "";
  if (gameOver) {
    if (winnerSeat !== null) {
      const winnerName = state.playerNames[winnerSeat] ?? "";
      resultTitle =
        hotSeat || link
          ? t("Wygrywa {name}", { name: winnerName })
          : winnerSeat === humanSeat
            ? t("Wygrana")
            : t("Przegrana");
      resultSubtitle = t("{name} — {total} pkt ({reason}).", {
        name: winnerName,
        total: kapitanTotal(state, winnerSeat),
        reason: tr(winReasonLabel(state.winReason)),
      });
    } else {
      resultSubtitle = tr(winReasonLabel(state.winReason));
    }
  }

  // ── Kości ─────────────────────────────────────────────────────────────
  const animating = diceAnim.animating;
  const stage: DiceStage = animating ? diceAnim.stage : "final";
  const hasLiveDice = state.dice.length > 0;
  // Gdy silnik od razu zamknął turę i wyzerował kości, na stole zostaje
  // ostatni rzut (prawdziwe ścianki z dziennika) — także po zakończeniu
  // animacji, aż ktoś rzuci ponownie. Dzięki temu klatka końcowa rzutu AI
  // jest widoczna przez całą pauzę AI.
  const showLastRoll =
    !hasLiveDice && state.rollSeq > 0 && lastRollRef.current.dice.length > 0;
  const kept = showLastRoll ? lastRollRef.current.kept : state.kept;
  const shownDice = hasLiveDice
    ? state.dice
    : showLastRoll
      ? lastRollRef.current.dice
      : [];
  const activeDice: Array<number | null> =
    shownDice.length > 0
      ? shownDice
      : Array.from({ length: KAPITAN_DICE - kept.length }, () => null);

  // ── Przeciwnicy wg kolejności stołu (decyzja Lead) ────────────────────
  const opponentOrder = useMemo(() => {
    if (playerCount === 2) return [(humanSeat + 1) % 2];
    if (playerCount === 3)
      return [(humanSeat + 1) % 3, (humanSeat + 2) % 3];
    return [
      (humanSeat + 2) % 4,
      (humanSeat + 1) % 4,
      (humanSeat + 3) % 4,
    ];
  }, [playerCount, humanSeat]);
  const opponents = opponentOrder.map((seat) => {
    const ai = !humanSeats.includes(seat);
    const active = state.phase === "playing" && seatToMove === seat;
    return {
      seat: seat as 1 | 2 | 3,
      name: state.playerNames[seat] ?? "",
      cards: 0,
      type: (ai ? "ai" : link ? "remote" : "human") as
        | "ai"
        | "human"
        | "remote",
      difficulty: ai ? kapitanAILevel(state, seat) : undefined,
      active,
      status: active && ai ? ("thinking" as const) : null,
      avatar: getAvatarForPlayer(state.playerNames[seat] ?? ""),
      extra: (
        <span className="kapitan-opponent-total">
          {kapitanTotal(state, seat)} {t("pkt")}
        </span>
      ),
      variant: "standard" as const,
      disconnected: link && !ai ? !link.connected : false,
      showCards: false,
    };
  });

  // Punkty gracza, którego jest tura (także w hotseat, gdzie humanSeat
  // może być innym miejscem niż seatToMove). Żywy wynik = dotychczasowa
  // suma + bieżący ładunek, gdy komplet 6-5-4 jest już odłożony.
  const hudTotal = kapitanTotal(state, seatToMove);
  const hudLiveCargo =
    state.phase === "playing" &&
    state.kept.length === KAPITAN_QUALIFY_ORDER.length
      ? kapitanCargoSum(state)
      : 0;
  const hudLiveTotal = hudTotal + hudLiveCargo;
  const ownSeat = hotSeat ? seatToMove : humanSeat;
  const ownPoints = kapitanTotal(state, ownSeat);
  const ownActive =
    state.phase === "playing" &&
    (hotSeat ? humanSeats.includes(seatToMove) : seatToMove === humanSeat);

  const statusLine = (
    <span className="warcaby-hud-status kapitan-hud" aria-hidden="true">
      <span className="kapitan-hud-item">
        {t("Runda:")} <strong>{state.round}</strong>
      </span>
      <span className="kapitan-hud-sep">·</span>
      <span className="kapitan-hud-item">
        {t("Tura:")} <strong>{state.playerNames[seatToMove] ?? "—"}</strong>
      </span>
      <span className="kapitan-hud-sep">·</span>
      <span className="kapitan-hud-item kapitan-hud-points">
        {t("Punkty:")} <strong>{state.playerNames[seatToMove] ?? "—"}</strong>{" "}
        {hudTotal} {t("pkt")}
        {hudLiveCargo > 0 && (
          <span className="kapitan-hud-live">
            {" "}
            +{hudLiveCargo} = {hudLiveTotal} {t("pkt")}
          </span>
        )}
      </span>
    </span>
  );

  return (
    <div className="game-layout warcaby-layout kapitan-layout">
      <section className="play-column" aria-label={t("Stół do gry w Kapitana")}>
        <div className="section-heading warcaby-heading">
          <h2 className="sr-only">{t("Twój stolik — Kapitan")}</h2>
          <span className="round-number">
            {t("Partia")} {String(state.gameNumber).padStart(2, "0")}
          </span>
        </div>

        <TableLayout
          playerCount={playerCount}
          humanSeat={humanSeat}
          opponents={opponents}
          status={statusLine}
          bottomLeftLabel={t("5 KOŚCI · 3 RZUTY")}
          tableClassName="warcaby-table kapitan-table"
          center={
            <div className="warcaby-center kapitan-center">
              <div className="kapitan-table-area">
                <div
                  className={`kapitan-dice-row${
                    animating && stage !== "loop" ? " is-rolling" : ""
                  }`}
                  role="group"
                  aria-label={t("Kości Kapitana")}
                >
                  {kept.map((value, index) => {
                    const meta = KEPT_META[index];
                    const Icon = meta.Icon;
                    const isNew = animating && index >= fromKeptRef.current;
                    const dieStage: DiceStage = isNew ? stage : "final";
                    return (
                      <div
                        key={`kept-${index}`}
                        className={`kapitan-die is-kept is-${index}`}
                      >
                        <span className="kapitan-die-role">
                          <Icon size={13} aria-hidden="true" />
                          {t(meta.label)}
                        </span>
                        <div className="kapitan-die-frame">
                          {dieStage === "loop" ? (
                            <img
                              className="kapitan-die-img is-loop"
                              src={diceLoopSrc()}
                              alt=""
                              draggable={false}
                              style={{
                                animationDelay: `${Math.min(332, index * 83)}ms`,
                              }}
                            />
                          ) : dieStage === "roll" ? (
                            <img
                              className="kapitan-die-img"
                              src={diceRollSrc(value)}
                              alt=""
                              draggable={false}
                            />
                          ) : (
                            <img
                              className="kapitan-die-img"
                              src={diceFinalSrc(value)}
                              alt={t("{role}: {value}", {
                                role: t(meta.label),
                                value,
                              })}
                              draggable={false}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {activeDice.map((value, index) => {
                    const slotIndex = kept.length + index;
                    const dieStage: DiceStage =
                      value === null ? "final" : animating ? stage : "final";
                    const stagger = Math.min(332, index * 83);
                    return (
                      <div
                        key={`active-${slotIndex}`}
                        className={`kapitan-die${
                          value === null ? " is-idle" : " is-cargo"
                        }`}
                      >
                        <span className="kapitan-die-role is-cargo-role">
                          {t("Ładunek")}
                        </span>
                        <div
                          className="kapitan-die-frame"
                          style={{ transitionDelay: `${stagger}ms` }}
                        >
                          {value === null ? (
                            <span className="kapitan-die-empty" aria-hidden="true">
                              ?
                            </span>
                          ) : dieStage === "loop" ? (
                            <img
                              key={`loop-${state.rollSeq}-${index}`}
                              className="kapitan-die-img is-loop"
                              src={diceLoopSrc()}
                              alt=""
                              draggable={false}
                              style={{ animationDelay: `${stagger}ms` }}
                            />
                          ) : dieStage === "roll" ? (
                            <img
                              key={`roll-${state.rollSeq}-${index}`}
                              className="kapitan-die-img"
                              src={diceRollSrc(value)}
                              alt=""
                              draggable={false}
                              style={{ animationDelay: `${stagger}ms` }}
                            />
                          ) : (
                            <img
                              key={`final-${state.rollSeq}-${index}`}
                              className="kapitan-die-img"
                              src={diceFinalSrc(value)}
                              alt={t("Kość: {value}", { value })}
                              draggable={false}
                              style={{ animationDelay: `${stagger}ms` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="kapitan-controls" role="group" aria-label={t("Panel tury")}>
                  {state.kept.length < KAPITAN_QUALIFY_ORDER.length ? (
                    <button
                      type="button"
                      className="button button-green kapitan-btn kapitan-btn-roll"
                      onClick={handleRoll}
                      disabled={!canRoll}
                    >
                      {t("Rzuć kośćmi (Zostało: {left})", {
                        left: Math.max(0, state.rollsLeft),
                      })}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="button button-green kapitan-btn kapitan-btn-confirm"
                        onClick={handleConfirm}
                        disabled={!canConfirm}
                      >
                        {t("Zatwierdź ładunek ({points} pkt)", {
                          points: cargoSum,
                        })}
                      </button>
                      <button
                        type="button"
                        className="button button-outline kapitan-btn kapitan-btn-reroll"
                        onClick={handleReroll}
                        disabled={!canReroll}
                      >
                        {t("Przerzuć ładunek")}
                      </button>
                    </>
                  )}
                </div>

                <div className="kapitan-cargo-info" aria-live="polite">
                  {state.kept.length === KAPITAN_QUALIFY_ORDER.length ? (
                    <span>
                      {t("Ładunek: {points} pkt", { points: cargoSum })}
                    </span>
                  ) : (
                    <span>
                      {t("Brakuje: {missing}", {
                        missing: KEPT_META.slice(state.kept.length)
                          .map((meta) => `${t(meta.label)} (${meta.value})`)
                          .join(", "),
                      })}
                    </span>
                  )}
                </div>
              </div>

              <div className="warcaby-status-row kapitan-status-row">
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
                      name: state.playerNames[resignerSeat] ?? "",
                    })}
                  >
                    <Flag size={12} aria-hidden="true" />
                    {t("Poddaj się")}
                  </button>
                )}
              </div>
            </div>
          }
          hand={null}
          humanSeatNode={
            <div
              className={`human-seat warcaby-human-seat kapitan-human-seat${
                ownActive ? " is-active-seat" : ""
              }`}
            >
              <span className="avatar avatar-0 avatar-small">
                <Hand size={17} strokeWidth={1.5} />
              </span>
              <strong>{state.playerNames[ownSeat] ?? playerName}</strong>
              <span className="kapitan-opponent-total kapitan-self-total">
                {ownPoints} {t("pkt")}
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
          <span>
            {t("Kapitan: 5 kości, 3 rzuty, liczba rund: {rounds} — wygrywa najwyższa suma ładunku.", {
              rounds: totalRounds,
            })}
          </span>
        </footer>
      </section>

      <aside className="game-aside kapitan-aside" aria-label={t("Przebieg partii Kapitana")}>
        <section className="score-section kapitan-score-section">
          <div className="aside-heading">
            <h2>{t("Karta wyników")}</h2>
            <UsersRound size={16} />
          </div>
          <Scoreboard
            state={state}
            seatToMove={seatToMove}
            humanSeat={humanSeat}
            humanSeats={humanSeats}
            hotSeat={hotSeat}
          />
          <div className="score-goal">
            <span>
              {t("Liczba rund: {rounds} po 1 turze każdego gracza. Wygrywa najwyższa SUMA punktów Ładunku.", {
                rounds: totalRounds,
              })}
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
                  event.kind === "tiebreak"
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

        <section className="table-tip warcaby-tip kapitan-tip">
          <span className="eyebrow">{t("JAK GRAĆ")}</span>
          <h3>{t("Zbierz Kapitan (6), Statek (5) i Załogę (4), potem ustaw ładunek.")}</h3>
          <p>
            {t("Masz 3 rzuty na turę. Kwalifikujesz kości w kolejności 6 → 5 → 4; pozostałe dwie tworzą Ładunek. Możesz zatwierdzić sumę albo przerzucić obie kości ładunku, jeśli zostały Ci rzuty. Brak kompletu po 3 rzutach to 0 pkt.")}
          </p>
        </section>
      </aside>

      {resignArmed && state.phase === "playing" && (
        <Modal
          title={t("Poddaj partię?")}
          subtitle={t("Partia zakończy się walkowerem — wygrywa przeciwnik.")}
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
              {t("Poddaję partię")}
            </button>
            <button
              type="button"
              className="button button-outline modal-primary"
              onClick={() => setResignArmed(false)}
            >
              {t("Wracam do gry")}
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
          <div className="kolko-result warcaby-result kapitan-result">
            {rowOrder.map((entry) => (
              <div
                className={`kolko-result-row warcaby-result-row${
                  winnerSeat === entry.seat ? " is-winner" : ""
                }`}
                key={entry.seat}
              >
                <span className="kolko-result-side">
                  <strong>{entry.name}</strong>
                </span>
                <span className="warcaby-result-stats">
                  {entry.total} {t("pkt")}
                </span>
              </div>
            ))}
            <p className="kolko-result-note">
              {t("„Nowa gra” zaczyna nową partię tymi samymi graczami.")}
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
