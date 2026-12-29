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
import { chooseKropkiAIAction } from "./ai";
import {
  kropkiAILevel,
  kropkiColorForSeat,
  kropkiColorLabel,
  kropkiIsForbiddenPoint,
  kropkiKey,
  kropkiReducer,
  kropkiSeatToMove,
  kropkiWinReasonText,
  parseKropkiKey,
  KROPKI_AI_DELAY,
  KROPKI_MODAL_DELAY_MS,
  KROPKI_REDUCED_MODAL_DELAY_MS,
  type KropkiAction,
  type KropkiColor,
  type KropkiGameState,
  type KropkiSeat,
} from "./kropki";
import { loadKropkiGame, saveKropkiGame } from "./storage";
import { t, tr } from "../i18n";


function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export interface KropkiSnapshotPlayer {
  name: string;
  color: KropkiColor;
  captured: number;
  isHuman: boolean;
}

export interface KropkiSnapshotEvent {
  text: string;
  kind: string;
}

export interface KropkiSnapshot {
  players: KropkiSnapshotPlayer[];
  events: KropkiSnapshotEvent[];
}

function ColorChip({ color }: { color: KropkiColor }) {
  return (
    <span className={`warcaby-color-chip kropki-color-chip is-${color}`}>
      <span
        className={`warcaby-mini-piece kropki-mini-dot is-${color}`}
        aria-hidden="true"
      />
      {tr(kropkiColorLabel(color))}
    </span>
  );
}

export default function KropkiTable({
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
  onSnapshot?: (snapshot: KropkiSnapshot) => void;
  link?: {
    state: KropkiGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    send: (action: KropkiAction) => void;
  };
  initialState?: KropkiGameState;
  initialHumanSeats?: number[];
}) {
  const [localState, localDispatch] = useReducer(
    (previous: KropkiGameState, action: KropkiAction) =>
      kropkiReducer(previous, action),
    undefined,
    () => initialState ?? loadKropkiGame(playerName, difficulty),
  );
  const state = link ? link.state : localState;
  const humanSeats = link
    ? link.humanSeats
    : (initialHumanSeats ?? localState.humanSeats ?? [0]);
  const hotSeat = !link && humanSeats.length > 1;
  const humanSeat = link ? link.localSeat : (humanSeats[0] ?? 0);
  const opponentSeat = humanSeat === 0 ? 1 : 0;
  const dispatchAction = useCallback(
    (action: KropkiAction) => {
      if (link) link.send(action);
      else localDispatch(action);
    },
    [link],
  );

  const [saved, setSaved] = useState(true);
  const [selected, setSelected] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [focusedCell, setFocusedCell] = useState<number>(() => {
    const size = (initialState ?? state).boardSize;
    const mid = Math.floor(size / 2);
    return mid * size + mid;
  });
  const [nudge, setNudge] = useState(false);
  const [modalShown, setModalShown] = useState<boolean>(
    () => state.phase === "gameOver",
  );
  const [resignArmed, setResignArmed] = useState(false);
  const cellButtonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const nudgeTimerRef = useRef<number | undefined>(undefined);
  const prevPhaseRef = useRef(state.phase);
  const replayRef = useRef<HTMLButtonElement>(null);

  const online = !link || link.connected;
  const gameOver = state.phase === "gameOver";
  const draw = gameOver && state.winner === null;
  const size = state.boardSize;
  const seatToMove = kropkiSeatToMove(state);
  const seatToMoveIsHuman =
    state.phase === "playing" &&
    (link ? seatToMove === humanSeat : humanSeats.includes(seatToMove));
  const myTurn = seatToMoveIsHuman && online;
  const localTurn =
    online && state.phase === "playing" && seatToMove === humanSeat;
  const canInteract = myTurn;
  const opponentIsAi = link ? !humanSeats.includes(opponentSeat) : !hotSeat;
  const opponentAiLevel: AIDifficulty | undefined = opponentIsAi
    ? kropkiAILevel(state, opponentSeat)
    : undefined;
  const humanColor = kropkiColorForSeat(humanSeat);
  const opponentColor = kropkiColorForSeat(opponentSeat);
  const turnColor = state.turn;
  const turnLabel = tr(kropkiColorLabel(turnColor));

  const capturedSet = useMemo(() => {
    const set = new Set<string>();
    for (const territory of state.territories) {
      for (const key of territory.capturedDots) set.add(key);
    }
    return set;
  }, [state.territories]);

  useEffect(() => {
    if (link) return;
    setSaved(saveKropkiGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase !== "gameOver");
  }, [state.phase, onProgressChange]);

  useEffect(() => {
    onSnapshot?.({
      players: state.playerNames.map((name, seat) => {
        const color = kropkiColorForSeat(seat);
        return {
          name,
          color,
          captured: state.score[color],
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

  // Nowy ruch w zapisie/zdarzeniu czyści zaznaczenie (także po ruchu AI).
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
      ? KROPKI_REDUCED_MODAL_DELAY_MS
      : KROPKI_MODAL_DELAY_MS;
    const timer = window.setTimeout(() => setModalShown(true), delay);
    return () => window.clearTimeout(timer);
  }, [state.phase]);

  // Fokus początkowy w oknie wyniku na „Zagraj ponownie".
  useEffect(() => {
    if (!modalShown || state.phase !== "gameOver") return;
    const raf = window.requestAnimationFrame(() => replayRef.current?.focus());
    return () => window.cancelAnimationFrame(raf);
  }, [modalShown, state.phase, state.gameNumber]);

  useEffect(
    () => () => {
      if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
    },
    [],
  );

  // Offline: AI gra kolor swojego miejsca po przerwie na odczyt ruchu.
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing" || humanSeats.includes(seatToMove)) return;
    const level = kropkiAILevel(state, seatToMove);
    const delay = KROPKI_AI_DELAY[speed] ?? KROPKI_AI_DELAY.normal;
    const timer = window.setTimeout(() => {
      const action = chooseKropkiAIAction(state, level, Math.random);
      if (action) localDispatch(action);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeats, seatToMove]);

  const triggerNudge = useCallback(() => {
    if (prefersReducedMotion()) return;
    setNudge(true);
    if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
    nudgeTimerRef.current = window.setTimeout(() => {
      setNudge(false);
      nudgeTimerRef.current = undefined;
    }, 420);
  }, []);

  function handleCellClick(x: number, y: number) {
    if (!canInteract) return;
    if (kropkiIsForbiddenPoint(state, x, y)) {
      setSelected(null);
      triggerNudge();
      return;
    }
    if (selected && selected.x === x && selected.y === y) {
      // Drugi klik na tym samym skrzyżowaniu potwierdza postawienie kropki.
      setSelected(null);
      dispatchAction({ type: "PLACE", seat: seatToMove, x, y });
      return;
    }
    setSelected({ x, y });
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
    const row = Math.floor(focusedCell / size);
    const col = focusedCell % size;
    const nextRow = Math.min(size - 1, Math.max(0, row + delta[0]));
    const nextCol = Math.min(size - 1, Math.max(0, col + delta[1]));
    const next = nextRow * size + nextCol;
    setFocusedCell(next);
    cellButtonsRef.current[next]?.focus();
  }

  const recentEvents = [...state.log].slice(-8).reverse();

  let statusText: string;
  if (gameOver) {
    statusText = draw
      ? t("Koniec partii — remis {red}:{blue}", {
          red: state.score.red,
          blue: state.score.blue,
        })
      : t("Koniec partii — wygrywa {name} ({color}) {red}:{blue}", {
          name: state.playerNames[state.winner!],
          color: tr(kropkiColorLabel(kropkiColorForSeat(state.winner!))),
          red: state.score.red,
          blue: state.score.blue,
        });
  } else if (link && !online) {
    statusText = t("Łączenie przez Wi-Fi…");
  } else if (myTurn) {
    const who = hotSeat
      ? t("{name} ({color})", {
          name: state.playerNames[seatToMove],
          color: turnLabel,
        })
      : t("Twój ruch ({color})", { color: turnLabel });
    statusText =
      selected !== null
        ? t("{who} — kliknij ponownie, aby potwierdzić", { who })
        : t("{who} — wybierz skrzyżowanie", { who });
  } else {
    statusText = opponentIsAi
      ? t("AI myśli… ({color})", { color: turnLabel })
      : t("Ruch przeciwnika ({name})", {
          name: state.playerNames[seatToMove],
        });
  }

  const humanStatus = gameOver
    ? t("Koniec gry")
    : localTurn
      ? t("Twój ruch")
      : hotSeat
        ? t("Ruch: {name} ({color})", {
            name: state.playerNames[seatToMove],
            color: turnLabel,
          })
        : t("Ruch przeciwnika");

  const resignerSeat: KropkiSeat = (link
    ? humanSeat
    : hotSeat
      ? seatToMove
      : 0) as KropkiSeat;
  const showResignButton = state.phase === "playing" && online;

  const winnerSeat = state.winner;
  const rowOrder =
    winnerSeat !== null ? [winnerSeat, 1 - winnerSeat] : ([0, 1] as number[]);

  let resultTitle = t("Remis");
  let resultSubtitle = "";
  if (gameOver) {
    if (winnerSeat !== null) {
      const colorLabel = tr(kropkiColorLabel(kropkiColorForSeat(winnerSeat)));
      const reason = tr(kropkiWinReasonText(state.winReason));
      if (hotSeat)
        resultTitle = t("Wygrywa {name}", { name: state.playerNames[winnerSeat] });
      else resultTitle = winnerSeat === humanSeat ? t("Wygrana") : t("Przegrana");
      if (
        state.winReason === "resigned" ||
        state.winReason === "abandoned"
      ) {
        const loserSeat = (1 - winnerSeat) as KropkiSeat;
        const loserLabel = tr(kropkiColorLabel(kropkiColorForSeat(loserSeat)));
        const verb =
          state.winReason === "resigned" ? t("poddaje partię") : t("opuszcza grę");
        resultSubtitle = t("{loser} ({loserColor}) {verb} — wygrywa {winner} ({color}).", {
          loser: state.playerNames[loserSeat],
          loserColor: loserLabel,
          verb,
          winner: state.playerNames[winnerSeat],
          color: colorLabel,
        });
      } else {
        resultSubtitle = t("{name} ({color}) — {reason}.", {
          name: state.playerNames[winnerSeat],
          color: colorLabel,
          reason,
        });
      }
    } else {
      const reasonText =
        state.winReason === "agreed"
          ? t("Uzgodniony koniec partii")
          : tr(kropkiWinReasonText(state.winReason));
      resultSubtitle = `${reasonText} — ${t("remis {red}:{blue}", {
        red: state.score.red,
        blue: state.score.blue,
      })}.`;
    }
  }

  const dotNodes: ReactNode[] = [];
  for (const [key, color] of Object.entries(state.dots)) {
    const point = parseKropkiKey(key);
    if (!point) continue;
    const [x, y] = point;
    const captured = capturedSet.has(key);
    const isLast =
      !captured &&
      state.lastMove !== null &&
      !state.lastMove.pass &&
      state.lastMove.x === x &&
      state.lastMove.y === y;
    dotNodes.push(
      <g key={key}>
        <circle
          cx={x + 0.5}
          cy={y + 0.5}
          r={captured ? 0.24 : 0.31}
          className={`kropki-dot is-${color}${captured ? " is-captured" : ""}`}
        />
        {isLast && (
          <circle
            cx={x + 0.5}
            cy={y + 0.5}
            r={0.42}
            className="kropki-last-ring"
          />
        )}
      </g>,
    );
  }

  const gridLines: ReactNode[] = [];
  for (let i = 0; i < size; i += 1) {
    const p = i + 0.5;
    gridLines.push(
      <line
        key={`v${i}`}
        x1={p}
        y1={0.5}
        x2={p}
        y2={size - 0.5}
        className="kropki-grid-line"
      />,
      <line
        key={`h${i}`}
        x1={0.5}
        y1={p}
        x2={size - 0.5}
        y2={p}
        className="kropki-grid-line"
      />,
    );
  }

  const territoryNodes = state.territories.map((territory, index) => {
    if (territory.path.length < 3) return null;
    const points = territory.path
      .map(([x, y]) => `${x + 0.5},${y + 0.5}`)
      .join(" ");
    return (
      <polygon
        key={`territory-${index}`}
        points={points}
        className={`kropki-territory is-${territory.owner}`}
      />
    );
  });

  const statusLine = (
    <span className="warcaby-hud-status kropki-hud-scores" aria-hidden="true">
      <span className="kropki-hud-item is-red">
        {state.playerNames[0]}: <strong>{state.score.red}</strong>
      </span>
      <span className="kropki-hud-sep">·</span>
      <span className="kropki-hud-item is-blue">
        {state.playerNames[1]}: <strong>{state.score.blue}</strong>
      </span>
    </span>
  );

  const linkDistanceLabel =
    state.linkDistance === 2 ? "2 kratki" : "1 kratka";

  return (
    <div className="game-layout warcaby-layout kropki-layout">
      <section
        className="play-column"
        aria-label={t("Stół do gry w Kropki")}
      >
        <div className="section-heading warcaby-heading">
          <h2 className="sr-only">{t("Twój stolik — Kropki")}</h2>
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
              extra: <ColorChip color={opponentColor} />,
              variant: "standard" as const,
              disconnected: link && !opponentIsAi ? !link.connected : false,
              showCards: false,
            },
          ]}
          status={statusLine}
          bottomLeftLabel={t("PLANSZA {size} × {size}", { size })}
          tableClassName="warcaby-table kropki-table"
          center={
            <div className="warcaby-center kropki-center">
              <div className="warcaby-board-frame kropki-board-frame">
                <div
                  className={`kropki-board${gameOver ? " is-over" : ""}${
                    nudge ? " is-nudge" : ""
                  }`}
                  role="grid"
                  aria-label={t("Plansza gry Kropki — {size} na {size}, łączenie na {link}", {
                    size,
                    link: tr(linkDistanceLabel),
                  })}
                  onKeyDown={handleBoardKeyDown}
                >
                  <svg
                    className="kropki-svg"
                    viewBox={`0 0 ${size} ${size}`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <g className="kropki-grid">{gridLines}</g>
                    <g className="kropki-territories">{territoryNodes}</g>
                    <g className="kropki-dots">{dotNodes}</g>
                    {selected !== null && canInteract && (
                      <circle
                        cx={selected.x + 0.5}
                        cy={selected.y + 0.5}
                        r={0.34}
                        className={`kropki-selected-preview is-${humanColor}`}
                      />
                    )}
                  </svg>
                  <div
                    className="kropki-cells"
                    style={
                      {
                        gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
                        gridTemplateRows: `repeat(${size}, minmax(0, 1fr))`,
                      } as CSSProperties
                    }
                  >
                    {Array.from({ length: size * size }, (_, index) => {
                      const row = Math.floor(index / size);
                      const col = index % size;
                      const key = kropkiKey(col, row);
                      const dot = state.dots[key];
                      const isSelected =
                        selected !== null &&
                        selected.x === col &&
                        selected.y === row;
                      const isLast =
                        state.lastMove !== null &&
                        !state.lastMove.pass &&
                        state.lastMove.x === col &&
                        state.lastMove.y === row;
                      const dotDesc = dot
                        ? t("kropka {color}{captured}", {
                            color: tr(kropkiColorLabel(dot)).toLowerCase(),
                            captured: capturedSet.has(key)
                              ? t(" (otoczona)")
                              : "",
                          })
                        : t("puste skrzyżowanie");
                      const label = t(
                        "skrzyżowanie {col}, {row}, {desc}{selected}",
                        {
                          col: col + 1,
                          row: row + 1,
                          desc: dotDesc,
                          selected: isSelected
                            ? t(" — kliknij ponownie, aby potwierdzić")
                            : "",
                        },
                      );
                      const cellClass = [
                        "kropki-cell",
                        isSelected ? "is-selected" : "",
                        isLast ? "is-last" : "",
                        canInteract && !dot ? "is-playable" : "",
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
                          onClick={() => handleCellClick(col, row)}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
              <div
                className={`warcaby-status-row kropki-status-row${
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
              className={`human-seat warcaby-human-seat kropki-human-seat${
                state.phase === "playing" && seatToMove === humanSeat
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
          <span>
             {t("Kropki: otocz kropki przeciwnika zamkniętą pętlą własnych kropek.")} </span>
        </footer>
      </section>

      <aside className="game-aside" aria-label={t("Przebieg partii Kropki")}>
        <section className="score-section">
          <div className="aside-heading">
            <h2>{t("Przy stoliku")}</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>{t("GRACZ")}</span>
            <span>{t("OTOCZONE")}</span>
          </div>
          <div className="score-list">
            {state.playerNames.map((name, seat) => {
              const color = kropkiColorForSeat(seat);
              const captured = state.score[color];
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
                      <ColorChip color={color} />
                    </span>
                  </div>
                  <strong className="score-value">{captured}</strong>
                </div>
              );
            })}
          </div>
          <div className="score-goal">
            <span>
               {t("Plansza")} <strong>{size}×{size}</strong>{t(", łączenie na")}{" "}
              <strong>{linkDistanceLabel}</strong>{t(". Otoczone kropki:")}{" "}
              <strong>
                 {t("Czerwony")} {state.score.red} : {state.score.blue}  {t("Niebieski")} </strong>
              .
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

        <section className="table-tip warcaby-tip kropki-tip">
          <span className="eyebrow">{t("JAK GRAĆ")}</span>
          <h3>{t("Otocz kropki przeciwnika własną pętlą.")}</h3>
          <p>
             {t("Kliknij skrzyżowanie, potem kliknij je ponownie, aby postawić kropkę. Własne kropki łączą się na")} {linkDistanceLabel}  {t("(pion, poziom, ukos); zamknięta pętla wokół kropek przeciwnika tworzy bazę i daje +1 za każdą otoczoną kropkę. Wewnątrz istniejącej bazy nie wolno stawiać kropek.")} </p>
        </section>
      </aside>

      {resignArmed && state.phase === "playing" && (
        <Modal
          title={t("Poddaj partię?")}
          subtitle={t(
            "{name} ({color}) traci partię — przeciwnik wygrywa.",
            {
              name: state.playerNames[resignerSeat],
              color: tr(kropkiColorLabel(kropkiColorForSeat(resignerSeat))),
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
              const color = kropkiColorForSeat(seat);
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
                    {state.score[color]}{" "}
                    {state.score[color] === 1 ? "otoczona kropka" : "otoczonych kropek"}
                  </span>
                </div>
              );
            })}
            <p className="kolko-result-note">
               {t("„Zagraj ponownie” zaczyna nową partię na pustej planszy — Czerwony znów wykonuje pierwszy ruch.")} </p>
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
