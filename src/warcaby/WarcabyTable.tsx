import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { Check, Flag, Hand, RotateCcw, Settings2, UsersRound } from "lucide-react";
import { type AIDifficulty, type Difficulty } from "../game";
import Modal from "../components/Modal";
import { TableLayout } from "../components/TableLayout";
import { getAvatarForPlayer } from "../utils/avatars";
import { chooseWarcabyAIAction } from "./ai";
import {
  generateLegalMoves,
  warcabyAILevel,
  WARCABY_AI_DELAY,
  WARCABY_CELLS,
  WARCABY_MODAL_DELAY_MS,
  WARCABY_REDUCED_MODAL_DELAY_MS,
  warcabyColorForSeat,
  warcabyColorLabel,
  warcabyColOf,
  warcabyCountPieces,
  warcabyIndex,
  warcabyIsPlayable,
  warcabyMoveIsCapture,
  warcabyPieceLabel,
  warcabyReducer,
  warcabyRowOf,
  warcabySquareName,
  warcabyWinReasonText,
  type WarcabyAction,
  type WarcabyGameState,
  type WarcabyMove,
  type WarcabyPiece,
  type WarcabySeat,
} from "./warcaby";
import { loadWarcabyGame, saveWarcabyGame } from "./storage";
import { t, tr } from "../i18n";


function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function samePath(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function pathStartsWith(path: number[], prefix: number[]): boolean {
  return (
    path.length >= prefix.length &&
    prefix.every((value, index) => path[index] === value)
  );
}

export interface WarcabySnapshotPlayer {
  name: string;
  color: "white" | "black";
  pieces: number;
  kings: number;
  isHuman: boolean;
}

export interface WarcabySnapshotEvent {
  text: string;
  kind: string;
}

export interface WarcabySnapshot {
  players: WarcabySnapshotPlayer[];
  events: WarcabySnapshotEvent[];
}

interface MoveFx {
  key: number;
  move: WarcabyMove;
  capturedPieces: Array<{ cell: number; piece: WarcabyPiece }>;
}

function PieceDisc({ king }: { king: boolean }) {
  return (
    <span className="warcaby-piece-disc">
      {king && (
        <svg
          className="warcaby-crown"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M3 8.2l4.6 4L12 5.2l4.4 7 4.6-4-1.9 10.2H4.9L3 8.2zm2.2 7.2h13.6v1.4H5.2v-1.4z" />
        </svg>
      )}
    </span>
  );
}

function ColorChip({ color }: { color: "white" | "black" }) {
  return (
    <span className={`warcaby-color-chip is-${color}`}>
      <span className="warcaby-mini-piece" aria-hidden="true" />
      {color === "white" ? t("białe") : t("czarne")}
    </span>
  );
}

export default function WarcabyTable({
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
  onSnapshot?: (snapshot: WarcabySnapshot) => void;
  link?: {
    state: WarcabyGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    send: (action: WarcabyAction) => void;
  };
  initialState?: WarcabyGameState;
  initialHumanSeats?: number[];
}) {
  const [localState, localDispatch] = useReducer(
    (previous: WarcabyGameState, action: WarcabyAction) =>
      warcabyReducer(previous, action),
    undefined,
    () => initialState ?? loadWarcabyGame(playerName, difficulty),
  );
  const state = link ? link.state : localState;
  const humanSeats = link
    ? link.humanSeats
    : (initialHumanSeats ?? localState.humanSeats ?? [0]);
  const hotSeat = !link && humanSeats.length > 1;
  const humanSeat = link ? link.localSeat : (humanSeats[0] ?? 0);
  const opponentSeat = humanSeat === 0 ? 1 : 0;
  const dispatchAction = useCallback(
    (action: WarcabyAction) => {
      if (link) link.send(action);
      else localDispatch(action);
    },
    [link],
  );

  const [saved, setSaved] = useState(true);
  const [selected, setSelected] = useState<{
    from: number;
    prefix: number[];
  } | null>(null);
  const [focusedCell, setFocusedCell] = useState<number>(() => {
    const board = (initialState ?? state).board;
    const turn = (initialState ?? state).turn;
    const first = board.findIndex(
      (piece, index) =>
        !!piece && piece.seat === turn && warcabyIsPlayable(index),
    );
    return first >= 0 ? first : 0;
  });
  const [animating, setAnimating] = useState(false);
  const [nudge, setNudge] = useState(false);
  const [moveFx, setMoveFx] = useState<MoveFx | null>(null);
  const [modalShown, setModalShown] = useState<boolean>(
    () => state.phase === "gameOver",
  );
  const [resignArmed, setResignArmed] = useState(false);
  const cellButtonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const animTimerRef = useRef<number | undefined>(undefined);
  const nudgeTimerRef = useRef<number | undefined>(undefined);
  const prevBoardRef = useRef(state.board);
  const lastSeenMoveRef = useRef<WarcabyMove | null>(state.lastMove);
  const prevPhaseRef = useRef(state.phase);
  const replayRef = useRef<HTMLButtonElement>(null);

  const online = !link || link.connected;
  const gameOver = state.phase === "gameOver";
  const draw = gameOver && state.winner === null;
  const activeSeatIsHuman =
    state.phase === "playing" &&
    (link ? state.turn === humanSeat : humanSeats.includes(state.turn));
  const myTurn = activeSeatIsHuman && online;
  const localTurn =
    state.phase === "playing" && state.turn === humanSeat && online;
  const canInteract = myTurn && !animating;
  const opponentIsAi = link ? !humanSeats.includes(opponentSeat) : !hotSeat;
  const opponentAiLevel: AIDifficulty | undefined = opponentIsAi
    ? warcabyAILevel(state, opponentSeat)
    : undefined;
  const humanColor = warcabyColorForSeat(state, humanSeat);
  const opponentColor = warcabyColorForSeat(state, opponentSeat);

  const legalMoves = useMemo(
    () =>
      state.phase === "playing"
        ? generateLegalMoves(state.board, state.turn, state.whiteSeat)
        : [],
    [state.phase, state.board, state.turn, state.whiteSeat],
  );
  const sources = useMemo(
    () => new Set(legalMoves.map((move) => move.from)),
    [legalMoves],
  );
  const captureSources = useMemo(
    () =>
      new Set(
        legalMoves
          .filter((move) => warcabyMoveIsCapture(move))
          .map((move) => move.from),
      ),
    [legalMoves],
  );
  const forcedCapture =
    legalMoves.length > 0 &&
    legalMoves.every((move) => warcabyMoveIsCapture(move));

  const activeMoves = useMemo(() => {
    if (!selected) return [];
    return legalMoves.filter((move) => pathStartsWith(move.path, selected.prefix));
  }, [legalMoves, selected]);

  const targetMap = useMemo(() => {
    const map = new Map<number, { capture: boolean }>();
    if (!selected) return map;
    for (const move of activeMoves) {
      if (move.path.length > selected.prefix.length) {
        const next = move.path[selected.prefix.length];
        if (!map.has(next)) {
          map.set(next, { capture: warcabyMoveIsCapture(move) });
        }
      }
    }
    return map;
  }, [activeMoves, selected]);

  useEffect(() => {
    if (link) return;
    setSaved(saveWarcabyGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase !== "gameOver");
  }, [state.phase, onProgressChange]);

  useEffect(() => {
    onSnapshot?.({
      players: state.playerNames.map((name, seat) => {
        const counts = warcabyCountPieces(state.board, seat);
        return {
          name,
          color: warcabyColorForSeat(state, seat),
          pieces: counts.pieces,
          kings: counts.kings,
          isHuman: link ? seat === humanSeat : humanSeats.includes(seat),
        };
      }),
      events: state.log.slice(-6).reverse().map((event) => ({
        text: event.text,
        kind: event.kind,
      })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, humanSeat, onSnapshot]);

  // Nowy ruch w zapisie/zdarzeniu czyści wybór piona (także po ruchu AI).
  useEffect(() => {
    setSelected(null);
    setResignArmed(false);
  }, [state.eventId, state.turn, state.phase, state.gameNumber]);

  // Modal wyniku: ~800 ms po ostatnim ruchu (reduced-motion ~300 ms);
  // odtworzony zapis z fazy gameOver pokazuje modal od razu.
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
      ? WARCABY_REDUCED_MODAL_DELAY_MS
      : WARCABY_MODAL_DELAY_MS;
    const timer = window.setTimeout(() => setModalShown(true), delay);
    return () => window.clearTimeout(timer);
  }, [state.phase]);

  // Fokus początkowy w oknie wyniku na „Zagraj ponownie" (SPEC 28).
  useEffect(() => {
    if (!modalShown || state.phase !== "gameOver") return;
    const raf = window.requestAnimationFrame(() => replayRef.current?.focus());
    return () => window.cancelAnimationFrame(raf);
  }, [modalShown, state.phase, state.gameNumber]);

  // Animacja ruchu i znikania zbitych bierek (pomijana przy reduced-motion).
  useEffect(() => {
    const previousBoard = prevBoardRef.current;
    prevBoardRef.current = state.board;
    const lm = state.lastMove;
    if (!lm) {
      lastSeenMoveRef.current = null;
      setMoveFx(null);
      return;
    }
    if (lastSeenMoveRef.current === lm) return;
    lastSeenMoveRef.current = lm;
    if (prefersReducedMotion()) {
      setMoveFx(null);
      return;
    }
    const capturedPieces = lm.captured
      .map((cell) => ({ cell, piece: previousBoard[cell] }))
      .filter(
        (entry): entry is { cell: number; piece: WarcabyPiece } =>
          !!entry.piece,
      );
    setMoveFx({ key: state.eventId, move: lm, capturedPieces });
  }, [state.lastMove, state.board, state.eventId]);

  useEffect(() => {
    if (!moveFx) return;
    const timer = window.setTimeout(() => setMoveFx(null), 260);
    return () => window.clearTimeout(timer);
  }, [moveFx]);

  useEffect(
    () => () => {
      if (animTimerRef.current) window.clearTimeout(animTimerRef.current);
      if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
    },
    [],
  );

  // Offline: AI gra po przerwie na odczyt ruchu człowieka (także gdy w rewanżu
  // AI gra białymi i zaczyna). SPEC 25: w Hot Seat pętla AI jest wyłączona.
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing" || humanSeats.includes(state.turn)) return;
    const seat = state.turn;
    const level = warcabyAILevel(state, seat);
    const delay = WARCABY_AI_DELAY[speed] ?? WARCABY_AI_DELAY.normal;
    const timer = window.setTimeout(() => {
      const action = chooseWarcabyAIAction(state, level, Math.random);
      if (action) localDispatch(action);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeats]);

  const lockBriefly = useCallback(() => {
    if (prefersReducedMotion()) return;
    setAnimating(true);
    if (animTimerRef.current) window.clearTimeout(animTimerRef.current);
    animTimerRef.current = window.setTimeout(() => {
      setAnimating(false);
      animTimerRef.current = undefined;
    }, 230);
  }, []);

  const triggerNudge = useCallback(() => {
    if (prefersReducedMotion()) return;
    setNudge(true);
    if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
    nudgeTimerRef.current = window.setTimeout(() => {
      setNudge(false);
      nudgeTimerRef.current = undefined;
    }, 420);
  }, []);

  const playMove = useCallback(
    (move: WarcabyMove) => {
      setSelected(null);
      lockBriefly();
      dispatchAction({
        type: "MOVE",
        seat: state.turn,
        from: move.from,
        to: move.to,
        path: [...move.path],
      });
    },
    [dispatchAction, lockBriefly, state.turn],
  );

  function handleCellClick(index: number) {
    if (!canInteract) return;
    const piece = state.board[index];
    const ownWithMove =
      !!piece && piece.seat === state.turn && sources.has(index);
    if (selected) {
      const target = targetMap.get(index);
      if (target) {
        const newPrefix = [...selected.prefix, index];
        const complete = activeMoves.find((move) =>
          samePath(move.path, newPrefix),
        );
        if (complete) {
          playMove(complete);
        } else {
          setSelected({ from: selected.from, prefix: newPrefix });
        }
        return;
      }
      if (ownWithMove) {
        if (selected.from === index && selected.prefix.length === 1) {
          setSelected(null);
          return;
        }
        setSelected({ from: index, prefix: [index] });
        return;
      }
      setSelected(null);
      if (piece && piece.seat === state.turn) triggerNudge();
      return;
    }
    if (ownWithMove) {
      setSelected({ from: index, prefix: [index] });
      return;
    }
    if (piece && piece.seat === state.turn) triggerNudge();
  }

  function handleBoardKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      if (selected) {
        event.preventDefault();
        setSelected(null);
      }
      return;
    }
    const deltas: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    const row = warcabyRowOf(focusedCell);
    const col = warcabyColOf(focusedCell);
    const next = warcabyIndex(
      Math.min(7, Math.max(0, row + delta[0])),
      Math.min(7, Math.max(0, col + delta[1])),
    );
    setFocusedCell(next);
    cellButtonsRef.current[next]?.focus();
  }

  const recentEvents = [...state.log].slice(-8).reverse();
  const turnColorLabel = tr(
    warcabyColorLabel(warcabyColorForSeat(state, state.turn)),
  );

  let statusText: string;
  if (gameOver) {
    statusText = draw
      ? t("Koniec partii — remis")
      : t("Koniec partii — wygrywa {name} ({color})", {
          name: state.playerNames[state.winner!],
          color: tr(warcabyColorLabel(warcabyColorForSeat(state, state.winner!))),
        });
  } else if (link && !online) {
    statusText = t("Łączenie przez Wi-Fi…");
  } else if (myTurn) {
    const who = hotSeat
      ? `${state.playerNames[state.turn]} (${turnColorLabel})`
      : t("Twój ruch");
    if (selected && selected.prefix.length > 1) {
      statusText = t("Kontynuuj bicie — {who}", { who });
    } else if (forcedCapture) {
      statusText = hotSeat
        ? t("Bicie obowiązkowe — {name}", {
            name: state.playerNames[state.turn],
          })
        : t("Bicie obowiązkowe — wybierz pion");
    } else {
      statusText = hotSeat
        ? t("Ruch: {name} ({color})", {
            name: state.playerNames[state.turn],
            color: turnColorLabel,
          })
        : t("Twój ruch");
    }
  } else {
    statusText = opponentIsAi
      ? t("AI myśli…")
      : t("Ruch przeciwnika ({name})", {
          name: state.playerNames[state.turn],
        });
  }

  const humanStatus = gameOver
    ? t("Koniec gry")
    : localTurn
      ? t("Twój ruch")
      : hotSeat
        ? t("Ruch: {name}", { name: state.playerNames[state.turn] })
        : t("Ruch przeciwnika");

  const resignerSeat: WarcabySeat = (link
    ? humanSeat
    : hotSeat
      ? state.turn
      : 0) as WarcabySeat;
  const showResignButton = state.phase === "playing" && online;

  const winnerSeat = state.winner;
  const rowOrder =
    winnerSeat !== null ? [winnerSeat, 1 - winnerSeat] : ([0, 1] as number[]);

  let resultTitle = t("Remis");
  let resultSubtitle = "";
  if (gameOver) {
    if (winnerSeat !== null) {
      const color = tr(warcabyColorLabel(warcabyColorForSeat(state, winnerSeat)));
      const reason = tr(warcabyWinReasonText(state.winReason));
      if (hotSeat)
        resultTitle = t("Wygrywa {name}", { name: state.playerNames[winnerSeat] });
      else resultTitle = winnerSeat === humanSeat ? t("Wygrana") : t("Przegrana");
      if (
        state.winReason === "resigned" ||
        state.winReason === "abandoned"
      ) {
        // FIX UI: po własnym poddaniu „przeciwnik poddał partię” myliło
        // poddającego się — wskazujemy, kto faktycznie kończy partię.
        const loserSeat = (1 - winnerSeat) as WarcabySeat;
        const loserColor = tr(
          warcabyColorLabel(warcabyColorForSeat(state, loserSeat)),
        );
        const verb =
          state.winReason === "resigned" ? t("poddaje partię") : t("opuszcza grę");
        resultSubtitle = t("{loser} ({loserColor}) {verb} — wygrywa {winner} ({color}).", {
          loser: state.playerNames[loserSeat],
          loserColor,
          verb,
          winner: state.playerNames[winnerSeat],
          color,
        });
      } else {
        resultSubtitle = t("{name} ({color}) — {reason}.", {
          name: state.playerNames[winnerSeat],
          color,
          reason,
        });
      }
    } else {
      resultSubtitle = `${tr(warcabyWinReasonText(state.winReason))}.`;
    }
  }

  const selectedPrefixLast =
    selected && selected.prefix.length > 1
      ? selected.prefix[selected.prefix.length - 1]
      : null;
  const lastMove = state.lastMove;
  const movingKey = moveFx ? `${moveFx.key}:${moveFx.move.to}` : "";

  const statusLine = (
    <span className="warcaby-hud-status" aria-hidden="true">
      {statusText}
    </span>
  );

  const pieceNodes: ReactNode[] = [];
  for (let index = 0; index < WARCABY_CELLS; index += 1) {
    const piece = state.board[index];
    if (!piece) continue;
    const row = warcabyRowOf(index);
    const col = warcabyColOf(index);
    const displayWhite = piece.seat === state.whiteSeat;
    const key = `${state.eventId}:${index}`;
    const isMoving =
      !!moveFx &&
      !!lastMove &&
      lastMove.to === index &&
      movingKey === `${state.eventId}:${index}`;
    const isSelectedPiece = !!selected && selected.from === index;
    const isMustCapture =
      canInteract && captureSources.has(index) && piece.seat === state.turn;
    const isPromotedNow = isMoving && !!moveFx?.move.promoted;
    const pieceStyle: Record<string, number | string> = {
      "--col": col,
      "--row": row,
    };
    if (isMoving && moveFx) {
      pieceStyle["--dx"] = warcabyColOf(moveFx.move.from) - col;
      pieceStyle["--dy"] = warcabyRowOf(moveFx.move.from) - row;
    }
    pieceNodes.push(
      <span
        key={key}
        className={[
          "warcaby-piece",
          displayWhite ? "is-white" : "is-black",
          piece.king ? "is-king" : "",
          isMoving ? "is-moving" : "",
          isSelectedPiece ? "is-selected" : "",
          isMustCapture ? "is-must-capture" : "",
          isPromotedNow ? "is-promoted" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        style={pieceStyle as CSSProperties}
        aria-hidden="true"
      >
        <PieceDisc king={piece.king} />
      </span>,
    );
  }

  return (
    <div className="game-layout warcaby-layout">
      <section className="play-column" aria-label={t("Stół do gry w Warcaby")}>
        <div className="section-heading warcaby-heading">
          <h2 className="sr-only">{t("Twój stolik — Warcaby")}</h2>
          <span className="round-number">
             {t("Partia")} {String(state.gameNumber).padStart(2, "0")}
          </span>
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
              difficulty: opponentAiLevel,
              active: state.phase === "playing" && state.turn === opponentSeat,
              status:
                state.phase === "playing" && state.turn === opponentSeat
                  ? "playing"
                  : null,
              avatar: getAvatarForPlayer(state.playerNames[opponentSeat]),
              extra: <ColorChip color={opponentColor} />,
              variant: "standard" as const,
              disconnected: link && !opponentIsAi ? !link.connected : false,
              showCards: false,
            },
          ]}
          status={statusLine}
          bottomLeftLabel={t("PLANSZA 8 × 8")}
          tableClassName="warcaby-table"
          center={
            <div className="warcaby-center">
              <div className="warcaby-board-frame">
                <div
                  className={`warcaby-board${
                    gameOver ? " is-over" : ""
                  }${nudge ? " is-nudge" : ""}`}
                  role="grid"
                  aria-label={t("Plansza Warcabów — 8 na 8")}
                  onKeyDown={handleBoardKeyDown}
                >
                  {Array.from({ length: WARCABY_CELLS }, (_, index) => {
                    const row = warcabyRowOf(index);
                    const col = warcabyColOf(index);
                    const playable = warcabyIsPlayable(index);
                    const piece = state.board[index];
                    const target = targetMap.get(index);
                    const isSelectedCell =
                      !!selected && selected.from === index;
                    const isChainCurrent = selectedPrefixLast === index;
                    const isMustCaptureCell =
                      canInteract &&
                      !!piece &&
                      piece.seat === state.turn &&
                      captureSources.has(index);
                    const isMovableCell =
                      canInteract &&
                      !!piece &&
                      piece.seat === state.turn &&
                      sources.has(index);
                    const square = warcabySquareName(index);
                    const pieceDesc = piece
                      ? tr(
                          warcabyPieceLabel(
                            piece.seat === state.whiteSeat,
                            piece.king,
                          ),
                        )
                      : playable
                        ? t("puste")
                        : t("jasne pole");
                    const label = t("pole {square}, {piece}{target}", {
                      square,
                      piece: pieceDesc,
                      target: target
                        ? target.capture
                          ? t(" — bicie, wybierz to pole")
                          : t(" — ruch, wybierz to pole")
                        : "",
                    });
                    const cellClass = [
                      "warcaby-cell",
                      playable ? "is-dark" : "is-light",
                      target ? "is-target" : "",
                      target?.capture ? "is-capture-target" : "",
                      isSelectedCell ? "is-selected" : "",
                      isChainCurrent ? "is-chain-current" : "",
                      isMustCaptureCell ? "is-must-capture" : "",
                      isMovableCell ? "is-movable" : "",
                      lastMove && lastMove.from === index ? "is-last-from" : "",
                      lastMove && lastMove.to === index ? "is-last-to" : "",
                    ]
                      .filter(Boolean)
                      .join(" ");
                    return (
                      <button
                        key={index}
                        ref={(element) => {
                          cellButtonsRef.current[index] = element;
                        }}
                        type="button"
                        role="gridcell"
                        data-index={index}
                        data-row={row}
                        data-col={col}
                        className={cellClass}
                        aria-label={label}
                        tabIndex={index === focusedCell ? 0 : -1}
                        onFocus={() => setFocusedCell(index)}
                        onClick={() => handleCellClick(index)}
                      >
                        {target && (
                          <span
                            className={`warcaby-target-mark${
                              target.capture ? " is-capture" : ""
                            }`}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                  <div className="warcaby-pieces" aria-hidden="true">
                    {pieceNodes}
                    {moveFx &&
                      moveFx.capturedPieces.map(({ cell, piece }) => (
                        <span
                          key={`ghost-${moveFx.key}-${cell}`}
                          className={`warcaby-piece is-ghost ${
                            piece.seat === state.whiteSeat
                              ? "is-white"
                              : "is-black"
                          }${piece.king ? " is-king" : ""}${
                            warcabyIsPlayable(cell) ? "" : " is-light"
                          }`}
                          style={
                            {
                              "--col": warcabyColOf(cell),
                              "--row": warcabyRowOf(cell),
                            } as CSSProperties
                          }
                        >
                          <PieceDisc king={piece.king} />
                        </span>
                      ))}
                  </div>
                </div>
              </div>
              <div
                className={`warcaby-status-row${nudge ? " is-nudge" : ""}`}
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
                  name: state.playerNames[resignerSeat],
                })}
                  >
                    <Flag size={12} aria-hidden="true" />
                     {t("Poddaj partię")} </button>
                )}
              </div>
            </div>
          }
          hand={null}
          humanSeatNode={
            <div
              className={`human-seat warcaby-human-seat${
                state.phase === "playing" && state.turn === humanSeat
                  ? " is-active-seat"
                  : ""
              }`}
            >
              <span className="avatar avatar-0 avatar-small">
                <Hand size={17} strokeWidth={1.5} />
              </span>
              <strong>{state.playerNames[humanSeat]}</strong>
              <ColorChip color={humanColor} />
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
          <span>{t("Warcaby klasyczne 8×8: bicie obowiązkowe, lotne damki.")}</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label={t("Przebieg partii Warcaby")}>
        <section className="score-section">
          <div className="aside-heading">
            <h2>{t("Przy stoliku")}</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>{t("GRACZ")}</span>
            <span>{t("BIERKI")}</span>
          </div>
          <div className="score-list">
            {state.playerNames.map((name, seat) => {
              const counts = warcabyCountPieces(state.board, seat);
              const color = warcabyColorForSeat(state, seat);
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
                    <span className="warcaby-aside-meta">
                      <ColorChip color={color} />
                      <span>
                        {counts.pieces}{" "}
                        {counts.pieces === 1 ? "bierka" : "bierek"} ·{" "}
                        {counts.kings}{" "}
                        {counts.kings === 1 ? "damka" : "damek"}
                      </span>
                    </span>
                  </div>
                  <strong className="score-value">{counts.pieces}</strong>
                </div>
              );
            })}
          </div>
          <div className="score-goal">
            <span>
               {t("Bicie obowiązkowe i maksymalne. Partia")} {state.gameNumber}{t(": białe gra")} {state.playerNames[state.whiteSeat]}.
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
                  event.kind === "capture" ||
                  event.kind === "promote" ||
                  event.kind === "draw"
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

        <section className="table-tip warcaby-tip">
          <span className="eyebrow">{t("JAK GRAĆ")}</span>
          <h3>{t("Bij obowiązkowo i bierz jak najwięcej.")}</h3>
          <p>
             {t("Kliknij swój pion, potem podświetlone pole. Piony biją w przód i w tył, łańcuch bić wykonujesz jednym ruchem. Pion, który skończy ruch na ostatnim rzędzie, zostaje lotną damką. Remis: 15 ruchów damkami każdego gracza bez bicia albo trzecie powtórzenie pozycji.")} </p>
        </section>
      </aside>

      {resignArmed && state.phase === "playing" && (
        <Modal
          title={t("Poddaj partię?")}
          subtitle={t(
            "{name} ({color}) traci partię — przeciwnik wygrywa.",
            {
              name: state.playerNames[resignerSeat],
              color: tr(
                warcabyColorLabel(
                  warcabyColorForSeat(state, resignerSeat),
                ),
              ),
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
            {rowOrder.map((seat) => {
              const counts = warcabyCountPieces(state.board, seat);
              const color = warcabyColorForSeat(state, seat);
              return (
                <div
                  className={`kolko-result-row warcaby-result-row${
                    winnerSeat === seat ? " is-winner" : ""
                  }`}
                  key={seat}
                >
                  <span className="kolko-result-side">
                    <ColorChip color={color} />
                    <strong>{state.playerNames[seat]}</strong>
                  </span>
                  <span className="warcaby-result-stats">
                    {counts.pieces}{" "}
                    {counts.pieces === 1 ? "bierka" : "bierek"} · {counts.kings}{" "}
                    {counts.kings === 1 ? "damka" : "damek"}
                  </span>
                </div>
              );
            })}
            <p className="kolko-result-note">
              {winnerSeat === null
                ? t("Partia zakończona remisem. „Zagraj ponownie” zamienia kolory.")
                : t("„Zagraj ponownie” zamienia kolory — w kolejnej partii białe gra przeciwnik.")}
            </p>
          </div>
          <div className="kolko-modal-actions warcaby-modal-actions">
            <button
              ref={replayRef}
              type="button"
              className="button button-green modal-primary"
              onClick={onNewGame}
            >
               {t("Zagraj ponownie")} <RotateCcw size={15} />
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
