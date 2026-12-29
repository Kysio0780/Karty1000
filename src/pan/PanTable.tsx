import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  Check,
  Crown,
  Flag,
  Hand,
  Layers,
  RotateCcw,
  UsersRound,
} from "lucide-react";
import { type Difficulty, type AIDifficulty } from "../game";
import { PlayingCard } from "../components/Cards";
import Modal from "../components/Modal";
import { TableLayout } from "../components/TableLayout";
import { getAvatarForPlayer } from "../utils/avatars";
import {
  choosePanAIAction,
  panLettersLabel,
  panLegalPlays,
  panRankValue,
  panReducer,
  panStackTop,
  panTakeCount,
  PAN_LETTERS,
  PAN_MAX_MOVES_PER_ROUND,
  type PanAction,
  type PanGameState,
} from "./pan";
import { loadPanGame, savePanGame } from "./storage";
import { TrophyIcon } from "../components/TrophyIcon";
import { competitionRanks, trophyRank } from "../utils/trophies";
import { t, tr } from "../i18n";


const speedDelay = { slow: 1500, normal: 900, fast: 350 };

export interface PanSnapshotPlayer {
  name: string;
  cards: number;
  letters: number;
  isHuman: boolean;
}

export interface PanSnapshotEvent {
  text: string;
  kind: string;
}

export interface PanSnapshot {
  round: number;
  players: PanSnapshotPlayer[];
  events: PanSnapshotEvent[];
}

function PanLetters({ letters }: { letters: number }) {
  return (
    <span className={`pan-letters ${letters > 0 ? "has-letters" : ""}`}>
      {PAN_LETTERS.map((letter, index) => (
        <span
          key={letter}
          className={index < letters ? "is-earned" : ""}
          aria-hidden="true"
        >
          {letter}
        </span>
      ))}
      <span className="sr-only">{t("litery:")} {panLettersLabel(letters)}</span>
    </span>
  );
}

export default function PanTable({
  playerName,
  difficulty,
  speed = "normal",
  onNewGame,
  onProgressChange,
  onSnapshot,
  onRoundChange,
  link,
  initialState,
  initialHumanSeats,
}: {
  playerName: string;
  difficulty: Difficulty;
  speed?: "slow" | "normal" | "fast";
  onNewGame: () => void;
  onProgressChange?: (inProgress: boolean) => void;
  onSnapshot?: (snapshot: PanSnapshot) => void;
  onRoundChange?: (round: number) => void;
  link?: {
    state: PanGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    send: (action: PanAction) => void;
  };
  /** Nowa partia z panelu: gotowy stan zamiast wczytywania zapisu. */
  initialState?: PanGameState;
  initialHumanSeats?: number[];
}) {
  const [localState, localDispatch] = useReducer(
    (previous: PanGameState, action: PanAction) => panReducer(previous, action),
    undefined,
    () => initialState ?? loadPanGame(playerName, difficulty)
      );
      const state = link ? link.state : localState;
  const humanSeats = link ? link.humanSeats : initialHumanSeats ?? [0];
  // W Wi-Fi dolne miejsce to zawsze własne miejsce klienta (host 0, gość 1).
  const humanSeat = link ? link.localSeat : humanSeats[0];
  const dispatch = useCallback(
    (action: PanAction) => {
      if (link) link.send(action);
      else localDispatch(action);
    },
    [link],
  );
  const handRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState(true);
  const handCount = state.hands[humanSeat]?.length ?? 0;

  // Nakładanie kart liczone od liczby kart i szerokości stołu: każda karta
  // zachowuje widoczny pasek min. 24px i cały rząd mieści się w stole (max 100% - 24px).
  useLayoutEffect(() => {
    const hand = handRef.current;
    if (!hand) return;
    const table = hand.closest<HTMLElement>(".game-table");
    if (!table) return;
    hand.style.removeProperty("--card-width");
    hand.style.removeProperty("--hand-overlap");
    const firstCard = hand.querySelector<HTMLElement>(".playing-card");
    const baseWidth = firstCard
      ? firstCard.getBoundingClientRect().width
      : 65;
    // Jedna formuła: rząd zajmuje table.clientWidth - 40, karta nie wchodzi
    // w marginesy 12 px, widoczny pasek min. 22 px. Base zależy od viewportu
    // (15.5vw, clamp 52-64, cap 72) na ≤430, na szerokościach 64.
    const available = Math.max(120, table.clientWidth - 40);
    const minVisible = 22;
    const vwBase = window.innerWidth * 0.155;
    const base =
      table.clientWidth <= 430
        ? Math.min(72, Math.max(52, Math.min(64, vwBase)))
        : 64;
    let width = baseWidth;
    let overlap = -4;
    if (handCount > 1) {
      width = Math.min(base, Math.max(40, available - (handCount - 1) * minVisible));
      // Krok wachlarza: przy małej ręce (2-4 karty) nie rozciągamy rzędu na cały
      // stół, tylko trzymamy zwarty wachlarz (widoczny pasek ~62% karty). Przy
      // dużej ręce (karty się nie mieszczą kompaktowo) nadal rządzi available.
      const step = Math.min(
        width * 0.62,
        (available - width) / (handCount - 1),
      );
      overlap = step - width;
    }
    hand.style.setProperty("--card-width", `${width}px`);
    hand.style.setProperty("--hand-overlap", `${overlap}px`);
  }, [handCount, humanSeat]);

  useEffect(() => {
    if (link) return;
    setSaved(savePanGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase === "playing");
  }, [state.phase, onProgressChange]);

  useEffect(() => {
    onRoundChange?.(state.round);
    onSnapshot?.({
      round: state.round,
      players: state.playerNames.map((name, player) => ({
        name,
        cards: state.hands[player].length,
        letters: state.letters[player],
        isHuman: player === humanSeat,
      })),
      events: state.log.slice(-6).reverse().map((event) => ({
        text: event.text,
        kind: event.kind,
      })),
    });
  }, [state, humanSeat, onSnapshot, onRoundChange]);

  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing" || state.turn === humanSeat) return;
    const level = state.aiLevels?.[state.turn - 1] ?? "hard";
    const timer = window.setTimeout(() => {
      const action = choosePanAIAction(state, state.turn, level);
      if (action) localDispatch(action);
    }, Math.max(650, speedDelay[speed]));
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeat]);

  useEffect(() => {
    setSelected([]);
  }, [state.turn, state.round, state.phase]);

  const myTurn =
    state.phase === "playing" &&
    state.turn === humanSeat &&
    state.hands[humanSeat]?.length > 0 &&
    (!link || link.connected);
  const plays = useMemo(
    () => (myTurn ? panLegalPlays(state, humanSeat) : []),
    [state, myTurn, humanSeat],
  );
  const selectionPlay = plays.find(
    (play) =>
      play.cards.length === selected.length &&
      play.cards.every((card) => selected.includes(card.id)),
  );
  const canPlayCard = selectionPlay?.kind === "single";
  const canPlayGroup =
    selectionPlay !== undefined && selectionPlay.kind !== "single";
  const takeCount = panTakeCount(state);
  const topCard = panStackTop(state);
  const topValue = panRankValue(topCard.rank);
  const recentEvents = [...state.log].slice(-6).reverse();
  const roundOver = state.phase !== "playing";
  // Licznik ruchów rozdania (starsze zapisy bez pola traktujemy jak 0).
  const movesInRound = Math.min(
    state.roundMoves ?? 0,
    PAN_MAX_MOVES_PER_ROUND,
  );
  const roundHitMoveLimit =
    state.result?.letter === null &&
    (state.roundMoves ?? 0) >= PAN_MAX_MOVES_PER_ROUND;
  // Kolejność ekranowa zgodna ze wskazówkami zegara od gracza na dole:
  // +1 = lewo, +2 = góra (przy 4 graczach), +3 = prawo. TableLayout
  // przypisuje kolejno górę, lewo, prawo, więc dla 4 graczy lista idzie
  // jako [+2, +1, +3] (wzór Kierki).
  const opponentSeats = Array.from(
    { length: state.playerCount },
    (_, seat) => seat,
  )
    .filter((seat) => seat !== humanSeat)
    .sort(
      (a, b) =>
        ((a - humanSeat + state.playerCount) % state.playerCount) -
        ((b - humanSeat + state.playerCount) % state.playerCount),
    );
  const opponentDisplaySeats =
    opponentSeats.length === 3
      ? [opponentSeats[1], opponentSeats[0], opponentSeats[2]]
      : opponentSeats;

  function onCardClick(cardId: string) {
    if (!myTurn) return;
    setSelected((previous) =>
      previous.includes(cardId)
        ? previous.filter((id) => id !== cardId)
        : previous.length < 4
        ? [...previous, cardId]
        : [...previous.slice(1), cardId],
    );
  }

  function playSelected(kind: "single" | "group") {
    if (!selectionPlay) return;
    if ((kind === "single") !== (selectionPlay.kind === "single")) return;
    dispatch({
      type: "PLAY",
      player: humanSeat,
      cardIds: selectionPlay.cards.map((card) => card.id),
    });
  }

  function nextRound() {
    dispatch({ type: "NEXT_ROUND" });
  }

  // Puchary 1–3 tylko w modalu końca PARTII (gameOver): litery rosnąco
  // (mniej liter = lepiej), competition ranking (remis = ta sama ranga).
  const panFinalRanks =
    state.phase === "gameOver"
      ? competitionRanks(state.letters, "asc")
      : null;
  const resultTitle =
    state.phase === "gameOver"
      ? state.winner !== null
        ? t("{name} wygrywa partię.", { name: state.playerNames[state.winner] })
        : t("Koniec partii.")
      : state.result?.letter !== null && state.result?.letter !== undefined
      ? t("{name} dostaje literę {letter}.", {
          name: state.playerNames[state.result.letter],
          letter: PAN_LETTERS[Math.max(0, state.result.letterIndex)],
        })
      : roundHitMoveLimit
      ? t("Limit {limit} ruchów — rozdanie bez liter (remis).", {
          limit: PAN_MAX_MOVES_PER_ROUND,
        })
      : t("Rozdanie bez litery.");
  const resultSubtitle =
    state.phase === "gameOver"
      ? t("Ktoś zebrał komplet P-A-N. Czas na nową partię.")
      : state.result?.letter !== null && state.result?.letter !== undefined
      ? t("Rozdanie {round} rozstrzygnięte. Litery zostają przy graczach do końca partii.", {
          round: state.round,
        })
      : roundHitMoveLimit
      ? t("Rozdanie {round} przerwane po {limit} ruchach — nikt nie dostaje litery, gramy dalej.", {
          round: state.round,
          limit: PAN_MAX_MOVES_PER_ROUND,
        })
      : t("Rozdanie {round} skończyło się bez litery — wszyscy wyszli z kart.", {
          round: state.round,
        });

  // Build opponents array for TableLayout
  const opponents = opponentDisplaySeats.map((seat) => {
    // Sala Wi-Fi: „Wi-Fi" tylko dla realnie połączonego człowieka; brakujące
    // miejsce (albo po rozłączeniu gościa) zajmuje AI.
    const remote = Boolean(link && humanSeats.includes(seat));
    const ai = !remote;
    return {
      seat: seat as 1 | 2 | 3,
      name: state.playerNames[seat],
      cards: state.hands[seat].length,
      type: remote ? ("remote" as const) : ("ai" as const),
      difficulty: (ai
        ? (state.aiLevels?.[seat - 1] ?? "hard")
        : undefined) as AIDifficulty | undefined,
      active: state.phase === "playing" && state.turn === seat,
      status: null,
      avatar: getAvatarForPlayer(state.playerNames[seat]),
      extra: <PanLetters letters={state.letters[seat]} />,
      variant: "standard" as const,
      disconnected: remote && link ? !link.connected : false,
    };
  });

  return (
    <div className="game-layout">
      <section className="play-column" aria-label={t("Stół do gry w Pana")}>
        <div className="section-heading">
          <h2>
             {t("Twój stolik")}<span className="table-mode">{t("Pan")}</span>
          </h2>
          <span className="round-number">
             {t("Rozdanie")} {String(state.round).padStart(2, "0")}
          </span>
        </div>

        <TableLayout
          playerCount={state.playerCount as 2 | 3 | 4}
          humanSeat={humanSeat}
          opponents={opponents}
          status={
            <span
              className="pan-moves-count"
              aria-label={t("Rozdanie i ruchy w tym rozdaniu")}
            >
               {t("Rozdanie")} {String(state.round).padStart(2, "0")}  {t("· Ruchy:")}{" "}
              {movesInRound}/{PAN_MAX_MOVES_PER_ROUND}
            </span>
          }
          center={
            <div className="pan-stack-center">
              <span className="table-eyebrow">{t("WIERZCH STOSU")}</span>
              <div className="pan-stack" aria-label={t("Stos kart")}>
                {state.stack.slice(-6).map((card, index, shown) => {
                  const isTop = index === shown.length - 1;
                  return (
                    <motion.div
                      key={card.id}
                      className={`pan-stack-card ${isTop ? "is-top" : ""}`}
                      style={{
                        rotate: (index - (shown.length - 1) / 2) * 5,
                        x: (index - (shown.length - 1) / 2) * 9,
                        zIndex: index + 1,
                      }}
                      initial={{ opacity: 0.9 }}
                      animate={{ opacity: 1 }}
                      transition={{ type: "spring", stiffness: 220, damping: 22 }}
                    >
                      <PlayingCard card={card} />
                    </motion.div>
                  );
                })}
              </div>
              <span className="pan-stack-caption">
                {topValue === 0
                  ? t("Na stole leży tylko 9♥ — każda karta wchodzi")
                  : t("Musisz wyłożyć {rank} lub starszą kartę", {
                      rank: topCard.rank,
                    })}
              </span>
            </div>
          }
          hand={
            <div
              ref={handRef}
              className={`human-hand pan-hand ${handCount > 12 ? "hand-large" : ""}`}
              aria-label={t("Twoje karty")}
            >
              {state.hands[humanSeat].map((card, index) => {
                const selectedCard = selected.includes(card.id);
                const legal = plays.some(
                  (play) =>
                    play.kind === "single" && play.cards[0].id === card.id,
                );
                return (
                  <PlayingCard
                    key={card.id}
                    card={card}
                    index={index}
                    total={state.hands[humanSeat].length}
                    interactive={myTurn}
                    disabled={myTurn && !legal && !selectedCard}
                    selected={selectedCard}
                    onClick={() => onCardClick(card.id)}
                  />
                );
              })}
            </div>
          }
          humanSeatNode={
            <div className={`human-seat ${myTurn ? "your-turn" : ""}`}>
              <span className="avatar avatar-0 avatar-small">
                <Hand size={17} strokeWidth={1.5} />
              </span>
              <strong>{state.playerNames[humanSeat]}</strong>
              <PanLetters letters={state.letters[humanSeat]} />
              <span className="human-seat-divider" />
              <span className="human-status">
                {myTurn
                  ? t("Twój ruch")
                  : state.phase === "playing"
                  ? t("{name} myśli…", { name: state.playerNames[state.turn] })
                  : t("Rozdanie zakończone")}
              </span>
            </div>
          }
          actions={
            <div className="action-buttons pan-actions">
              {selected.length > 0 && (
                <span className="selection-count">
                  {selected.length}
                  <span>/ 4</span>
                </span>
              )}
              <button
                className="button button-outline"
                disabled={!myTurn}
                onClick={() => dispatch({ type: "TAKE", player: humanSeat })}
                title={
                  takeCount === 0
                    ? t("Stos ma tylko 9♥ — bierzesz na czysto")
                    : t("Bierzesz {count} wierzchnie karty", {
                        count: takeCount,
                      })
                }
              >
                <RotateCcw size={15} />
                 {t("Weź")} {takeCount}
              </button>
              <button
                className="button button-gold"
                disabled={!myTurn || !canPlayGroup}
                onClick={() => playSelected("group")}
                title={t("Wyłóż czwórkę (albo trzy 9 na gołej 9♥)")}
              >
                 {t("Wyłóż")} {selected.length > 1 ? selected.length : 4}
                <Layers size={15} />
              </button>
              <button
                className="button button-gold"
                disabled={!myTurn || !canPlayCard}
                onClick={() => playSelected("single")}
              >
                 {t("Zagraj kartę")} <ArrowRight size={15} />
              </button>
            </div>
          }
          tableClassName="pan-table"
        />

        <div
          className={`action-dock ${myTurn ? "dock-active" : ""} ${roundOver ? "dock-round-over" : ""}`}
        >
          <div className="action-copy">
            <span className="action-icon">
              {roundOver ? (
                <Flag size={21} strokeWidth={1.6} />
              ) : (
                <Crown size={21} strokeWidth={1.6} />
              )}
            </span>
            <div aria-live="polite">
              <h3>
                {roundOver
                  ? t("Rozdanie rozstrzygnięte")
                  : myTurn
                  ? t("Twój ruch")
                  : t("Przeciwnicy grają")}
                {myTurn && !roundOver && (
                  <span className="action-live-dot" />
                )}
              </h3>
              <p>
                {roundOver
                  ? t("Zobacz litery i ruszaj do kolejnego rozdania.")
                  : myTurn
                  ? plays.length
                    ? t("Wybierz kartę (albo czwórkę) i połóż ją na stosie. Możesz też wziąć karty.")
                    : t("Nie masz czego wyłożyć — weź karty ze stosu.")
                  : t("Poczekaj, aż kolej wróci do Ciebie.")}
              </p>
            </div>
          </div>
        </div>

        <footer className="table-footer">
          <span>
            <Check size={13} />
            {link
              ? link.connected
                ? t("Gra przez Wi-Fi — partia nie jest zapisywana lokalnie")
                : t("Łączenie przez Wi-Fi…")
              : saved
              ? t("Twoja partia zapisuje się automatycznie")
              : t("Zapis niedostępny w tej przeglądarce")}
          </span>
          <span>{t("Pan: kto ostatni, ten zbiera litery.")}</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label={t("Litery i przebieg partii")}>
        <section className="score-section">
          <div className="aside-heading">
            <h2>{t("Przy stoliku")}</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>{t("GRACZ")}</span>
            <span>{t("KARTY")}</span>
          </div>
          <div className="score-list">
            {state.playerNames.map((name, player) => (
              <div
                className={`score-row ${player === humanSeat ? "your-score" : ""}`}
                key={player}
              >
                <span className="score-position">
                  {String(player + 1).padStart(2, "0")}
                </span>
                <div className="score-name">
                  <strong>
                    {name}
                    {player === humanSeat && <span>  {t("to Ty")}</span>}
                  </strong>
                  <PanLetters letters={state.letters[player]} />
                </div>
                <strong className="score-value">
                  {state.hands[player].length}
                </strong>
              </div>
            ))}
          </div>
          <div className="score-goal">
            <Flag size={13} />
            <span>
               {t("Komplet")} <strong>{t("P-A-N")}</strong>  {t("kończy partię.")} </span>
          </div>
        </section>

        <section className={`activity-section ${"activity-open"}`}>
          <div className="aside-heading">
            <h2>{t("Przebieg partii")}</h2>
          </div>
          <div className="activity-list" aria-live="polite">
            {recentEvents.map((event, index) => (
              <div
                className={`activity-item event-${event.kind === "letter" ? "meld" : "info"} ${index === 0 ? "latest-event" : ""}`}
                key={event.id}
              >
                <span className="activity-bullet" />
                <p>{tr(event.text)}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="table-tip pan-tip">
          <span className="eyebrow">{t("JAK GRAĆ")}</span>
          <h3>{t("Wyjść z kart pierwszy.")}</h3>
          <p>
             {t("Kładź kartę równą lub starszą od wierzchu stosu. Zamiast jednej karty możesz wyłożyć czwórkę. Gdy nie możesz — bierzesz trzy karty. Kto zostanie z kartami, zbiera litery P, A, N.")} </p>
        </section>
      </aside>

      {roundOver && state.result && (
        <Modal
          title={resultTitle}
          subtitle={resultSubtitle}
          onClose={state.phase === "gameOver" ? onNewGame : nextRound}
        >
          <div className="pan-result">
            {state.playerNames.map((name, player) => (
              <div
                className={`pan-result-row ${player === state.result?.letter ? "is-loser" : ""}`}
                key={player}
              >
                <span className="trophy-row-lead">
                  {panFinalRanks && (
                    <span
                      className={`trophy-slot ${trophyRank(panFinalRanks[player]) !== null ? "has-trophy" : ""}`}
                    >
                      {trophyRank(panFinalRanks[player]) !== null ? (
                        <TrophyIcon rank={panFinalRanks[player]} />
                      ) : (
                        <span className="trophy-rank">
                          {String(panFinalRanks[player]).padStart(2, "0")}
                        </span>
                      )}
                    </span>
                  )}
                  <span className="trophy-row-name">{name}</span>
                </span>
                <PanLetters letters={state.letters[player]} />
              </div>
            ))}
          </div>
          <button
            className="button button-green modal-primary"
            onClick={state.phase === "gameOver" ? onNewGame : nextRound}
          >
            {state.phase === "gameOver" ? t("Nowa partia") : t("Następne rozdanie")}
            <ArrowRight size={16} />
          </button>
        </Modal>
      )}
    </div>
  );
}