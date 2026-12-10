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
  makaoCanExtendSequence,
  makaoDrawCount,
  makaoLegalCards,
  makaoNeedsChoice,
  makaoReducer,
  makaoRequiredSuit,
  MAKAO_RANKS,
  type MakaoAction,
  type MakaoGameState,
  type MakaoPlayChoices,
} from "./makao";
import { loadMakaoGame, saveMakaoGame } from "./storage";
import { Avatar, getAvatarForPlayer } from "../utils/avatars";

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
  /** Kolor po Asie / Jokerze-Asie. */
  suit?: Suit;
  /** Żądana ranga po Walecie / Jokerze-Walecie. */
  rank?: Rank;
}

/** Otwarty wybór efektu (kolor Asa albo ranga Waleta). */
interface PendingChoice {
  card: Card;
  suit?: Suit;
  rank?: Rank;
  stage: "suit" | "rank";
}

function seatTypeLabel(type: string, difficulty: AIDifficulty): string {
  if (type === "human") return "Ty";
  if (type === "remote") return "Wi-Fi";
  return `AI · ${AI_DIFFICULTY_LABELS[difficulty]}`;
}

function MakaoHiddenHand({ count }: { count: number }) {
  return (
    <div
      className="hidden-hand makao-hidden-hand"
      aria-label={`${count} zakrytych kart`}
    >
      {Array.from({ length: count }, (_, index) => (
        <span className="hidden-card" key={index}>
          <CardBack />
        </span>
      ))}
    </div>
  );
}

function MakaoOpponent({
  name,
  cards,
  type,
  difficulty,
  active,
  seat,
}: {
  name: string;
  cards: number;
  type: string;
  difficulty: AIDifficulty;
  active: boolean;
  seat: number;
}) {
  return (
    <section
      className={`makao-opponent ${active ? "is-active" : ""}`}
      aria-label={`${name}: ${cards} kart, ${seatTypeLabel(type, difficulty)}`}
    >
      <div className="makao-opponent-head">
        <Avatar player={seat} avatar={getAvatarForPlayer(name)} small />
        <div className="player-seat-copy">
          <strong>{name}</strong>
          <small>{seatTypeLabel(type, difficulty)}</small>
        </div>
        <span className="seat-score" title="Liczba kart">
          {cards}
        </span>
      </div>
      <MakaoHiddenHand count={cards} />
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
  /** Karty wybrane w tym ruchu — sekwencja wysyłana jednym zagraniem. */
  const [pendingPlays, setPendingPlays] = useState<PendingPlay[]>([]);
  const [choice, setChoice] = useState<PendingChoice | null>(null);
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
    setPendingPlays([]);
    setChoice(null);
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
  const pendingIds = useMemo(
    () => pendingPlays.map((play) => play.card.id),
    [pendingPlays],
  );
  const legalIds = useMemo(() => {
    if (!myTurn) return new Set<string>();
    const cards =
      pendingIds.length === 0
        ? makaoLegalCards(state, humanSeat)
        : myHand.filter((card) =>
            makaoCanExtendSequence(state, humanSeat, pendingIds, card),
          );
    return new Set(cards.map((card) => card.id));
  }, [state, myTurn, humanSeat, myHand, pendingIds]);
  const topCard = state.discard[state.discard.length - 1];
  const drawCount = makaoDrawCount(state);
  const requiredSuit = makaoRequiredSuit(state);
  const opponents = Array.from({ length: state.playerCount }, (_, seat) => seat)
    .filter((seat) => seat !== humanSeat);
  const recentEvents = [...state.log].slice(-6).reverse();
  const declared = state.makaoDeclared[humanSeat];
  const gameOver = state.phase === "gameOver";

  function submitSequence(plays: PendingPlay[]) {
    if (!plays.length) return;
    const cardIds = plays.map((play) => play.card.id);
    if (plays.length === 1) {
      const action: MakaoAction = {
        type: "PLAY",
        player: humanSeat,
        cardId: cardIds[0],
      };
      if (plays[0].suit) action.suit = plays[0].suit;
      if (plays[0].rank) action.rank = plays[0].rank;
      dispatch(action);
    } else {
      const choices = plays.map((play) => {
        const step: MakaoPlayChoices = {};
        if (play.suit) step.suit = play.suit;
        if (play.rank) step.rank = play.rank;
        return step;
      });
      dispatch({ type: "PLAY_MULTIPLE", player: humanSeat, cardIds, choices });
    }
    setPendingPlays([]);
    setChoice(null);
  }

  /** Czy po wybranych kartach da się dołożyć jeszcze kartę w tym ruchu. */
  function canExtend(plays: PendingPlay[]): boolean {
    const ids = plays.map((play) => play.card.id);
    return myHand.some(
      (card) =>
        !ids.includes(card.id) &&
        makaoCanExtendSequence(state, humanSeat, ids, card),
    );
  }

  function addPlay(play: PendingPlay) {
    const next = [...pendingPlays, play];
    setPendingPlays(next);
    // Jedna oczywista karta bez możliwej kontynuacji = od razu zagranie.
    if (!canExtend(next)) submitSequence(next);
  }

  function onCardClick(card: Card) {
    if (!myTurn) return;
    if (pendingIds.includes(card.id)) {
      setPendingPlays((plays) =>
        plays.filter((play) => play.card.id !== card.id),
      );
      return;
    }
    if (!legalIds.has(card.id)) return;
    const needs = makaoNeedsChoice(state, card);
    if (needs.suit) {
      setChoice({ card, stage: "suit", suit: makaoRequiredSuit(state) });
      return;
    }
    if (needs.rank) {
      setChoice({ card, stage: "rank" });
      return;
    }
    addPlay({ card });
  }

  function confirmChoice() {
    if (!choice) return;
    const play: PendingPlay = { card: choice.card };
    if (choice.suit) play.suit = choice.suit;
    if (choice.rank) play.rank = choice.rank;
    setChoice(null);
    addPlay(play);
  }

  const choiceNotice = choice
    ? choice.stage === "suit"
      ? "Wybierz kolor obowiązujący kolejnych graczy."
      : "Wybierz rangę, której żądasz od następnego gracza."
    : "";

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

          <div className={`makao-opponents count-${opponents.length}`}>
            {opponents.length === 3 ? (
              <>
                <MakaoOpponent
                  key={opponents[0]}
                  seat={opponents[0]}
                  name={state.playerNames[opponents[0]]}
                  cards={state.hands[opponents[0]].length}
                  type={state.playerTypes[opponents[0]]}
                  difficulty={state.difficulty[opponents[0]] ?? "hard"}
                  active={state.phase === "playing" && state.turn === opponents[0]}
                />
                <div className="makao-opponents-sides">
                  {opponents.slice(1).map((seat) => (
                    <MakaoOpponent
                      key={seat}
                      seat={seat}
                      name={state.playerNames[seat]}
                      cards={state.hands[seat].length}
                      type={state.playerTypes[seat]}
                      difficulty={state.difficulty[seat] ?? "hard"}
                      active={state.phase === "playing" && state.turn === seat}
                    />
                  ))}
                </div>
              </>
            ) : (
              opponents.map((seat) => (
                <MakaoOpponent
                  key={seat}
                  seat={seat}
                  name={state.playerNames[seat]}
                  cards={state.hands[seat].length}
                  type={state.playerTypes[seat]}
                  difficulty={state.difficulty[seat] ?? "hard"}
                  active={state.phase === "playing" && state.turn === seat}
                />
              ))
            )}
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
                disabled={
                  myTurn &&
                  !legalIds.has(card.id) &&
                  !pendingIds.includes(card.id)
                }
                selected={pendingIds.includes(card.id)}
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
              disabled={myHand.length !== 1 || declared}
              onClick={() =>
                dispatch({ type: "DECLARE_MAKAO", player: humanSeat })
              }
              title={'Zgłoś „Makao!” przy ostatniej karcie'}
            >
              Makao! <Flag size={15} />
            </button>
            {pendingPlays.length > 0 ? (
              <>
                <button
                  className="button button-green"
                  onClick={() => submitSequence(pendingPlays)}
                  title="Wyłóż wybrane karty jednym ruchem"
                >
                  Zatwierdź ruch ({pendingPlays.length}) <Check size={15} />
                </button>
                <button
                  className="button button-outline"
                  onClick={() => setPendingPlays([])}
                  title="Wyczyść wybrane karty"
                >
                  Anuluj
                </button>
              </>
            ) : (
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
            )}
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
            wybiera kolor. Joker kopiuje wierzch stosu. Przy jednej karcie
            zgłoś „Makao!".
          </p>
        </section>
      </aside>

      {choice && (
        <Modal
          title={choiceNotice}
          subtitle="Wybór dotyczy tylko tego zagrania."
          onClose={() => setChoice(null)}
        >
          {choice.stage === "suit" && (
            <div className="makao-choice-grid" role="radiogroup" aria-label="Kolor">
              {(["spades", "hearts", "clubs", "diamonds"] as Suit[]).map(
                (suit) => (
                  <button
                    key={suit}
                    type="button"
                    role="radio"
                    aria-checked={choice.suit === suit}
                    className={`makao-choice ${choice.suit === suit ? "selected" : ""}`}
                    onClick={() => setChoice({ ...choice, suit })}
                  >
                    <SuitIcon suit={suit} size={16} /> {SUIT_NAMES[suit]}
                  </button>
                ),
              )}
            </div>
          )}
          {choice.stage === "rank" && (
            <div className="makao-choice-grid" role="radiogroup" aria-label="Żądana ranga">
              {MAKAO_RANKS.map((rank) => (
                <button
                  key={rank}
                  type="button"
                  role="radio"
                  aria-checked={choice.rank === rank}
                  className={`makao-choice ${choice.rank === rank ? "selected" : ""}`}
                  onClick={() => setChoice({ ...choice, rank })}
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
              onClick={() => setChoice(null)}
            >
              Anuluj
            </button>
            <button
              type="button"
              className="button button-green"
              onClick={confirmChoice}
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
