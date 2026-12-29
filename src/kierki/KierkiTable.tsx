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
  Heart,
  RotateCcw,
  Send,
  UsersRound,
} from "lucide-react";
import { type AIDifficulty, type Difficulty } from "../game";
import { PlayingCard } from "../components/Cards";
import Modal from "../components/Modal";
import { TableLayout } from "../components/TableLayout";
import { getAvatarForPlayer } from "../utils/avatars";
import {
  chooseKierkiAIAction,
  chooseKierkiPass,
  kierkiCardPoints,
  kierkiLegalCards,
  kierkiPassDirectionLabel,
  kierkiPassTarget,
  kierkiReducer,
  KIERKI_HAND_SIZE,
  KIERKI_LIMIT,
  KIERKI_PASS_COUNT,
  KIERKI_TOTAL_POINTS,
  type KierkiAction,
  type KierkiGameState,
} from "./kierki";
import { loadKierkiGame, saveKierkiGame } from "./storage";
import { TrophyIcon } from "../components/TrophyIcon";
import { competitionRanks, trophyRank } from "../utils/trophies";
import { t, tr } from "../i18n";


const speedDelay = { slow: 1500, normal: 900, fast: 350 };

export interface KierkiSnapshotPlayer {
  name: string;
  cards: number;
  score: number;
  roundPoints: number;
  isHuman: boolean;
}

export interface KierkiSnapshotEvent {
  text: string;
  kind: string;
}

export interface KierkiSnapshot {
  round: number;
  players: KierkiSnapshotPlayer[];
  events: KierkiSnapshotEvent[];
}

function KierkiScorePill({ score, shot }: { score: number; shot?: boolean }) {
  return (
    <span className={`kierki-score ${shot ? "is-shot" : ""}`}>
      {score}  {t("pkt")} </span>
  );
}

export default function KierkiTable({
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
  onSnapshot?: (snapshot: KierkiSnapshot) => void;
  onRoundChange?: (round: number) => void;
  link?: {
    state: KierkiGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    send: (action: KierkiAction) => void;
  };
  /** Nowa partia z panelu: gotowy stan zamiast wczytywania zapisu. */
  initialState?: KierkiGameState;
  initialHumanSeats?: number[];
}) {
  const [localState, localDispatch] = useReducer(
    (previous: KierkiGameState, action: KierkiAction) =>
      kierkiReducer(previous, action),
    undefined,
    () => initialState ?? loadKierkiGame(playerName, difficulty),
  );
  const state = link ? link.state : localState;
  const humanSeats = link ? link.humanSeats : (initialHumanSeats ?? [0]);
  const humanSeat = link ? link.localSeat : (initialHumanSeats?.[0] ?? 0);
  const dispatch = useCallback(
    (action: KierkiAction) => {
      if (link) link.send(action);
      else localDispatch(action);
    },
    [link],
  );
  const handRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState(true);
  const hand = state.hands[humanSeat] ?? [];
  const handCount = hand.length;

  // Nakładanie kart liczone od liczby kart i szerokości stołu (jak w Panie):
  // przy 13 kartach rząd mieści się w stole, widoczny pasek min. 22 px.
  useLayoutEffect(() => {
    const node = handRef.current;
    if (!node) return;
    const table = node.closest<HTMLElement>(".game-table");
    if (!table) return;
    node.style.removeProperty("--card-width");
    node.style.removeProperty("--hand-overlap");
    const firstCard = node.querySelector<HTMLElement>(".playing-card");
    const baseWidth = firstCard
      ? firstCard.getBoundingClientRect().width
      : 65;
    const available = Math.max(
      120,
      table.clientWidth - (window.innerWidth <= 430 ? 40 : 56),
    );
    const minVisible = 22;
    const vwBase = window.innerWidth * 0.155;
    const base =
      window.innerWidth <= 430
        ? Math.min(72, Math.max(52, Math.min(64, vwBase)))
        : 58;
    let width = baseWidth;
    let overlap = -4;
    if (handCount > 1) {
      width = Math.min(
        base,
        Math.max(40, available - (handCount - 1) * minVisible),
      );
      const step = Math.min(
        width * 0.62,
        (available - width) / (handCount - 1),
      );
      overlap = step - width;
    }
    node.style.setProperty("--card-width", `${width}px`);
    node.style.setProperty("--hand-overlap", `${overlap}px`);
  }, [handCount, humanSeat]);

  useEffect(() => {
    if (link) return;
    setSaved(saveKierkiGame(localState));
  }, [localState, link]);

  const inRound = state.phase === "passing" || state.phase === "playing";
  useEffect(() => {
    onProgressChange?.(inRound);
  }, [inRound, onProgressChange]);

  useEffect(() => {
    onRoundChange?.(state.round);
    onSnapshot?.({
      round: state.round,
      players: state.playerNames.map((name, player) => ({
        name,
        cards: state.hands[player].length,
        score: state.scores[player],
        roundPoints: state.roundPoints[player],
        isHuman: player === humanSeat,
      })),
      events: state.log.slice(-6).reverse().map((event) => ({
        text: event.text,
        kind: event.kind,
      })),
    });
  }, [state, humanSeat, onSnapshot, onRoundChange]);

  // Tura AI (offline): przekazywanie po kolei, potem zagrywanie kart.
  useEffect(() => {
    if (link) return;
    if (!inRound) return;
    let seat = -1;
    let action: KierkiAction | null = null;
    if (state.phase === "passing") {
      for (let candidate = 0; candidate < 4; candidate++) {
        if (candidate === humanSeat || state.passed[candidate]) continue;
        const level = state.aiLevels?.[Math.max(0, candidate - 1)] ?? "hard";
        const passAction = chooseKierkiPass(state, candidate, level);
        if (passAction) {
          seat = candidate;
          action = passAction;
          break;
        }
      }
    } else if (state.turn !== humanSeat) {
      const level = state.aiLevels?.[Math.max(0, state.turn - 1)] ?? "hard";
      action = chooseKierkiAIAction(state, state.turn, level);
      seat = state.turn;
    }
    if (!action || seat < 0) return;
    const chosen = action;
    const timer = window.setTimeout(
      () => {
        localDispatch(chosen);
      },
      Math.max(600, state.phase === "passing" ? speedDelay[speed] - 250 : speedDelay[speed]),
    );
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeat, inRound]);

  const humanPassed = state.passed[humanSeat] ?? false;
  // Wybór kart do przekazania przetrwa zmiany tury innych graczy w fazie passing;
  // reset dopiero po wyjściu z fazy passing, zmianie rozdania lub własnym przekazaniu.
  useEffect(() => {
    if (state.phase !== "passing" || humanPassed) setSelected([]);
  }, [state.phase, state.round, humanPassed]);

  const online = !link || link.connected;
  const canPass =
    state.phase === "passing" && !humanPassed && online && handCount > 0;
  const myTurn =
    state.phase === "playing" &&
    state.turn === humanSeat &&
    handCount > 0 &&
    online;
  const legal = useMemo(
    () => (myTurn ? kierkiLegalCards(state, humanSeat) : []),
    [state, myTurn, humanSeat],
  );
  const legalIds = useMemo(
    () => new Set(legal.map((card) => card.id)),
    [legal],
  );
  const recentEvents = [...state.log].slice(-6).reverse();
  const roundOver = !inRound;
  const trickCards = state.trick.length ? state.trick : state.lastTrick;
  const showingLast = state.trick.length === 0;
  const trickPoints = trickCards.reduce(
    (sum, play) => sum + kierkiCardPoints(play.card),
    0,
  );
  const passedCount = state.passed.filter(Boolean).length;
  // Odbiorca kart człowieka w fazie przekazywania (kierunek "none" = brak przekazywania).
  const passTargetSeat =
    state.phase === "passing" && state.passDirection !== "none"
      ? kierkiPassTarget(humanSeat, state.passDirection)
      : null;
  const passTargetName =
    passTargetSeat !== null ? state.playerNames[passTargetSeat] : null;
  // Kolejność ekranowa zgodna z ruchem wskazówek zegara od gracza na dole:
  // lewo = +1, góra = +2, prawo = +3. TableLayout przypisuje kolejno górę, lewo, prawo,
  // więc lista idzie jako [+2, +1, +3] — bez zmiany globalnego TableLayout.
  const opponentSeats = [0, 1, 2, 3]
    .filter((seat) => seat !== humanSeat)
    .sort((a, b) => ((a - humanSeat + 4) % 4) - ((b - humanSeat + 4) % 4));
  const opponentDisplaySeats =
    opponentSeats.length === 3
      ? [opponentSeats[1], opponentSeats[0], opponentSeats[2]]
      : opponentSeats;

  function onCardClick(cardId: string) {
    if (canPass) {
      setSelected((previous) =>
        previous.includes(cardId)
          ? previous.filter((id) => id !== cardId)
          : previous.length < KIERKI_PASS_COUNT
            ? [...previous, cardId]
            : [...previous.slice(1), cardId],
      );
      return;
    }
    if (!myTurn || !legalIds.has(cardId)) return;
    // Wzorzec kliknięcia dla gier (także nowych gier): 1. klik zaznacza kartę,
    // 2. klik tej samej karty zagrywa ją; klik innej karty przełącza wybór.
    if (selected.includes(cardId)) {
      setSelected([]);
      dispatch({ type: "PLAY", player: humanSeat, cardId });
      return;
    }
    setSelected([cardId]);
  }

  function confirmPass() {
    if (!canPass || selected.length !== KIERKI_PASS_COUNT) return;
    dispatch({ type: "PASS", player: humanSeat, cardIds: selected });
  }

  function nextRound() {
    dispatch({ type: "NEXT_ROUND" });
  }

  const result = state.result;
  // Puchary 1–3 tylko w modalu końca PARTII: punkty karne rosnąco (mniej = lepiej),
  // competition ranking (równy wynik = ta sama ranga).
  const finalRanks =
    state.phase === "gameOver"
      ? competitionRanks(state.scores, "asc")
      : null;
  const resultTitle =
    state.phase === "gameOver"
      ? state.winner !== null
        ? t("{name} wygrywa partię.", { name: state.playerNames[state.winner] })
        : t("Remis: {names}.", {
            names: state.tied
              .map((player) => state.playerNames[player])
              .join(", "),
          })
      : result?.shot !== null && result?.shot !== undefined
        ? t("{name} bierze wszystko — 0 pkt!", {
            name: state.playerNames[result.shot],
          })
        : t("Rozdanie {round} rozstrzygnięte.", { round: state.round });
  const resultSubtitle =
    state.phase === "gameOver"
      ? t("Ktoś przekroczył {limit} pkt. Wygrywa gracz z najmniejszą liczbą punktów.", {
        limit: KIERKI_LIMIT,
      })
      : result?.shot !== null && result?.shot !== undefined
        ? t("Premia: zdobywca wszystkich kart punktowanych dostaje 0 pkt, pozostali po {points} pkt.", {
        points: KIERKI_TOTAL_POINTS,
      })
        : t("Punkty za rozdanie {round} dopisane do sumy.", {
            round: state.round,
          });

  const actionTitle = roundOver
    ? t("Rozdanie rozstrzygnięte")
    : state.phase === "passing"
      ? canPass
        ? t("Wybierz 3 karty do przekazania")
        : humanPassed
          ? t("Twoje karty są w drodze")
          : t("Przekazywanie kart")
      : myTurn
        ? t("Twój ruch")
        : t("Przeciwnicy grają");
  const actionDescription = roundOver
    ? t("Zobacz punktację i ruszaj do kolejnego rozdania.")
    : state.phase === "passing"
      ? t("Kierunek: {direction}.{target} Wybierz {count} karty — trafią do rąk dopiero, gdy wszyscy wybiorą ({passed}/{players}).", {
          direction: tr(kierkiPassDirectionLabel(state.passDirection)),
          target: passTargetName
            ? t(" Twoje karty trafią do: {name}.", { name: passTargetName })
            : "",
          count: KIERKI_PASS_COUNT,
          passed: passedCount,
          players: state.playerCount,
        })
      : myTurn
        ? state.tricksPlayed === 0 && state.trick.length === 0
          ? t("Masz 2♣ — zaczynasz pierwszą lewę.")
          : t("Kliknij kartę, aby ją wybrać, i kliknij ponownie, aby ją położyć. Dołóż do koloru, jeśli masz; unikaj kierów i damy pik.")
        : t("Poczekaj, aż kolej wróci do Ciebie.");

  const arrowByPosition: Array<"down" | "right" | "left"> =
    opponentDisplaySeats.length === 3 ? ["down", "right", "left"] : ["down", "down"];
  const opponents = opponentDisplaySeats.map((seat, index) => {
    // Sala Wi-Fi: „Wi-Fi" tylko dla realnie połączonego człowieka; brakujące
    // miejsce (albo po rozłączeniu gościa) zajmuje AI.
    const remote = Boolean(link && humanSeats.includes(seat));
    const ai = !remote;
    return {
      seat: (index + 1) as 1 | 2 | 3,
      name: state.playerNames[seat],
      cards: state.hands[seat].length,
      type: remote ? ("remote" as const) : ("ai" as const),
      difficulty: (ai
        ? (state.aiLevels?.[Math.max(0, seat - 1)] ?? "hard")
        : undefined) as AIDifficulty | undefined,
      active:
        (state.phase === "playing" && state.turn === seat) ||
        (state.phase === "passing" && !state.passed[seat] && !link),
      status: null,
      avatar: getAvatarForPlayer(state.playerNames[seat]),
      extra: <KierkiScorePill score={state.scores[seat]} />,
      variant: "standard" as const,
      disconnected: remote && link ? !link.connected : false,
      recipient: passTargetSeat === seat,
      recipientArrow: arrowByPosition[index],
    };
  });

  return (
    <div className="game-layout">
      <section className="play-column" aria-label={t("Stół do gry w Kierki")}>
        <div className="section-heading">
          <h2>
             {t("Twój stolik")}<span className="table-mode">{t("Kierki")}</span>
          </h2>
          <span className="round-number">
             {t("Rozdanie")} {String(state.round).padStart(2, "0")}
          </span>
        </div>

        <TableLayout
          playerCount={4}
          humanSeat={humanSeat}
          opponents={opponents}
          status={
            <span className="kierki-hud-status">
              <Heart size={12} />
              {state.heartsBroken ? t("Kiery zbite") : t("Kiery niezbite")}
            </span>
          }
          center={
            <div className="kierki-center">
              <span className="table-eyebrow">
                {state.phase === "passing"
                  ? t("PRZEKAZYWANIE")
                  : roundOver
                    ? t("KONIEC ROZDANIA")
                    : t("LEWA {current} / {total}", {
                        current: Math.min(
                          KIERKI_HAND_SIZE,
                          state.tricksPlayed + 1,
                        ),
                        total: KIERKI_HAND_SIZE,
                      })}
              </span>
              {state.phase === "passing" ? (
                <div className="kierki-pass-info">
                  <span
                    className={`kierki-pass-icon is-${state.passDirection}`}
                    aria-hidden="true"
                  >
                    <Send size={20} />
                  </span>
                  <strong>
                    {tr(kierkiPassDirectionLabel(state.passDirection))}
                  </strong>
                  {passTargetName && (
                    <span className="kierki-pass-recipient">
                       {t("dla:")} <em>{passTargetName}</em>
                    </span>
                  )}
                  <span className="kierki-pass-caption">
                    {canPass
                      ? t("Wybrano {selected} z {total} kart", {
                          selected: selected.length,
                          total: KIERKI_PASS_COUNT,
                        })
                      : humanPassed
                        ? t("Czekamy na pozostałych graczy…")
                        : t("Wybiera karty: {names}", {
                            names: state.playerNames
                              .filter((_, seat) => !state.passed[seat])
                              .join(", "),
                          })}
                  </span>
                </div>
              ) : trickCards.length ? (
                <div
                  className={`kierki-trick ${showingLast ? "is-last" : ""}`}
                  aria-label={showingLast ? t("Ostatnia lewa") : t("Bieżąca lewa")}
                >
                  {trickCards.map((play, index) => (
                    <motion.div
                      key={`${play.player}-${play.card.id}`}
                      className="kierki-trick-card"
                      initial={{ opacity: 0, y: 14, scale: 0.92 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ type: "spring", stiffness: 240, damping: 24 }}
                      style={{ zIndex: index + 1 }}
                    >
                      <PlayingCard card={play.card} index={0} total={1} />
                    </motion.div>
                  ))}
                </div>
              ) : (
                <div className="kierki-pass-info">
                  <span className="kierki-pass-icon">
                    <RotateCcw size={20} />
                  </span>
                  <strong>{state.playerNames[state.turn]}</strong>
                  <span className="kierki-pass-caption">
                    {state.tricksPlayed === 0
                      ? t("wychodzi z 2♣")
                      : "wychodzi do lewy"}
                  </span>
                </div>
              )}
              {state.phase !== "passing" && (
                <span className="kierki-trick-caption">
                  {showingLast && state.lastTrickWinner !== null
                    ? t("Ostatnia lewa: {name}{points}", {
        name: state.playerNames[state.lastTrickWinner],
        points: trickPoints
          ? t(" (+{points} pkt)", { points: trickPoints })
          : t(" (bez punktów)"),
      })
                    : trickCards.length
                      ? t("W lewie: {points} pkt", { points: trickPoints })
                      : t("Punktowane: kiery (1 pkt) i D♠ (13 pkt)")}
                </span>
              )}
            </div>
          }
          hand={
            <div
              ref={handRef}
              className="human-hand pan-hand kierki-hand hand-large"
              aria-label={t("Twoje karty")}
            >
              {hand.map((card, index) => {
                const isSelected = selected.includes(card.id);
                const selectable =
                  canPass || (myTurn && legalIds.has(card.id));
                return (
                  <PlayingCard
                    key={card.id}
                    card={card}
                    index={index}
                    total={hand.length}
                    interactive={selectable}
                    disabled={!selectable && !isSelected}
                    selected={isSelected}
                    onClick={() => onCardClick(card.id)}
                  />
                );
              })}
            </div>
          }
          humanSeatNode={
            <div className={`human-seat ${myTurn || canPass ? "your-turn" : ""}`}>
              <span className="avatar avatar-0 avatar-small">
                <Hand size={17} strokeWidth={1.5} />
              </span>
              <strong>{state.playerNames[humanSeat]}</strong>
              <KierkiScorePill score={state.scores[humanSeat]} />
              <span className="human-seat-divider" />
              <span className="human-status">
                {state.phase === "passing"
                  ? humanPassed
                    ? t("Karty wybrane")
                    : t("Wybierz 3 karty")
                  : state.phase === "playing"
                    ? myTurn
                      ? t("Twój ruch")
                      : t("{name} myśli…", { name: state.playerNames[state.turn] })
                    : t("Rozdanie zakończone")}
              </span>
            </div>
          }
          actions={
            canPass || (humanPassed && state.phase === "passing") ? (
              <div className="action-buttons pan-actions kierki-actions">
                <span className="selection-count">
                  {selected.length}
                  <span>/ {KIERKI_PASS_COUNT}</span>
                </span>
                <button
                  className="button button-gold"
                  disabled={!canPass || selected.length !== KIERKI_PASS_COUNT}
                  onClick={confirmPass}
                >
                   {t("Przekaż")} {KIERKI_PASS_COUNT}  {t("karty")} <ArrowRight size={15} />
                </button>
              </div>
            ) : null
          }
          tableClassName="kierki-table"
        />

        <div
          className={`action-dock ${myTurn || canPass ? "dock-active" : ""} ${roundOver ? "dock-round-over" : ""}`}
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
                {actionTitle}
                {(myTurn || canPass) && !roundOver && (
                  <span className="action-live-dot" />
                )}
              </h3>
              <p>{actionDescription}</p>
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
          <span>{t("Kierki: unikaj kierów i damy pik.")}</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label={t("Punkty i przebieg partii")}>
        <section className="score-section">
          <div className="aside-heading">
            <h2>{t("Przy stoliku")}</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>{t("GRACZ")}</span>
            <span>{t("PUNKTY")}</span>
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
                  <span className="kierki-round-points">
                    {state.phase === "playing" || state.phase === "passing"
                      ? t("+{points} w rozdaniu", {
                          points: state.roundPoints[player],
                        })
                      : state.roundPoints[player] > 0 ||
                          state.phase === "roundEnd" ||
                          state.phase === "gameOver"
                        ? t("+{points} w rozdaniu", {
                            points: state.roundPoints[player],
                          })
                        : t("0 pkt w rozdaniu")}
                  </span>
                </div>
                <strong className="score-value">
                  {state.scores[player]}
                </strong>
              </div>
            ))}
          </div>
          <div className="score-goal">
            <Flag size={13} />
            <span>
               {t("Koniec gry przy")} <strong>{KIERKI_LIMIT}  {t("pkt")}</strong>{t(". Wygrywa najmniejsza liczba punktów.")} </span>
          </div>
        </section>

        <section className={`activity-section ${"activity-open"}`}>
          <div className="aside-heading">
            <h2>{t("Przebieg partii")}</h2>
          </div>
          <div className="activity-list" aria-live="polite">
            {recentEvents.map((event, index) => (
              <div
                className={`activity-item event-${
                  event.kind === "trick" || event.kind === "round"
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

        <section className="table-tip pan-tip">
          <span className="eyebrow">{t("JAK GRAĆ")}</span>
          <h3>{t("Unikaj kierów i damy pik.")}</h3>
          <p>
             {t("Każdy kier to 1 pkt, a dama pik to 13 pkt. Dokładaj do koloru, jeśli masz. Przekaż 3 karty zgodnie z kierunkiem rozdania. Kto zbierze wszystkie punktowane karty, dostaje 0 pkt, a pozostali po")}{" "}
            {KIERKI_TOTAL_POINTS}  {t("pkt.")} </p>
        </section>
      </aside>

      {roundOver && result && (
        <Modal
          title={resultTitle}
          subtitle={resultSubtitle}
          onClose={state.phase === "gameOver" ? onNewGame : nextRound}
        >
          <div className="pan-result kierki-result">
            {state.playerNames.map((name, player) => (
              <div
                className={`pan-result-row ${
                  state.phase === "gameOver" && state.winner === player
                    ? "is-winner"
                    : ""
                } ${result.shot === player ? "is-shot" : ""}`}
                key={player}
              >
                <span className="trophy-row-lead">
                  {finalRanks && (
                    <span
                      className={`trophy-slot ${trophyRank(finalRanks[player]) !== null ? "has-trophy" : ""}`}
                    >
                      {trophyRank(finalRanks[player]) !== null ? (
                        <TrophyIcon rank={finalRanks[player]} />
                      ) : (
                        <span className="trophy-rank">
                          {String(finalRanks[player]).padStart(2, "0")}
                        </span>
                      )}
                    </span>
                  )}
                  <span className="trophy-row-name">
                    {name}
                    {state.phase === "gameOver" && state.winner === player
                      ? t(" — wygrywa")
                      : ""}
                  </span>
                </span>
                <span className="kierki-result-points">
                  <small>
                    +{result.points[player]}  {t("pkt")} {result.shot !== null && result.shot !== player
                      ? t(" (premia)")
                      : ""}
                  </small>
                  <strong>{state.scores[player]}  {t("pkt")}</strong>
                </span>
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
