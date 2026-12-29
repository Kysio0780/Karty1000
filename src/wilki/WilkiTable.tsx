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
import {
  Check,
  Cloud,
  Flag,
  Hand,
  RotateCcw,
  Settings2,
  UsersRound,
} from "lucide-react";
import { type AIDifficulty, type Difficulty } from "../game";
import Modal from "../components/Modal";
import { TableLayout } from "../components/TableLayout";
import { getAvatarForPlayer } from "../utils/avatars";
import { chooseWilkiAIAction } from "./ai";
import {
  generateWilkiMoves,
  WILKI_AI_DELAY,
  WILKI_CELLS,
  WILKI_DRAW_QUIET_PLIES,
  WILKI_DRAW_REPETITIONS,
  WILKI_MODAL_DELAY_MS,
  WILKI_REDUCED_MODAL_DELAY_MS,
  wilkiAILevel,
  wilkiColOf,
  wilkiCountPieces,
  wilkiIndex,
  wilkiIsPlayable,
  wilkiReducer,
  wilkiRoleLabel,
  wilkiRoleOfSeat,
  wilkiRowOf,
  wilkiSeatToMove,
  wilkiSquareName,
  wilkiWinReasonText,
  type WilkiAction,
  type WilkiGameState,
  type WilkiMove,
  type WilkiPiece,
  type WilkiRole,
  type WilkiSeat,
} from "./wilki";
import { loadWilkiGame, saveWilkiGame } from "./storage";
import { t, tr } from "../i18n";


function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export interface WilkiSnapshotPlayer {
  name: string;
  role: WilkiRole;
  pieces: number;
  isHuman: boolean;
}

export interface WilkiSnapshotEvent {
  text: string;
  kind: string;
}

export interface WilkiSnapshot {
  players: WilkiSnapshotPlayer[];
  events: WilkiSnapshotEvent[];
}

interface MoveFx {
  key: number;
  move: WilkiMove;
}

/** Ikonka Wilka (głowa z uszami) — uzupełnia ikonkę Owcy (chmurka). */
function WilkGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5 4.5 8.3 7h7.4L19 4.5l-.9 7.1c.2 4.4-2.4 8-6.1 8s-6.3-3.6-6.1-8L5 4.5Z" />
      <path d="M9.3 12.1h.02M14.7 12.1h.02" />
      <path d="M12 14.4v1.2l-1 1M12 15.6l1 1" />
    </svg>
  );
}

function PieceGlyph({ role }: { role: WilkiPiece }) {
  if (role === "O") {
    return (
      <Cloud
        className="wilki-piece-icon wilki-icon-owca"
        size={18}
        strokeWidth={2.2}
        aria-hidden="true"
      />
    );
  }
  return <WilkGlyph className="wilki-piece-icon wilki-icon-wilk" />;
}

function RoleChip({ role }: { role: WilkiRole }) {
  const light = role === "O";
  return (
    <span
      className={`warcaby-color-chip wilki-role-chip is-${light ? "white" : "black"}`}
    >
      <span className="warcaby-mini-piece wilki-mini-role" aria-hidden="true">
        {light ? <Cloud size={8} strokeWidth={2.6} /> : <WilkGlyph />}
      </span>
      {tr(wilkiRoleLabel(role))}
    </span>
  );
}

export default function WilkiTable({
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
  onSnapshot?: (snapshot: WilkiSnapshot) => void;
  link?: {
    state: WilkiGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    send: (action: WilkiAction) => void;
  };
  initialState?: WilkiGameState;
  initialHumanSeats?: number[];
}) {
  const [localState, localDispatch] = useReducer(
    (previous: WilkiGameState, action: WilkiAction) =>
      wilkiReducer(previous, action),
    undefined,
    () => initialState ?? loadWilkiGame(playerName, difficulty),
  );
  const state = link ? link.state : localState;
  const humanSeats = link
    ? link.humanSeats
    : (initialHumanSeats ?? localState.humanSeats ?? [0]);
  const hotSeat = !link && humanSeats.length > 1;
  const humanSeat = link ? link.localSeat : (humanSeats[0] ?? 0);
  const opponentSeat = humanSeat === 0 ? 1 : 0;
  const dispatchAction = useCallback(
    (action: WilkiAction) => {
      if (link) link.send(action);
      else localDispatch(action);
    },
    [link],
  );

  const [saved, setSaved] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [focusedCell, setFocusedCell] = useState<number>(() => {
    const board = (initialState ?? state).board;
    const turn = (initialState ?? state).turn;
    const first = board.findIndex(
      (piece, index) => piece === turn && wilkiIsPlayable(index),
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
  const lastSeenMoveRef = useRef<WilkiMove | null>(state.lastMove);
  const prevPhaseRef = useRef(state.phase);
  const replayRef = useRef<HTMLButtonElement>(null);

  const online = !link || link.connected;
  const gameOver = state.phase === "gameOver";
  const draw = gameOver && state.winner === null;
  const seatToMove = wilkiSeatToMove(state);
  const seatToMoveIsHuman =
    state.phase === "playing" &&
    (link ? seatToMove === humanSeat : humanSeats.includes(seatToMove));
  const myTurn = seatToMoveIsHuman && online;
  const localTurn =
    online && state.phase === "playing" && seatToMove === humanSeat;
  const canInteract = myTurn && !animating;
  const opponentIsAi = link ? !humanSeats.includes(opponentSeat) : !hotSeat;
  const opponentAiLevel: AIDifficulty | undefined = opponentIsAi
    ? wilkiAILevel(state, opponentSeat)
    : undefined;
  const humanRole = wilkiRoleOfSeat(state, humanSeat);
  const opponentRole = wilkiRoleOfSeat(state, opponentSeat);

  const legalMoves = useMemo(
    () =>
      state.phase === "playing"
        ? generateWilkiMoves(state.board, state.turn)
        : [],
    [state.phase, state.board, state.turn],
  );
  const sources = useMemo(
    () => new Set(legalMoves.map((move) => move.from)),
    [legalMoves],
  );
  const targetMap = useMemo(() => {
    const map = new Set<number>();
    if (selected === null) return map;
    for (const move of legalMoves) {
      if (move.from === selected) map.add(move.to);
    }
    return map;
  }, [legalMoves, selected]);

  /** Liczba wolnych dróg Owcy w bieżącej pozycji (wskaźnik w panelu). */
  const owcaFreedom = useMemo(
    () => generateWilkiMoves(state.board, "O").length,
    [state.board],
  );

  useEffect(() => {
    if (link) return;
    setSaved(saveWilkiGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase !== "gameOver");
  }, [state.phase, onProgressChange]);

  useEffect(() => {
    onSnapshot?.({
      players: state.playerNames.map((name, seat) => {
        const role = wilkiRoleOfSeat(state, seat);
        return {
          name,
          role,
          pieces: wilkiCountPieces(state.board, role),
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
      ? WILKI_REDUCED_MODAL_DELAY_MS
      : WILKI_MODAL_DELAY_MS;
    const timer = window.setTimeout(() => setModalShown(true), delay);
    return () => window.clearTimeout(timer);
  }, [state.phase]);

  // Fokus początkowy w oknie wyniku na „Zagraj ponownie" (SPEC 29).
  useEffect(() => {
    if (!modalShown || state.phase !== "gameOver") return;
    const raf = window.requestAnimationFrame(() => replayRef.current?.focus());
    return () => window.cancelAnimationFrame(raf);
  }, [modalShown, state.phase, state.gameNumber]);

  // Animacja przesunięcia piona (pomijana przy reduced-motion).
  useEffect(() => {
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
    setMoveFx({ key: state.eventId, move: lm });
  }, [state.lastMove, state.eventId]);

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

  // Offline: AI gra rolę swojego miejsca (Owca albo Wilki) po przerwie na
  // odczyt ruchu człowieka. SPEC 25: w Hot Seat pętla AI jest wyłączona.
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing" || humanSeats.includes(seatToMove)) return;
    const seat = seatToMove;
    const level = wilkiAILevel(state, seat);
    const delay = WILKI_AI_DELAY[speed] ?? WILKI_AI_DELAY.normal;
    const timer = window.setTimeout(() => {
      const action = chooseWilkiAIAction(state, level, Math.random);
      if (action) localDispatch(action);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeats, seatToMove]);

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
    (move: WilkiMove) => {
      setSelected(null);
      lockBriefly();
      dispatchAction({
        type: "MOVE",
        seat: seatToMove,
        from: move.from,
        to: move.to,
      });
    },
    [dispatchAction, lockBriefly, seatToMove],
  );

  function handleCellClick(index: number) {
    if (!canInteract) return;
    const piece = state.board[index];
    const ownWithMove = piece === state.turn && sources.has(index);
    if (selected !== null) {
      if (targetMap.has(index)) {
        playMove({ from: selected, to: index });
        return;
      }
      if (ownWithMove) {
        if (selected === index) {
          setSelected(null);
          return;
        }
        setSelected(index);
        return;
      }
      setSelected(null);
      if (piece === state.turn) triggerNudge();
      return;
    }
    if (ownWithMove) {
      setSelected(index);
      return;
    }
    if (piece === state.turn) triggerNudge();
  }

  function handleBoardKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      if (selected !== null) {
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
    const row = wilkiRowOf(focusedCell);
    const col = wilkiColOf(focusedCell);
    const next = wilkiIndex(
      Math.min(7, Math.max(0, row + delta[0])),
      Math.min(7, Math.max(0, col + delta[1])),
    );
    setFocusedCell(next);
    cellButtonsRef.current[next]?.focus();
  }

  const recentEvents = [...state.log].slice(-8).reverse();
  const turnRole = state.turn;
  const turnLabel = tr(wilkiRoleLabel(turnRole));

  let statusText: string;
  if (gameOver) {
    statusText = draw
      ? t("Koniec partii — remis")
      : t("Koniec partii — wygrywa {name} ({role})", {
          name: state.playerNames[state.winner!],
          role: tr(wilkiRoleLabel(wilkiRoleOfSeat(state, state.winner!))),
        });
  } else if (link && !online) {
    statusText = t("Łączenie przez Wi-Fi…");
  } else if (myTurn) {
    const who = hotSeat
      ? t("{name} ({role})", {
          name: state.playerNames[seatToMove],
          role: turnLabel,
        })
      : t("Twój ruch ({role})", { role: turnLabel });
    statusText =
      selected !== null ? t("{who} — wybierz pole", { who }) : who;
  } else {
    statusText = opponentIsAi
      ? t("AI myśli… ({role})", { role: turnLabel })
      : t("Ruch przeciwnika ({name})", {
          name: state.playerNames[seatToMove],
        });
  }

  const humanStatus = gameOver
    ? t("Koniec gry")
    : localTurn
      ? t("Twój ruch")
      : hotSeat
        ? t("Ruch: {name} ({role})", {
            name: state.playerNames[seatToMove],
            role: turnLabel,
          })
        : t("Ruch przeciwnika");

  const resignerSeat: WilkiSeat = (link
    ? humanSeat
    : hotSeat
      ? seatToMove
      : 0) as WilkiSeat;
  const showResignButton = state.phase === "playing" && online;

  const winnerSeat = state.winner;
  const rowOrder =
    winnerSeat !== null ? [winnerSeat, 1 - winnerSeat] : ([0, 1] as number[]);

  let resultTitle = t("Remis");
  let resultSubtitle = "";
  if (gameOver) {
    if (winnerSeat !== null) {
      const roleLabel = tr(wilkiRoleLabel(wilkiRoleOfSeat(state, winnerSeat)));
      const reason = tr(wilkiWinReasonText(state.winReason));
      if (hotSeat)
        resultTitle = t("Wygrywa {name}", { name: state.playerNames[winnerSeat] });
      else resultTitle = winnerSeat === humanSeat ? t("Wygrana") : t("Przegrana");
      if (
        state.winReason === "resigned" ||
        state.winReason === "abandoned"
      ) {
        // FIX UI: po własnym poddaniu „przeciwnik poddał partię” myliło
        // poddającego się — wskazujemy, kto faktycznie kończy partię.
        const loserSeat = (1 - winnerSeat) as WilkiSeat;
        const loserLabel = tr(
          wilkiRoleLabel(wilkiRoleOfSeat(state, loserSeat)),
        );
        const verb =
          state.winReason === "resigned" ? t("poddaje partię") : t("opuszcza grę");
        resultSubtitle = t(
          "{loser} ({loserRole}) {verb} — wygrywa {winner} ({role}).",
          {
            loser: state.playerNames[loserSeat],
            loserRole: loserLabel,
            verb,
            winner: state.playerNames[winnerSeat],
            role: roleLabel,
          },
        );
      } else {
        resultSubtitle = t("{name} ({role}) — {reason}.", {
          name: state.playerNames[winnerSeat],
          role: roleLabel,
          reason,
        });
      }
    } else {
      resultSubtitle = `${tr(wilkiWinReasonText(state.winReason))}.`;
    }
  }

  const lastMove = state.lastMove;
  const movingKey = moveFx ? `${moveFx.key}:${moveFx.move.to}` : "";

  const pieceNodes: ReactNode[] = [];
  for (let index = 0; index < WILKI_CELLS; index += 1) {
    const piece = state.board[index];
    if (!piece) continue;
    const row = wilkiRowOf(index);
    const col = wilkiColOf(index);
    const key = `${state.eventId}:${index}`;
    const isMoving =
      !!moveFx &&
      !!lastMove &&
      lastMove.to === index &&
      movingKey === `${state.eventId}:${index}`;
    const isSelectedPiece = selected !== null && selected === index;
    const pieceStyle: Record<string, number | string> = {
      "--col": col,
      "--row": row,
    };
    if (isMoving && moveFx) {
      pieceStyle["--dx"] = wilkiColOf(moveFx.move.from) - col;
      pieceStyle["--dy"] = wilkiRowOf(moveFx.move.from) - row;
    }
    pieceNodes.push(
      <span
        key={key}
        className={[
          "warcaby-piece",
          "wilki-piece",
          piece === "O" ? "is-white is-owca" : "is-black is-wilk",
          isMoving ? "is-moving" : "",
          isSelectedPiece ? "is-selected" : "",
          canInteract && piece === state.turn && sources.has(index)
            ? "is-movable-piece"
            : "",
        ]
          .filter(Boolean)
          .join(" ")}
        style={pieceStyle as CSSProperties}
        aria-hidden="true"
      >
        <span className="warcaby-piece-disc wilki-piece-disc">
          <PieceGlyph role={piece} />
        </span>
      </span>,
    );
  }

  const statusLine = (
    <span className="warcaby-hud-status" aria-hidden="true">
      {statusText}
    </span>
  );

  return (
    <div className="game-layout warcaby-layout wilki-layout">
      <section
        className="play-column"
        aria-label={t("Stół do gry w Wilki i owcę")}
      >
        <div className="section-heading warcaby-heading">
          <h2 className="sr-only">{t("Twój stolik — Wilki i owca")}</h2>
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
              active: state.phase === "playing" && seatToMove === opponentSeat,
              status:
                state.phase === "playing" && seatToMove === opponentSeat
                  ? "playing"
                  : null,
              avatar: getAvatarForPlayer(state.playerNames[opponentSeat]),
              extra: <RoleChip role={opponentRole} />,
              variant: "standard" as const,
              disconnected: link && !opponentIsAi ? !link.connected : false,
              showCards: false,
            },
          ]}
          status={statusLine}
          bottomLeftLabel={t("PLANSZA 8 × 8")}
          tableClassName="warcaby-table wilki-table"
          center={
            <div className="warcaby-center">
              <div className="warcaby-board-frame">
                <div
                  className={`warcaby-board wilki-board${
                    gameOver ? " is-over" : ""
                  }${nudge ? " is-nudge" : ""}`}
                  role="grid"
                  aria-label={t("Plansza gry Wilki i owca — 8 na 8")}
                  onKeyDown={handleBoardKeyDown}
                >
                  {Array.from({ length: WILKI_CELLS }, (_, index) => {
                    const row = wilkiRowOf(index);
                    const col = wilkiColOf(index);
                    const playable = wilkiIsPlayable(index);
                    const piece = state.board[index];
                    const isTarget = targetMap.has(index);
                    const isSelectedCell = selected === index;
                    const isMovableCell =
                      canInteract &&
                      !!piece &&
                      piece === state.turn &&
                      sources.has(index);
                    const square = wilkiSquareName(index);
                    const pieceDesc = piece
                      ? piece === "O"
                        ? t("Owca")
                        : t("Wilk")
                      : playable
                        ? t("puste")
                        : t("jasne pole");
                    const label = t("pole {square}, {piece}{target}", {
                      square,
                      piece: pieceDesc,
                      target: isTarget
                        ? t(" — ruch, wybierz to pole")
                        : "",
                    });
                    const cellClass = [
                      "warcaby-cell",
                      "wilki-cell",
                      playable ? "is-dark" : "is-light",
                      isTarget ? "is-target" : "",
                      isSelectedCell ? "is-selected" : "",
                      isMovableCell ? "is-movable" : "",
                      lastMove && lastMove.from === index
                        ? "is-last-from"
                        : "",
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
                        {isTarget && (
                          <span
                            className="warcaby-target-mark wilki-target-mark"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                  <div className="warcaby-pieces" aria-hidden="true">
                    {pieceNodes}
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
              className={`human-seat warcaby-human-seat wilki-human-seat${
                state.phase === "playing" && seatToMove === humanSeat
                  ? " is-active-seat"
                  : ""
              }`}
            >
              <span className="avatar avatar-0 avatar-small">
                <Hand size={17} strokeWidth={1.5} />
              </span>
              <strong>{state.playerNames[humanSeat]}</strong>
              <RoleChip role={humanRole} />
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
             {t("Wilki i owca: 4 Wilki kontra 1 Owca, tylko ciemne pola 8×8.")} </span>
        </footer>
      </section>

      <aside className="game-aside" aria-label={t("Przebieg partii Wilki i owca")}>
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
              const role = wilkiRoleOfSeat(state, seat);
              const pieces = wilkiCountPieces(state.board, role);
              return (
                <div
                  className={`score-row ${
                    !hotSeat && seat === humanSeat ? "your-score" : ""
                  }`}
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
                      <RoleChip role={role} />
                    </span>
                  </div>
                  <strong className="score-value">{pieces}</strong>
                </div>
              );
            })}
          </div>
          <div className="score-goal">
            <span>
               {t("Owca zaczyna. Wolne drogi Owcy:")} <strong>{owcaFreedom}</strong>{t(". Bez postępu:")} <strong>{state.quietPlies}</strong>/
              {WILKI_DRAW_QUIET_PLIES}  {t("półruchów.")} </span>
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

        <section className="table-tip warcaby-tip wilki-tip">
          <span className="eyebrow">{t("JAK GRAĆ")}</span>
          <h3>{t("Owca ucieka w górę, Wilki zamykają linię.")}</h3>
          <p>
             {t("Kliknij swoją bierkę, potem podświetlone pole. Owca chodzi o jedno pole po skosie w każdą stronę, Wilki tylko w dół. Owca wygrywa na górnej krawędzi albo gdy Wilki nie mają ruchu; Wilki wygrywają, blokując Owcę. Remis: trzecie powtórzenie pozycji albo")}{" "}
            {WILKI_DRAW_QUIET_PLIES}  {t("półruchów bez postępu (")} {WILKI_DRAW_REPETITIONS}{t(". raz ta sama pozycja).")} </p>
        </section>
      </aside>

      {resignArmed && state.phase === "playing" && (
        <Modal
          title={t("Poddaj partię?")}
          subtitle={t(
            "{name} ({role}) traci partię — przeciwnik wygrywa.",
            {
              name: state.playerNames[resignerSeat],
              role: tr(
                wilkiRoleLabel(wilkiRoleOfSeat(state, resignerSeat)),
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
              const role = wilkiRoleOfSeat(state, seat);
              const pieces = wilkiCountPieces(state.board, role);
              return (
                <div
                  className={`kolko-result-row warcaby-result-row${
                    winnerSeat === seat ? " is-winner" : ""
                  }`}
                  key={seat}
                >
                  <span className="kolko-result-side">
                    <RoleChip role={role} />
                    <strong>{state.playerNames[seat]}</strong>
                  </span>
                  <span className="warcaby-result-stats">
                    {pieces}{" "}
                    {role === "O"
                      ? t("Owca")
                      : pieces === 1
                        ? t("Wilk")
                        : "Wilki"}{" "}
                     {t("· wolne drogi Owcy:")} {owcaFreedom}
                  </span>
                </div>
              );
            })}
            <p className="kolko-result-note">
               {t("„Zagraj ponownie” losuje role od nowa — Owca zawsze zaczyna.")} </p>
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
