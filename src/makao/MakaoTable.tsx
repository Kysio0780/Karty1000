import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  Check,
  Crown,
  Flag,
  Hand,
  RotateCcw,
  UsersRound,
  Wifi,
} from "lucide-react";
import {
  AI_DIFFICULTY_LABELS,
  RANK_NAMES,
  SUIT_NAMES,
  type AIDifficulty,
  type Card,
  type Difficulty,
  type Rank,
  type Suit,
} from "../game";
import { CardBack, PlayingCard } from "../components/Cards";
import Modal from "../components/Modal";
import SuitIcon from "../components/SuitIcon";
import {
  chooseMakaoAIAction,
  makaoDrawCount,
  makaoJokerRanks,
  makaoJokerSuitAllowed,
  makaoLegalCards,
  makaoNeedsChoice,
  makaoReducer,
  makaoRequiredSuit,
  MAKAO_RANKS,
  type MakaoAction,
  type MakaoGameState,
} from "./makao";
import { loadMakaoGame, saveMakaoGame } from "./storage";

const speedDelay = { slow: 1500, normal: 900, fast: 350 };

export interface MakaoTableLink {
  state: MakaoGameState;
  localSeat: number;
  connected: boolean;
  send: (action: MakaoAction) => void;
  /** Host: ile sekund do przejęcia miejsca Wi-Fi przez AI. */
  disconnectSeconds?: number | null;
}

interface PendingPlay {
  card: Card;
  jokerRank?: Rank;
  jokerSuit?: Suit;
  suit?: Suit;
  rank?: Rank;
  stage: "joker" | "suit" | "rank";
}

function seatTypeLabel(type: string, difficulty: AIDifficulty): string {
  if (type === "human") return "Ty";
  if (type === "remote") return "Wi-Fi";
  return `AI · ${AI_DIFFICULTY_LABELS[difficulty]}`;
}

function MakaoOpponent({
  name,
  cards,
  type,
  difficulty,
  active,
}: {
  name: string;
  cards: number;
  type: string;
  difficulty: AIDifficulty;
  active: boolean;
}) {
  return (
    <section
      className={`makao-opponent ${active ? "is-active" : ""}`}
      aria-label={`${name}: ${cards} kart, ${seatTypeLabel(type, difficulty)}`}
    >
      <span className="avatar avatar-small avatar-1">
        {type === "remote" ? <Wifi size={16} /> : <Crown size={16} />}
      </span>
      <div className="player-seat-copy">
        <strong>{name}</strong>
        <small>{seatTypeLabel(type, difficulty)}</small>
      </div>
      <span className="seat-score" title="Liczba kart">
        {cards}
      </span>
    </section>
  );
}

export default function MakaoTable({
  playerName,
  difficulty,
  speed,
  playerCount = 3,
  opponentTypes = [],
  opponentLevels = [],
  onNewGame,
  onProgressChange,
  link,
}: {
  playerName: string;
  difficulty: Difficulty;
  speed: "slow" | "normal" | "fast";
  playerCount?: number;
  opponentTypes?: ("ai" | "remote")[];
  opponentLevels?: AIDifficulty[];
  onNewGame: () => void;
  onProgressChange?: (inProgress: boolean) => void;
  link?: MakaoTableLink;
}) {
  const [localState, setLocalState] = useState<MakaoGameState>(() =>
    loadMakaoGame(
      playerName,
      difficulty,
      playerCount,
      opponentTypes,
      opponentLevels,
    ),
  );
  const state = link ? link.state : localState;
  const dispatch = useCallback(
    (action: MakaoAction) => {
      if (link) {
        link.send(action);
        return;
      }
      setLocalState((previous) => makaoReducer(previous, action));
    },
    [link],
  );
  const humanSeat = link ? link.localSeat : 0;
  const [pending, setPending] = useState<PendingPlay | null>(null);
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    if (link) return;
    setSaved(saveMakaoGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase === "playing");
  }, [state.phase, onProgressChange]);

  // AI gra po kolei (lokalnie albo u hosta w transporcie).
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing") return;
    const seat = state.turn;
    if (state.playerTypes[seat] !== "ai") return;
    const timer = window.setTimeout(() => {
      const action = chooseMakaoAIAction(
        state,
        seat,
        state.difficulty[seat] ?? "hard",
      );
      if (action) dispatch(action);
    }, Math.max(650, speedDelay[speed]));
    return () => window.clearTimeout(timer);
  }, [state, speed, link, dispatch]);

  useEffect(() => {
    setPending(null);
  }, [state.turn, state.phase]);

  const myTurn =
    state.phase === "playing" &&
    state.turn === humanSeat &&
    // Host gra dalej po rozłączeniu gościa (po 10 s miejsce przejmuje AI);
    // gość czeka na własne połączenie, bo jego miejsce to „remote".
    (!link ||
      link.connected ||
      state.playerTypes[humanSeat] === "human");
  const myHand = state.hands[humanSeat] ?? [];
  const legalIds = useMemo(
    () =>
      new Set(
        (myTurn ? makaoLegalCards(state, humanSeat) : []).map(
          (card) => card.id,
        ),
      ),
    [state, myTurn, humanSeat],
  );
  const topCard = state.discard[state.discard.length - 1];
  const drawCount = makaoDrawCount(state);
  const requiredSuit = makaoRequiredSuit(state);
  const opponents = Array.from({ length: state.playerCount }, (_, seat) => seat)
    .filter((seat) => seat !== humanSeat);
  const recentEvents = [...state.log].slice(-6).reverse();
  const declared = state.makaoDeclared[humanSeat];
  const gameOver = state.phase === "gameOver";

  function submitPlay(play: PendingPlay) {
    const action: MakaoAction = {
      type: "PLAY",
      player: humanSeat,
      cardId: play.card.id,
    };
    if (play.jokerRank) action.jokerRank = play.jokerRank;
    if (play.jokerSuit) action.jokerSuit = play.jokerSuit;
    if (play.suit) action.suit = play.suit;
    if (play.rank) action.rank = play.rank;
    dispatch(action);
    setPending(null);
  }

  function onCardClick(card: Card) {
    if (!myTurn) return;
    if (!legalIds.has(card.id)) return;
    const needs = makaoNeedsChoice(state, card);
    if (needs.joker) {
      const ranks = makaoJokerRanks(state);
      const jokerRank = ranks[0] ?? "A";
      const jokerSuit: Suit =
        state.drawPenalty > 0 && jokerRank === "K" ? "hearts" : "spades";
      setPending({ card, jokerRank, jokerSuit, stage: "joker" });
      return;
    }
    if (needs.suit) {
      setPending({ card, stage: "suit" });
      return;
    }
    if (needs.rank) {
      setPending({ card, stage: "rank" });
      return;
    }
    submitPlay({ card, stage: "suit" });
  }

  function confirmPending() {
    if (!pending) return;
    if (pending.jokerRank) {
      if (pending.jokerRank === "A") {
        if (!pending.suit) {
          setPending({ ...pending, stage: "suit" });
          return;
        }
      }
      if (pending.jokerRank === "J") {
        if (!pending.rank) {
          setPending({ ...pending, stage: "rank" });
          return;
        }
      }
    }
    submitPlay(pending);
  }

  const pendingNotice = pending
    ? pending.stage === "joker"
      ? "Wybierz tożsamość Jokera (rangę i kolor)."
      : pending.stage === "suit"
        ? "Wybierz kolor obowiązujący kolejnych graczy."
        : "Wybierz rangę, której żądasz od następnego gracza."
    : "";

  const jokerRanks = pending?.jokerRank
    ? makaoJokerRanks(state)
    : [];
  const jokerSuits: Suit[] = pending
    ? (["spades", "hearts", "clubs", "diamonds"] as Suit[]).filter((suit) =>
        pending.jokerRank
          ? makaoJokerSuitAllowed(state, pending.jokerRank, suit)
          : true,
      )
    : [];

  const resultTitle =
    gameOver && state.winner !== null
      ? `${state.playerNames[state.winner]} wygrywa partię!`
      : "Koniec partii.";

  return (
    <div className="game-layout">
      <section className="play-column" aria-label="Stół do gry w Makao">
        <div className="section-heading">
          <h2>
            Twój stolik<span className="table-mode">Makao</span>
          </h2>
          <span className="round-number">
            {state.playerCount} miejsc · 5 kart na rękę
          </span>
        </div>

        <motion.div
          className="game-table pan-table makao-table"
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
              STÓŁ DLA {state.playerCount === 2 ? "DWOJGA" : state.playerCount === 3 ? "TROJGA" : "CZWORGA"}
            </span>
            <div className="table-trump-status">
              <span className="table-trump-item">
                <SuitIcon suit={requiredSuit} size={12} />
                <span className="trump-suit-name">
                  {SUIT_NAMES[requiredSuit]}
                </span>
              </span>
            </div>
            <div className="table-tool-group">
              <button
                className="pan-rules-toggle"
                onClick={onNewGame}
                title="Nowa partia w Makao"
                aria-label="Nowa partia w Makao"
              >
                <RotateCcw size={15} />
              </button>
            </div>
          </div>

          {link && link.disconnectSeconds !== null && link.disconnectSeconds !== undefined && (
            <div className="makao-disconnect" role="alert" aria-live="assertive">
              Gracz Wi-Fi rozłączony — AI przejmie jego miejsce za{" "}
              <strong>{link.disconnectSeconds} s</strong>.
            </div>
          )}

          <div className="table-round-target" aria-live="polite">
            {state.drawPenalty > 0 ? (
              <span>
                Kara doboru: <strong>{state.drawPenalty}</strong>
              </span>
            ) : state.requestedRank ? (
              <span>
                Żądany: <strong>{RANK_NAMES[state.requestedRank]}</strong>
              </span>
            ) : (
              <span>
                Stos doboru: <strong>{state.drawPile.length}</strong> · na stole{" "}
                <strong>
                  {RANK_NAMES[state.topRank]} {SUIT_NAMES[state.topSuit]}
                </strong>
              </span>
            )}
          </div>

          <div className="makao-opponents">
            {opponents.map((seat) => (
              <MakaoOpponent
                key={seat}
                name={state.playerNames[seat]}
                cards={state.hands[seat].length}
                type={state.playerTypes[seat]}
                difficulty={state.difficulty[seat] ?? "hard"}
                active={state.phase === "playing" && state.turn === seat}
              />
            ))}
          </div>

          <div className="table-watermark" aria-hidden="true">
            makao<span>.</span>
            <small>KTO PIERWSZY BEZ KART, WYGRYWA</small>
          </div>

          <div className="table-center makao-center">
            <div className="makao-center-row">
              <div className="makao-stack" aria-label="Stos odkryty">
                {topCard && (
                  <motion.div
                    key={topCard.id}
                    className="pan-stack-card makao-top-card"
                    initial={{ opacity: 0.9, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ type: "spring", stiffness: 220, damping: 22 }}
                  >
                    <PlayingCard card={topCard} />
                  </motion.div>
                )}
              </div>
              <div
                className="makao-draw"
                aria-label={`Stos doboru: ${state.drawPile.length} kart`}
              >
                <CardBack />
                <span className="makao-draw-count">{state.drawPile.length}</span>
                <small>dobierz {drawCount}</small>
              </div>
            </div>
            <span className="pan-stack-caption makao-stack-caption">
              {topCard?.rank === "Joker"
                ? `Joker jako ${RANK_NAMES[state.topRank]} ${SUIT_NAMES[state.topSuit]}`
                : `Wierzch: ${RANK_NAMES[state.topRank]} ${SUIT_NAMES[state.topSuit]}`}
              {state.drawPenalty > 0 ? ` · kara ${state.drawPenalty}` : ""}
            </span>
          </div>

          <div
            className={`human-hand ${myHand.length > 8 ? "hand-large" : ""}`}
            aria-label="Twoje karty"
          >
            {myHand.map((card, index) => (
              <PlayingCard
                key={card.id}
                card={card}
                index={index}
                total={myHand.length}
                interactive={myTurn}
                disabled={myTurn && !legalIds.has(card.id)}
                selected={false}
                onClick={() => onCardClick(card)}
              />
            ))}
          </div>

          <div className={`human-seat ${myTurn ? "your-turn" : ""}`}>
            <span className="avatar avatar-0 avatar-small">
              <Hand size={17} strokeWidth={1.5} />
            </span>
            <strong>{state.playerNames[humanSeat]}</strong>
            <span className="human-seat-divider" />
            <span className="human-status">
              {gameOver
                ? "Partia zakończona"
                : myTurn
                  ? "Twój ruch"
                  : `${state.playerNames[state.turn]} myśli…`}
            </span>
          </div>

          <div className="action-buttons pan-actions makao-actions">
            <button
              className="button button-outline"
              disabled={!myTurn}
              onClick={() => dispatch({ type: "DRAW", player: humanSeat })}
              title={
                state.drawPenalty > 0
                  ? `Bierzesz całą pulę (${state.drawPenalty}) i tracisz turę`
                  : state.requestedRank
                    ? "Bierzesz 2 karty i pauzujesz"
                    : "Dobierasz 1 kartę i kończysz ruch"
              }
            >
              <RotateCcw size={15} />
              Dobierz {drawCount}
            </button>
            <button
              className={`button ${declared ? "button-outline" : "button-gold"}`}
              disabled={!myTurn || myHand.length !== 1 || declared}
              onClick={() =>
                dispatch({ type: "DECLARE_MAKAO", player: humanSeat })
              }
              title={'Zgłoś „Makao!” przy ostatniej karcie'}
            >
              Makao! <Flag size={15} />
            </button>
            <button
              className="button button-gold"
              disabled={!myTurn || legalIds.size === 0}
              onClick={() => {
                const first = myHand.find((card) => legalIds.has(card.id));
                if (first) onCardClick(first);
              }}
              title="Zagraj pierwszą legalną kartę"
            >
              Zagraj <ArrowRight size={15} />
            </button>
          </div>
        </motion.div>

        <div
          className={`action-dock ${myTurn ? "dock-active" : ""} ${gameOver ? "dock-round-over" : ""}`}
        >
          <div className="action-copy">
            <span className="action-icon">
              {gameOver ? (
                <Flag size={21} strokeWidth={1.6} />
              ) : (
                <Crown size={21} strokeWidth={1.6} />
              )}
            </span>
            <div aria-live="polite">
              <h3>
                {gameOver
                  ? "Partia rozstrzygnięta"
                  : myTurn
                    ? "Twój ruch"
                    : "Przeciwnicy grają"}
                {myTurn && !gameOver && <span className="action-live-dot" />}
              </h3>
              <p>
                {gameOver
                  ? "Kto pierwszy wyszedł z kart, wygrywa."
                  : myTurn
                    ? state.drawPenalty > 0
                      ? `Dołóż 2, 3 lub K♥ albo dobierz ${state.drawPenalty} kart.`
                      : state.requestedRank
                        ? `Zagraj ${RANK_NAMES[state.requestedRank]}, Waleta albo dobierz 2 karty.`
                        : "Kliknij kartę zgodną kolorem lub rangą. Gdy nic nie pasuje — dobierz."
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
          <span>Makao: jedno rozdanie = partia.</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label="Przy stoliku i przebieg partii">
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
            {state.playerNames.map((name, seat) => (
              <div
                className={`score-row ${seat === humanSeat ? "your-score" : ""}`}
                key={seat}
              >
                <span className="score-position">
                  {String(seat + 1).padStart(2, "0")}
                </span>
                <div className="score-name">
                  <strong>
                    {name}
                    {seat === humanSeat && <span> to Ty</span>}
                  </strong>
                  <small>
                    {seatTypeLabel(
                      state.playerTypes[seat],
                      state.difficulty[seat] ?? "hard",
                    )}
                  </small>
                </div>
                <strong className="score-value">
                  {state.hands[seat].length}
                </strong>
              </div>
            ))}
          </div>
          <div className="score-goal">
            <Flag size={13} />
            <span>
              Pierwszy bez kart wygrywa. Przy 1 karcie zgłoś{" "}
              <strong>„Makao!"</strong>.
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
                className={`activity-item event-${event.kind === "win" || event.kind === "penalty" ? "meld" : "info"} ${index === 0 ? "latest-event" : ""}`}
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
          <h3>Pozbądź się kart pierwszy.</h3>
          <p>
            Kładź kartę tego samego koloru albo tej samej rangi. 2, 3 i K♥
            nakładają karę doboru, czwórka pauzuje, Walet żąda rangi, As
            wybiera kolor. Joker przejmuje dowolną kartę. Przy jednej karcie
            zgłoś „Makao!".
          </p>
        </section>
      </aside>

      {pending && (
        <Modal
          title={pendingNotice}
          subtitle="Wybór dotyczy tylko tego zagrania."
          onClose={() => setPending(null)}
        >
          {pending.stage === "joker" && (
            <div className="makao-choice-grid" role="radiogroup" aria-label="Ranga Jokera">
              {jokerRanks.map((rank) => (
                <button
                  key={rank}
                  type="button"
                  role="radio"
                  aria-checked={pending.jokerRank === rank}
                  className={`makao-choice ${pending.jokerRank === rank ? "selected" : ""}`}
                  onClick={() => {
                    const suits = (["spades", "hearts", "clubs", "diamonds"] as Suit[]).filter(
                      (suit) => makaoJokerSuitAllowed(state, rank, suit),
                    );
                    setPending({
                      ...pending,
                      jokerRank: rank,
                      jokerSuit: suits.includes(pending.jokerSuit ?? "spades")
                        ? pending.jokerSuit
                        : suits[0],
                    });
                  }}
                >
                  {RANK_NAMES[rank]}
                </button>
              ))}
            </div>
          )}
          {(pending.stage === "joker" || pending.stage === "suit") && (
            <div className="makao-choice-grid" role="radiogroup" aria-label="Kolor">
              {(pending.stage === "joker" ? jokerSuits : (["spades", "hearts", "clubs", "diamonds"] as Suit[])).map(
                (suit) => {
                  const selected =
                    pending.stage === "joker"
                      ? pending.jokerSuit === suit
                      : pending.suit === suit;
                  return (
                    <button
                      key={suit}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`makao-choice ${selected ? "selected" : ""}`}
                      onClick={() =>
                        setPending(
                          pending.stage === "joker"
                            ? { ...pending, jokerSuit: suit }
                            : { ...pending, suit },
                        )
                      }
                    >
                      <SuitIcon suit={suit} size={16} /> {SUIT_NAMES[suit]}
                    </button>
                  );
                },
              )}
            </div>
          )}
          {pending.stage === "rank" && (
            <div className="makao-choice-grid" role="radiogroup" aria-label="Żądana ranga">
              {MAKAO_RANKS.map((rank) => (
                <button
                  key={rank}
                  type="button"
                  role="radio"
                  aria-checked={pending.rank === rank}
                  className={`makao-choice ${pending.rank === rank ? "selected" : ""}`}
                  onClick={() => setPending({ ...pending, rank })}
                >
                  {RANK_NAMES[rank]}
                </button>
              ))}
            </div>
          )}
          <div className="modal-actions">
            <button
              type="button"
              className="button button-outline"
              onClick={() => setPending(null)}
            >
              Anuluj
            </button>
            <button
              type="button"
              className="button button-green"
              onClick={confirmPending}
            >
              Zagraj <ArrowRight size={16} />
            </button>
          </div>
        </Modal>
      )}

      {gameOver && (
        <Modal
          title={resultTitle}
          subtitle="Jedno rozdanie = partia. Bez punktacji."
          onClose={onNewGame}
        >
          <div className="pan-result">
            {state.playerNames.map((name, seat) => (
              <div
                className={`pan-result-row ${seat === state.winner ? "is-winner" : ""}`}
                key={seat}
              >
                <span>{name}</span>
                <strong>{state.hands[seat].length} kart</strong>
              </div>
            ))}
          </div>
          <button
            className="button button-green modal-primary"
            onClick={onNewGame}
          >
            Nowa partia
            <ArrowRight size={16} />
          </button>
        </Modal>
      )}
    </div>
  );
}
