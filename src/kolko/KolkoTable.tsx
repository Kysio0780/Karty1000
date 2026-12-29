import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { Check, Hand, RotateCcw, Settings2, UsersRound } from "lucide-react";
import { type AIDifficulty, type Difficulty } from "../game";
import Modal from "../components/Modal";
import { TableLayout } from "../components/TableLayout";
import { getAvatarForPlayer } from "../utils/avatars";
import {
  chooseKolkoAIAction,
  KOLKO_CELLS,
  KOLKO_MODAL_DELAY_MS,
  KOLKO_NEXT_ROUND_MS,
  KOLKO_REDUCED_PAUSE_MS,
  KOLKO_SIZE,
  kolkoAILevel,
  kolkoColOf,
  kolkoMarkForSeat,
  kolkoReducer,
  kolkoRowOf,
  type KolkoAction,
  type KolkoGameState,
  type KolkoMark,
} from "./kolko";
import { loadKolkoGame, saveKolkoGame } from "./storage";
import { t, tr } from "../i18n";


const speedDelay = { slow: 1300, normal: 800, fast: 380 };
/** Czas widoczności zapowiedzi rundy (ms) — zgodnie z CSS `.kolko-banner`. */
const BANNER_MS = 1600;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export interface KolkoSnapshotPlayer {
  name: string;
  mark: KolkoMark;
  wins: number;
  isHuman: boolean;
}

export interface KolkoSnapshotEvent {
  text: string;
  kind: string;
}

export interface KolkoSnapshot {
  players: KolkoSnapshotPlayer[];
  events: KolkoSnapshotEvent[];
}

interface BoardBox {
  width: number;
  height: number;
  pad: number;
  gap: number;
}

function MarkChip({ mark }: { mark: KolkoMark }) {
  return (
    <span
      className={`kolko-mark-chip kolko-mark-${mark === "X" ? "x" : "o"}`}
      aria-label={t("Znak: {mark}", { mark })}
    >
      {mark}
    </span>
  );
}

/** Geometria zwycięskiej linii w pikselach planszy (SVG nad planszą). */
export function kolkoWinLinePath(
  line: number[],
  box: BoardBox,
): { d: string; cell: number } {
  const cell = (box.width - box.pad * 2 - box.gap * 2) / KOLKO_SIZE;
  const center = (index: number) => ({
    x: box.pad + kolkoColOf(index) * (cell + box.gap) + cell / 2,
    y: box.pad + kolkoRowOf(index) * (cell + box.gap) + cell / 2,
  });
  if (line.length < 2) return { d: "", cell };
  const first = line[0];
  const last = line[line.length - 1];
  const a = center(first);
  const b = center(last);
  // 10 px poza zewnętrzną krawędź planszy (2 px ramki + 10 px).
  const inset = 12;
  let start = a;
  let end = b;
  if (kolkoRowOf(first) === kolkoRowOf(last)) {
    start = { x: -inset, y: a.y };
    end = { x: box.width + inset, y: a.y };
  } else if (kolkoColOf(first) === kolkoColOf(last)) {
    start = { x: a.x, y: -inset };
    end = { x: a.x, y: box.height + inset };
  } else {
    const sx = Math.sign(b.x - a.x);
    const sy = Math.sign(b.y - a.y);
    const extend = box.pad + cell / 2 + inset * Math.SQRT1_2;
    start = { x: a.x - sx * extend, y: a.y - sy * extend };
    end = { x: b.x + sx * extend, y: b.y + sy * extend };
  }
  return {
    d: `M${start.x.toFixed(2)} ${start.y.toFixed(2)} L${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    cell,
  };
}

export default function KolkoTable({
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
  onSnapshot?: (snapshot: KolkoSnapshot) => void;
  link?: {
    state: KolkoGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    send: (action: KolkoAction) => void;
  };
  initialState?: KolkoGameState;
  initialHumanSeats?: number[];
}) {
  const [localState, localDispatch] = useReducer(
    (previous: KolkoGameState, action: KolkoAction) =>
      kolkoReducer(previous, action),
    undefined,
    () => initialState ?? loadKolkoGame(playerName, difficulty),
  );
  const state = link ? link.state : localState;
  // SPEC 25: Hot Seat = oba miejsca ludzkie (stały układ: miejsce 1 u dołu,
  // miejsce 2 u góry). Online: link.localSeat wyznacza miejsce lokalne.
  const humanSeats = link
    ? link.humanSeats
    : (initialHumanSeats ?? localState.humanSeats ?? [0]);
  const hotSeat = !link && humanSeats.length > 1;
  const humanSeat = link
    ? link.localSeat
    : (humanSeats[0] ?? 0);
  const dispatch = useCallback(
    (action: KolkoAction) => {
      if (link) link.send(action);
      else localDispatch(action);
    },
    [link],
  );

  const [saved, setSaved] = useState(true);
  const [liveWin, setLiveWin] = useState(false);
  const [modalShown, setModalShown] = useState<boolean>(
    () => state.phase === "gameOver",
  );
  const [banner, setBanner] = useState<string | null>(null);
  const [boardBox, setBoardBox] = useState<BoardBox | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const lastOverStateRef = useRef<KolkoGameState | null>(
    state.phase === "gameOver" || state.phase === "roundOver" ? state : null,
  );
  const prevRoundRef = useRef(state.round);
  const lastRoundWasDrawRef = useRef(
    state.phase === "roundOver" && state.roundDraw,
  );
  const bannerTimerRef = useRef<number | undefined>(undefined);

  const online = !link || link.connected;
  const gameOver = state.phase === "gameOver";
  const roundOver = state.phase === "roundOver";
  const over = gameOver || roundOver;
  const activeSeatIsHuman =
    state.phase === "playing" &&
    (link ? state.turn === humanSeat : humanSeats.includes(state.turn));
  const myTurn = activeSeatIsHuman && online;
  const canPlay = myTurn;
  const localTurn = state.phase === "playing" && state.turn === humanSeat && online;
  const opponentSeat = humanSeat === 0 ? 1 : 0;
  // W saloniku po rozłączeniu gościa gospodarz przejmuje jego miejsce jako AI
  // (link.humanSeats go nie zawiera) — plakietka pokazuje wtedy „AI · poziom".
  const opponentIsAi = link ? !humanSeats.includes(opponentSeat) : !hotSeat;
  const humanMark = kolkoMarkForSeat(state, humanSeat);
  const opponentMark = kolkoMarkForSeat(state, opponentSeat);
  const opponentAiLevel: AIDifficulty | undefined = opponentIsAi
    ? kolkoAILevel(state, opponentSeat)
    : undefined;
  const wins = state.wins;
  const targetWins = state.targetWins;
  const matchWinnerSeat =
    state.matchWinner ?? (wins[0] >= wins[1] ? 0 : 1);
  const recentEvents = [...state.log].slice(-8).reverse();

  useEffect(() => {
    if (link) return;
    setSaved(saveKolkoGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase !== "gameOver");
  }, [state.phase, onProgressChange]);

  useEffect(() => {
    onSnapshot?.({
      players: state.playerNames.map((name, seat) => ({
        name,
        mark: kolkoMarkForSeat(state, seat),
        wins: wins[seat] ?? 0,
        isHuman: link ? seat === humanSeat : humanSeats.includes(seat),
      })),
      events: state.log.slice(-6).reverse().map((event) => ({
        text: event.text,
        kind: event.kind,
      })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, humanSeat, onSnapshot]);

  // Koniec rundy/meczu: podświetlenie i linia na żywo, potem modal (tylko
  // po animacji linii). Stan zastany przy montowaniu pokazuje gotowy wynik
  // statycznie, bez animacji.
  useEffect(() => {
    if (state.phase === "playing") {
      setLiveWin(false);
      setModalShown(false);
      return;
    }
    if (roundOver) lastRoundWasDrawRef.current = state.roundDraw;
    if (lastOverStateRef.current === state) {
      setLiveWin(false);
      if (state.phase === "gameOver") setModalShown(true);
      return;
    }
    lastOverStateRef.current = state;
    setLiveWin(state.winningLine.length === 3);
    setModalShown(false);
    if (state.phase !== "gameOver") return;
    const delay = prefersReducedMotion()
      ? KOLKO_REDUCED_PAUSE_MS
      : KOLKO_MODAL_DELAY_MS;
    const timer = window.setTimeout(() => setModalShown(true), delay);
    return () => window.clearTimeout(timer);
  }, [state, roundOver]);

  // Offline: po przerwie na odczyt wyniku nowa runda startuje lokalnie.
  // W saloniku nową rundę zatwierdza host (scheduleKolko), więc gość i host
  // nie wyprzedzają się nawzajem.
  useEffect(() => {
    if (link) return;
    if (state.phase !== "roundOver") return;
    const delay = prefersReducedMotion()
      ? KOLKO_REDUCED_PAUSE_MS
      : KOLKO_NEXT_ROUND_MS;
    const timer = window.setTimeout(
      () => localDispatch({ type: "NEXT_ROUND" }),
      delay,
    );
    return () => window.clearTimeout(timer);
  }, [state, link]);

  // Zapowiedź nowej rundy (aria-live) — tylko gdy numer rundy faktycznie wzrósł.
  useEffect(() => {
    if (state.round <= prevRoundRef.current) {
      prevRoundRef.current = state.round;
      return;
    }
    prevRoundRef.current = state.round;
    const text = lastRoundWasDrawRef.current
      ? t("Remis — nowa runda, wynik bez zmian")
      : t("Runda {round} — zaczyna {mark}", {
          round: state.round,
          mark: kolkoMarkForSeat(state, state.starter),
        });
    lastRoundWasDrawRef.current = false;
    setBanner(text);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setBanner(null), BANNER_MS);
  }, [state]);

  useEffect(
    () => () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    },
    [],
  );

  // Offline: AI (miejsce przeciwnika) gra po zakończeniu ruchu człowieka.
  // SPEC 25: w Hot Seat pętla AI jest wyłączona dla obu miejsc ludzkich.
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing" || humanSeats.includes(state.turn)) return;
    const seat = state.turn;
    const level = kolkoAILevel(state, seat);
    const action = chooseKolkoAIAction(state, seat, level);
    if (!action) return;
    const timer = window.setTimeout(
      () => localDispatch(action),
      Math.max(520, speedDelay[speed]),
    );
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeats]);

  // Pomiar planszy do nakładki SVG (linia wygranej w pikselach planszy).
  useEffect(() => {
    const element = boardRef.current;
    if (!element) return;
    const measure = () => {
      const style = window.getComputedStyle(element);
      const pad = parseFloat(style.paddingLeft) || 0;
      const gap = parseFloat(style.columnGap || style.gap) || 0;
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (width <= 0 || height <= 0) return;
      setBoardBox((previous) =>
        previous &&
        previous.width === width &&
        previous.height === height &&
        previous.pad === pad &&
        previous.gap === gap
          ? previous
          : { width, height, pad, gap },
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function handleCellClick(index: number) {
    if (!canPlay) return;
    if (state.board[index] !== null) return;
    dispatch({ type: "PLACE", seat: state.turn, index });
  }

  const statusText = gameOver
    ? t("Koniec meczu: {name}", { name: state.playerNames[matchWinnerSeat] })
    : roundOver
      ? state.roundDraw
        ? t("Remis w rundzie")
        : t("Rundę wygrywa {name}", {
            name: state.playerNames[state.roundWinner ?? 0],
          })
      : activeSeatIsHuman && online
        ? hotSeat
          ? t("Twój ruch: {name}", { name: state.playerNames[state.turn] })
          : t("Twój ruch")
        : t("Ruch przeciwnika");

  const humanStatus = gameOver
    ? t("Koniec meczu")
    : roundOver
      ? state.roundDraw
        ? t("Remis")
        : state.roundWinner === humanSeat
          ? t("Wygrana runda")
          : t("Runda dla przeciwnika")
      : localTurn
        ? t("Twój ruch")
        : hotSeat
          ? t("Ruch: {name}", { name: state.playerNames[state.turn] })
          : t("Ruch przeciwnika");

  const statusLine = (
    <span className="kolko-hud-status">{statusText}</span>
  );

  const showWinOverlay =
    over &&
    state.winningLine.length === 3 &&
    boardBox !== null;
  const winLine = showWinOverlay
    ? kolkoWinLinePath(state.winningLine, boardBox!)
    : null;
  const winningOrder = state.winningLine;

  return (
    <div className="game-layout kolko-layout">
      <section className="play-column" aria-label={t("Stół do gry w Kółko i Krzyżyk")}>
        <div className="section-heading kolko-heading">
          <h2 className="sr-only">{t("Twój stolik — Kółko i Krzyżyk")}</h2>
          <div
            className="kolko-scorebar"
            role="group"
            aria-label={t("Wynik serii: {p1} {w1}, {p2} {w2}. Seria do {target} wygranych.", {
              p1: state.playerNames[0],
              w1: wins[0],
              p2: state.playerNames[1],
              w2: wins[1],
              target: targetWins,
            })}
          >
            <span className="kolko-dots" aria-hidden="true">
              {Array.from({ length: targetWins }, (_, dot) => (
                <span
                  key={dot}
                  className={`kolko-dot${dot < wins[0] ? " is-filled" : ""}`}
                />
              ))}
            </span>
            <span className="kolko-scorebar-text" aria-hidden="true">
              {wins[0]} : {wins[1]}
            </span>
            <span className="kolko-dots" aria-hidden="true">
              {Array.from({ length: targetWins }, (_, dot) => (
                <span
                  key={dot}
                  className={`kolko-dot${dot < wins[1] ? " is-filled" : ""}`}
                />
              ))}
            </span>
          </div>
          <span className="round-number">
             {t("Runda")} {String(state.round).padStart(2, "0")}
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
                hotSeat && !gameOver && state.phase === "playing" && state.turn === opponentSeat
                  ? "playing"
                  : null,
              avatar: getAvatarForPlayer(state.playerNames[opponentSeat]),
              extra: <MarkChip mark={opponentMark} />,
              variant: "standard" as const,
              disconnected: link && !opponentIsAi ? !link.connected : false,
              showCards: false,
            },
          ]}
          status={statusLine}
          bottomLeftLabel={t("PLANSZA 3 × 3")}
          tableClassName="kolko-table"
          center={
            <div className="ttt-center">
              <div
                ref={boardRef}
                className={`ttt-board${over ? " is-over" : ""}${
                  liveWin ? " is-win-live" : ""
                }`}
                role="grid"
                aria-label={t("Plansza Kółko i Krzyżyk — 3 na 3")}
              >
                {Array.from({ length: KOLKO_CELLS }, (_, index) => {
                  const row = kolkoRowOf(index);
                  const col = kolkoColOf(index);
                  const value = state.board[index];
                  const isWinning = over && winningOrder.includes(index);
                  const cellName = t("Pole {row}×{col}", {
                    row: row + 1,
                    col: col + 1,
                  });
                  const label =
                    value !== null
                      ? t("{cell}: {mark}", {
                          cell: cellName,
                          mark: kolkoMarkForSeat(state, value),
                        })
                      : canPlay
                        ? t("{cell}, puste — postaw {mark}", {
                            cell: cellName,
                            mark: humanMark,
                          })
                        : t("{cell}, puste", { cell: cellName });
                  const cellClass = [
                    "ttt-cell",
                    value !== null ? "is-filled" : "is-empty",
                    canPlay && value === null ? "is-playable" : "",
                    isWinning ? "is-winning" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <button
                      key={index}
                      type="button"
                      className={cellClass}
                      role="gridcell"
                      data-index={index}
                      data-row={row}
                      data-col={col}
                      aria-label={label}
                      disabled={value !== null || !canPlay}
                      onClick={() => handleCellClick(index)}
                    >
                      {value !== null && (
                        <svg
                          className={`ttt-mark ttt-mark-${
                            kolkoMarkForSeat(state, value) === "X" ? "x" : "o"
                          }`}
                          viewBox="0 0 100 100"
                          aria-hidden="true"
                          focusable="false"
                        >
                          {kolkoMarkForSeat(state, value) === "X" ? (
                            <>
                              <path
                                className="ttt-stroke"
                                pathLength={1}
                                d="M22 22 L78 78"
                              />
                              <path
                                className="ttt-stroke"
                                pathLength={1}
                                d="M78 22 L22 78"
                              />
                            </>
                          ) : (
                            <circle
                              className="ttt-stroke"
                              pathLength={1}
                              cx="50"
                              cy="50"
                              r="28"
                            />
                          )}
                        </svg>
                      )}
                    </button>
                  );
                })}
                {showWinOverlay && winLine && boardBox && (
                  <svg
                    className="ttt-win-overlay"
                    viewBox={`0 0 ${boardBox.width} ${boardBox.height}`}
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      className="ttt-win-line ttt-win-line-halo"
                      d={winLine.d}
                      pathLength={1}
                      strokeWidth={Math.max(6, winLine.cell * 0.2)}
                    />
                    <path
                      className="ttt-win-line ttt-win-line-core"
                      d={winLine.d}
                      pathLength={1}
                      strokeWidth={Math.max(2.5, winLine.cell * 0.09)}
                    />
                  </svg>
                )}
              </div>
              <div
                className={`kolko-round-banner${banner ? " is-visible" : ""}`}
                role="status"
                aria-live="polite"
              >
                {banner ?? ""}
              </div>
            </div>
          }
          hand={null}
          humanSeatNode={
            <div
              className={`human-seat kolko-human-seat${localTurn ? " your-turn" : ""}`}
            >
              <span className="avatar avatar-0 avatar-small">
                <Hand size={17} strokeWidth={1.5} />
              </span>
              <strong>{state.playerNames[humanSeat]}</strong>
              <MarkChip mark={humanMark} />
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
          <span>{t("Kółko i Krzyżyk: trzy znaki w linii wygrywają rundę.")}</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label={t("Przebieg partii Kółko i Krzyżyk")}>
        <section className="score-section">
          <div className="aside-heading">
            <h2>{t("Przy stoliku")}</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>{t("GRACZ")}</span>
            <span>{t("WYGRANE")}</span>
          </div>
          <div className="score-list">
            {state.playerNames.map((name, seat) => (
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
                  <span className="kolko-result-mark">
                    <MarkChip mark={kolkoMarkForSeat(state, seat)} />
                  </span>
                </div>
                <strong className="score-value">{wins[seat] ?? 0}</strong>
              </div>
            ))}
          </div>
          <div className="score-goal">
            <span>
               {t("Seria do")} {targetWins}  {t("wygranych. Remis bez punktu.")} </span>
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
                  event.kind === "match" ||
                  event.kind === "round" ||
                  event.kind === "roundDraw"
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

        <section className="table-tip kolko-tip">
          <span className="eyebrow">{t("JAK GRAĆ")}</span>
          <h3>{t("Ustaw trzy znaki w linii.")}</h3>
          <p>
             {t("Kliknij wolne pole planszy 3×3, żeby postawić swój znak. Trzy znaki w rzędzie, kolumnie albo po przekątnej wygrywają rundę. Pierwszą rundę zaczyna gracz 1 jako X; po każdej rundzie zaczynający i znaki się zamieniają. Pierwszy z")} {targetWins}  {t("wygranych rund zwycięża cały mecz.")} </p>
        </section>
      </aside>

      {gameOver && modalShown && (
        <Modal
          title={t("Zwycięstwo w meczu")}
          subtitle={t("{name} wygrywa serię do {target} {word}.", {
            name: state.playerNames[matchWinnerSeat],
            target: targetWins,
            word: targetWins === 1 ? t("wygranej") : t("wygranych"),
          })}
          onClose={onNewGame}
        >
          <div className="kolko-result">
            <div className="kolko-result-row">
              <span className="kolko-result-side is-winner">
                <MarkChip mark={kolkoMarkForSeat(state, matchWinnerSeat)} />
                <strong>{state.playerNames[matchWinnerSeat]}</strong>
              </span>
              <strong
                className="kolko-result-score"
                aria-label={t("Wynik serii {winner} do {loser}", {
                  winner: wins[matchWinnerSeat],
                  loser: wins[1 - matchWinnerSeat],
                })}
              >
                {wins[matchWinnerSeat]} : {wins[1 - matchWinnerSeat]}
              </strong>
              <span className="kolko-result-side">
                <MarkChip mark={kolkoMarkForSeat(state, 1 - matchWinnerSeat)} />
                <strong>{state.playerNames[1 - matchWinnerSeat]}</strong>
              </span>
            </div>
            <p className="kolko-result-note">
               {t("Seria do")} {targetWins}{" "}
              {targetWins === 1 ? "wygranej" : "wygranych"}  {t("rund. Kolejny mecz zaczyna się od nowa — w pierwszej rundzie X należy do gracza 1.")} </p>
          </div>
          <div className="kolko-modal-actions">
            <button
              type="button"
              className="button button-green modal-primary"
              onClick={onNewGame}
            >
               {t("Jeszcze raz")} <RotateCcw size={15} />
            </button>
            <button
              type="button"
              className="button button-outline modal-primary"
              onClick={onMenu ?? onNewGame}
            >
               {t("Zmień ustawienia")} <Settings2 size={15} />
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
