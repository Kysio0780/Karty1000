import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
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
import { type Difficulty } from "../game";import { CardBack, PlayingCard } from "../components/Cards";
import Modal from "../components/Modal";
import {
  choosePanAIAction,
  panLettersLabel,
  panLegalPlays,
  panRankValue,
  panReducer,
  panStackTop,
  panTakeCount,
  PAN_LETTERS,
  type PanAction,
  type PanGameState,
} from "./pan";
import { loadPanGame, savePanGame } from "./storage";

const speedDelay = { slow: 1500, normal: 900, fast: 350 };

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
      <span className="sr-only">litery: {panLettersLabel(letters)}</span>
    </span>
  );
}

function PanSeat({
  name,
  player,
  cards,
  letters,
  active,
  isHuman,
}: {
  name: string;
  player: number;
  cards: number;
  letters: number;
  active: boolean;
  isHuman: boolean;
}) {
  return (
    <div
      className={`player-seat seat-${player} ${active ? "pan-seat-active" : ""}`}
    >
      <div className="player-identity">
        <div className="avatar-wrap">
          <span className={`avatar avatar-${player}`}>
            {isHuman ? (
              <Hand size={23} strokeWidth={1.5} />
            ) : (
              <UsersRound size={23} strokeWidth={1.5} />
            )}
          </span>
        </div>
        <div className="player-name">
          <strong>
            {name}
            {!isHuman && <span className="computer-label"> AI</span>}
          </strong>
          <PanLetters letters={letters} />
        </div>
      </div>
      <div className="hidden-hand" aria-label={`${cards} kart w ręku`}>
        {Array.from({ length: Math.min(cards, 8) }, (_, index) => (
          <div className="hidden-card" key={index}>
            <CardBack />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PanTable({
  playerName,
  difficulty,
  speed = "normal",
  onNewGame,
  onProgressChange,
  link,
}: {
  playerName: string;
  difficulty: Difficulty;
  speed?: "slow" | "normal" | "fast";
  onNewGame: () => void;
  onProgressChange?: (inProgress: boolean) => void;
  /**
   * Tryb „Przez Wi-Fi": stan i ruchy przychodzą z połączenia (host = źródło
   * prawdy), więc stół nie ładuje ani nie zapisuje własnej partii.
   */
  link?: {
    state: PanGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    send: (action: PanAction) => void;
  };
}) {
  const [localState, localDispatch] = useReducer(
    (previous: PanGameState, action: PanAction) => panReducer(previous, action),
    undefined,
    () => loadPanGame(playerName, difficulty),
  );
  const state = link ? link.state : localState;
  const dispatch = useCallback(
    (action: PanAction) => {
      if (link) link.send(action);
      else localDispatch(action);
    },
    [link],
  );
  const humanSeat = link ? link.localSeat : 0;
  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    if (link) return;
    setSaved(savePanGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase === "playing");
  }, [state.phase, onProgressChange]);

  // AI opponents play one after another with a short thinking delay.
  // W trybie Wi-Fi AI prowadzi host w transporcie — stół nic nie planuje.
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
  // Miejsca przeciwników: wszystko poza własnym (kolejność ekranowa 1, 2).
  const opponentSeats = [0, 1, 2].filter(
    (seat) => seat !== humanSeat && seat < state.playerCount,
  );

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

  const resultTitle =
    state.phase === "gameOver"
      ? state.winner !== null
        ? `${state.playerNames[state.winner]} wygrywa partię.`
        : "Koniec partii."
      : state.result?.letter !== null && state.result?.letter !== undefined
        ? `${state.playerNames[state.result.letter]} dostaje literę ${PAN_LETTERS[Math.max(0, state.result.letterIndex)]}.`
        : "Rozdanie bez litery.";
  const resultSubtitle =
    state.phase === "gameOver"
      ? "Ktoś zebrał komplet P-A-N. Czas na nową partię."
      : state.result?.letter !== null && state.result?.letter !== undefined
        ? `Rozdanie ${state.round} rozstrzygnięte. Litery zostają przy graczach do końca partii.`
        : `Rozdanie ${state.round} skończyło się bez litery — wszyscy wyszli z kart.`;

  return (
    <div className="game-layout">
      <section className="play-column" aria-label="Stół do gry w Pana">
        <div className="section-heading">
          <h2>
            Twój stolik<span className="table-mode">Pan</span>
          </h2>
          <span className="round-number">
            Rozdanie {String(state.round).padStart(2, "0")}
          </span>
        </div>

        <motion.div
          className="game-table pan-table"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65 }}
        >
          <div className="table-texture" />
          <div className="table-ring" />
          <div className="table-ring inner-ring" />
          <div className="table-topbar">
            <span>
              <UsersRound size={13} />
              STÓŁ DLA TROJGA
            </span>
            <div className="table-trump-status">
              <span className="table-trump-item">
                9 &lt; 10 &lt; W &lt; D &lt; K &lt; A
              </span>
            </div>
            <div className="table-tool-group">
              <button
                className="pan-rules-toggle"
                onClick={onNewGame}
                title="Nowa partia w Pana"
                aria-label="Nowa partia w Pana"
              >
                <RotateCcw size={15} />
              </button>
            </div>
          </div>
          <div className="table-round-target" aria-live="polite">
            Stos: <strong>{state.stack.length}</strong> · weź {takeCount}
          </div>

          {opponentSeats.map((seat, index) => (
            <PanSeat
              key={seat}
              name={state.playerNames[seat]}
              player={index + 1}
              cards={state.hands[seat].length}
              letters={state.letters[seat]}
              active={state.phase === "playing" && state.turn === seat}
              isHuman={link ? link.humanSeats.includes(seat) : false}
            />
          ))}
          <div className="table-watermark" aria-hidden="true">
            pan<span>.</span>
            <small>KTO OSTATNI, TEN ZBIERA LITERY</small>
          </div>

          <div className="table-center pan-stack-center">
            <span className="table-eyebrow">WIERZCH STOSU</span>
            <div className="pan-stack" aria-label="Stos kart">
              {state.stack.slice(-6).map((card, index, shown) => {
                const isTop = index === shown.length - 1;
                return (
                  <motion.div
                    key={card.id}
                    className={`pan-stack-card ${isTop ? "is-top" : ""}`}
                    style={{
                      rotate: (index - (shown.length - 1) / 2) * 5,
                      x: (index - (shown.length - 1) / 2) * 9,
                      // Jawny z-index: kolejność malowania = kolejność stosu.
                      // Bez tego karta ze środka kaskady (rotate 0 → transform:
                      // none) nie tworzy własnego kontekstu nakładania i jej
                      // wewnętrzny z-index: 1 z PlayingCard wychodzi ponad
                      // wierzchnią kartę.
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
                ? "Na stole leży tylko 9♥ — każda karta wchodzi"
                : `Musisz wyłożyć ${topCard.rank} lub starszą kartę`}
            </span>
          </div>

          <div
            className={`human-hand ${state.hands[humanSeat].length > 8 ? "hand-large" : ""}`}
            aria-label="Twoje karty"
          >
            {state.hands[humanSeat].map((card, index) => {
              const selectedCard = selected.includes(card.id);
              const legal = plays.some(
                (play) =>
                  play.kind === "single" &&
                  play.cards[0].id === card.id,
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

          <div className={`human-seat ${myTurn ? "your-turn" : ""}`}>
            <span className="avatar avatar-0 avatar-small">
              <Hand size={17} strokeWidth={1.5} />
            </span>
            <strong>{state.playerNames[humanSeat]}</strong>
            <PanLetters letters={state.letters[humanSeat]} />
            <span className="human-seat-divider" />
            <span className="human-status">
              {myTurn
                ? "Twój ruch"
                : state.phase === "playing"
                  ? `${state.playerNames[state.turn]} myśli…`
                  : "Rozdanie zakończone"}
            </span>
          </div>

          <div className="table-bottom-left">
            <Layers size={12} />
            9♥ ZOSTAJE NA SPODZIE
          </div>
          <div className="table-bottom-right">
            {state.playerNames[humanSeat]}: {state.letters[humanSeat]}/3 liter
          </div>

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
                  ? "Stos ma tylko 9♥ — bierzesz na czysto"
                  : `Bierzesz ${takeCount} wierzchnie karty`
              }
            >
              <RotateCcw size={15} />
              Weź {takeCount}
            </button>
            <button
              className="button button-gold"
              disabled={!myTurn || !canPlayGroup}
              onClick={() => playSelected("group")}
              title="Wyłóż czwórkę (albo trzy 9 na gołej 9♥)"
            >
              Wyłóż {selected.length > 1 ? selected.length : 4}
              <Layers size={15} />
            </button>
            <button
              className="button button-gold"
              disabled={!myTurn || !canPlayCard}
              onClick={() => playSelected("single")}
            >
              Zagraj kartę
              <ArrowRight size={15} />
            </button>
          </div>
        </motion.div>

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
                  ? "Rozdanie rozstrzygnięte"
                  : myTurn
                    ? "Twój ruch"
                    : "Przeciwnicy grają"}
                {myTurn && !roundOver && (
                  <span className="action-live-dot" />
                )}
              </h3>
              <p>
                {roundOver
                  ? "Zobacz litery i ruszaj do kolejnego rozdania."
                  : myTurn
                    ? plays.length
                      ? "Wybierz kartę (albo czwórkę) i połóż ją na stosie. Możesz też wziąć karty."
                      : "Nie masz czego wyłożyć — weź karty ze stosu."
                    : "Poczekaj, aż kolej wróci do Ciebie."}
              </p>
            </div>
          </div>
        </div>

        <footer className="table-footer">
          <span>
            <Check size={13} />
            {link
              ? link.connected
                ? "Gra przez Wi-Fi — partia nie jest zapisywana lokalnie"
                : "Łączenie przez Wi-Fi…"
              : saved
                ? "Twoja partia zapisuje się automatycznie"
                : "Zapis niedostępny w tej przeglądarce"}
          </span>
          <span>Pan: kto ostatni, ten zbiera litery.</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label="Litery i przebieg partii">
        <section className="score-section">
          <div className="aside-heading">
            <h2>Przy stoliku</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>GRACZ</span>
            <span>KARTY</span>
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
                    {player === humanSeat && <span> to Ty</span>}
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
              Komplet <strong>P-A-N</strong> kończy partię.
            </span>
          </div>
        </section>

        <section className={`activity-section ${"activity-open"}`}>
          <div className="aside-heading">
            <h2>Przebieg partii</h2>
          </div>
          <div className="activity-list" aria-live="polite">
            {recentEvents.map((event, index) => (
              <div
                className={`activity-item event-${event.kind === "letter" ? "meld" : "info"} ${index === 0 ? "latest-event" : ""}`}
                key={event.id}
              >
                <span className="activity-bullet" />
                <p>{event.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="table-tip pan-tip">
          <span className="eyebrow">JAK GRAĆ</span>
          <h3>Wyjść z kart pierwszy.</h3>
          <p>
            Kładź kartę równą lub starszą od wierzchu stosu. Zamiast jednej
            karty możesz wyłożyć czwórkę. Gdy nie możesz — bierzesz trzy karty.
            Kto zostanie z kartami, zbiera litery P, A, N.
          </p>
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
                <span>{name}</span>
                <PanLetters letters={state.letters[player]} />
              </div>
            ))}
          </div>
          <button
            className="button button-green modal-primary"
            onClick={state.phase === "gameOver" ? onNewGame : nextRound}
          >
            {state.phase === "gameOver" ? "Nowa partia" : "Następne rozdanie"}
            <ArrowRight size={16} />
          </button>
        </Modal>
      )}
    </div>
  );
}
