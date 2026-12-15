import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  ArrowRight,
  Check,
  Crown,
  Flag,
  Hand,
  Pause,
  Play,
  SkipForward,
  UsersRound,
} from "lucide-react";
import { PlayingCard } from "../components/Cards";
import Modal from "../components/Modal";
import { TableLayout } from "../components/TableLayout";
import { UnifiedHiddenHand } from "../components/UnifiedHiddenHand";
import { getAvatarForPlayer } from "../utils/avatars";
import { TrophyIcon } from "../components/TrophyIcon";
import { competitionRanks, trophyRank } from "../utils/trophies";
import {
  createWojnaGame,
  wojnaDeckSize,
  wojnaOutcome,
  wojnaReducer,
  WOJNA_MAX_BATTLES,
  WOJNA_WAR_FACE_DOWN,
  type WojnaAction,
  type WojnaGameState,
  type WojnaVariant,
} from "./wojna";
import { loadWojnaGame, saveWojnaGame } from "./storage";

const speedDelay = { slow: 1500, normal: 900, fast: 350 };

export interface WojnaSnapshotPlayer {
  name: string;
  cards: number;
  isHuman: boolean;
}

export interface WojnaSnapshotEvent {
  text: string;
  kind: string;
}

export interface WojnaSnapshot {
  battles: number;
  variant: WojnaVariant;
  players: WojnaSnapshotPlayer[];
  events: WojnaSnapshotEvent[];
}

type LocalWojnaAction = WojnaAction | { type: "NEW_GAME" };

function cardsWord(count: number): string {
  if (count === 1) return "karta";
  if (count >= 2 && count <= 4) return "karty";
  return "kart";
}

export default function WojnaTable({
  playerName,
  speed = "normal",
  onMenu,
  onProgressChange,
  onSnapshot,
  link,
  initialState,
  initialHumanSeats,
}: {
  playerName: string;
  speed?: "slow" | "normal" | "fast";
  /** Powrót do menu / strony startowej (przycisk „Menu” w modalu końca). */
  onMenu: () => void;
  onProgressChange?: (inProgress: boolean) => void;
  onSnapshot?: (snapshot: WojnaSnapshot) => void;
  link?: {
    state: WojnaGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    isHost: boolean;
    /** Wspolny stan pauzy z saloniku (host decyduje, goscie tylko widza). */
    paused?: boolean;
    onPausedChange?: (paused: boolean) => void;
    onSpeedChange?: (speed: 1 | 2) => void;
    onStep?: () => void;
    onRestart?: () => void;
  };
  /** Nowa partia z panelu: gotowy stan zamiast wczytywania zapisu. */
  initialState?: WojnaGameState;
  initialHumanSeats?: number[];
}) {
  const [localState, localDispatch] = useReducer(
    (previous: WojnaGameState, action: LocalWojnaAction): WojnaGameState => {
      if (action.type === "NEW_GAME") {
        return createWojnaGame(
          Math.random,
          playerName,
          previous.playerCount,
          previous.variant,
        );
      }
      return wojnaReducer(previous, action);
    },
    undefined,
    () => initialState ?? loadWojnaGame(playerName, 2, "standard"),
  );
  const state = link ? link.state : localState;
  const humanSeat = link ? link.localSeat : (initialHumanSeats?.[0] ?? 0);
  const [saved, setSaved] = useState(true);
  const [localPaused, setLocalPaused] = useState(false);
  const paused = link?.paused ?? localPaused;
  const [pace, setPace] = useState<1 | 2>(1);
  const handRef = useRef<HTMLDivElement>(null);
  // Numer bitwy, po ktorej auto-pauza juz zadzialala (Graj nie pauzuje w kolko).
  const autoPausedBattleRef = useRef<number | null>(null);

  const canControl = !link || link.isHost;
  const online = !link || link.connected;
  const playing = state.phase === "playing";
  const handLimit = state.variant === "standard" ? 26 : 13;
  const myCards = state.hands[humanSeat]?.length ?? 0;
  const deckSize = wojnaDeckSize(state.variant);

  // Zapis offline (w saloniku stan trzyma host i rozsyła gościom).
  useEffect(() => {
    if (link) return;
    setSaved(saveWojnaGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(playing);
  }, [playing, onProgressChange]);

  useEffect(() => {
    onSnapshot?.({
      battles: state.battlesDone,
      variant: state.variant,
      players: state.playerNames.map((name, player) => ({
        name,
        cards: state.hands[player]?.length ?? 0,
        isHuman: player === humanSeat,
      })),
      events: state.log.slice(-6).reverse().map((event) => ({
        text: event.text,
        kind: event.kind,
      })),
    });
  }, [state, humanSeat, onSnapshot]);

  // Offline: bitwa zakonczona wojna (takze zagniezdzona) zatrzymuje automat.
  useEffect(() => {
    if (link || !playing) return;
    const warBattle = state.battle?.war === true;
    if (!warBattle) return;
    if (autoPausedBattleRef.current === state.battlesDone) return;
    autoPausedBattleRef.current = state.battlesDone;
    setLocalPaused(true);
  }, [link, playing, state.battle, state.battlesDone]);

  // Offline: automatyczne bitwy w tempie x1/x2; pauza zatrzymuje timer.
  useEffect(() => {
    if (link) return;
    if (!playing || paused) return;
    const base = Math.max(650, speedDelay[speed]);
    const delay = Math.max(200, Math.round(base / pace));
    const timer = window.setTimeout(() => {
      localDispatch({ type: "BATTLE" });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [link, playing, paused, pace, speed, state]);

  function togglePause() {
    if (!canControl || !playing) return;
    const next = !paused;
    setLocalPaused(next);
    if (link) link.onPausedChange?.(next);
  }

  function handleStep() {
    if (!canControl || !playing) return;
    if (!paused) {
      setLocalPaused(true);
      if (link) link.onPausedChange?.(true);
    }
    if (link) link.onStep?.();
    else localDispatch({ type: "BATTLE" });
  }

  function toggleSpeed() {
    if (!canControl) return;
    const next: 1 | 2 = pace === 1 ? 2 : 1;
    setPace(next);
    if (link) link.onSpeedChange?.(next);
  }

  function handleRestart() {
    autoPausedBattleRef.current = null;
    setLocalPaused(false);
    setPace(1);
    if (link) {
      link.onPausedChange?.(false);
      link.onSpeedChange?.(1);
      link.onRestart?.();
    } else {
      localDispatch({ type: "NEW_GAME" });
    }
  }

  const opponentSeats = useMemo(() => {
    const seats: number[] = [];
    for (let seat = 0; seat < state.playerCount; seat++) {
      if (seat !== humanSeat) seats.push(seat);
    }
    return seats;
  }, [state.playerCount, humanSeat]);

  const battle = state.battle;
  const outcome = state.phase === "gameOver" ? wojnaOutcome(state) : null;
  // Puchary 1–3 w modalu końca partii: liczba kart malejąco (więcej = lepiej),
  // competition ranking (równa liczba kart = ta sama ranga).
  const finalRanks =
    state.phase === "gameOver"
      ? competitionRanks(
          state.hands.map((hand) => hand.length),
          "desc",
        )
      : null;
  const winnerEntry = battle?.entries.find((entry) => entry.winner) ?? null;
  const winnerName =
    winnerEntry !== null && winnerEntry !== undefined
      ? state.playerNames[winnerEntry.player]
      : null;
  const potLabel = battle
    ? `${battle.potCount} ${cardsWord(battle.potCount)}`
    : "";
  const caption = battle
    ? battle.war
      ? `Wojna ${battle.number}: ${winnerName} bierze ${potLabel}.`
      : `Bitwa ${battle.number}: ${winnerName} bierze ${potLabel}.`
    : "Bitwy rozgrywają się automatycznie.";
  const warInfo = `${WOJNA_WAR_FACE_DOWN[state.variant]} zakryte + 1 odkryta`;

  const recentEvents = [...state.log].slice(-6).reverse();

  const resultTitle = !outcome
    ? ""
    : outcome.kind === "cards" && outcome.winner !== null
      ? `${state.playerNames[outcome.winner]} wygrywa Wojnę!`
      : outcome.kind === "limit" && outcome.winner !== null
        ? `Po ${WOJNA_MAX_BATTLES} bitwach ${state.playerNames[outcome.winner]} ma więcej kart.`
        : `Remis: równe karty po ${WOJNA_MAX_BATTLES} bitwach.`;
  const resultSubtitle = !outcome
    ? ""
    : outcome.kind === "cards" && outcome.winner !== null
      ? `${state.playerNames[outcome.winner]} ma wszystkie ${deckSize} karty. Bitwy: ${state.battlesDone} / ${WOJNA_MAX_BATTLES}.`
      : outcome.kind === "limit" && outcome.winner !== null
        ? `Limit ${WOJNA_MAX_BATTLES} bitew osiągnięty. ${state.playerNames[outcome.winner]} ma ${state.hands[outcome.winner].length} ${cardsWord(state.hands[outcome.winner].length)}.`
        : `Po ${state.battlesDone} bitwach ${outcome.leaders
            .map(
              (player) =>
                `${state.playerNames[player]} (${state.hands[player].length})`,
            )
            .join(" i ")} mają tyle samo kart.`;

  const humanStatus = !online
    ? "Łączenie przez Wi-Fi…"
    : !playing
      ? "Koniec partii"
      : paused
        ? "Pauza — bitwy wstrzymane"
        : !canControl
          ? "Host steruje tempem"
          : pace === 2
            ? "Bitwy trwają (×2)"
            : "Bitwy trwają";

  return (
    <div className="game-layout">
      <section className="play-column" aria-label="Stół do gry w Wojnę">
        <div className="section-heading">
          <h2>
            Twój stolik<span className="table-mode">Wojna</span>
          </h2>
          <span className="round-number">
            Bitwy {state.battlesDone} / {WOJNA_MAX_BATTLES}
          </span>
        </div>

        <div ref={handRef} className="wojna-hand-anchor" aria-hidden="true" />

        <TableLayout
          playerCount={state.playerCount as 2 | 3 | 4}
          humanSeat={humanSeat}
          tableClassName={`wojna-table wojna-players-${state.playerCount} wojna-${state.variant}`}
          opponents={opponentSeats.map((seat) => {
            const count = state.hands[seat]?.length ?? 0;
            return {
              seat: seat as 1 | 2 | 3,
              name: state.playerNames[seat],
              cards: count,
              type: link ? ("remote" as const) : ("ai" as const),
              difficulty: undefined,
              active:
                battle?.entries.find((entry) => entry.player === seat)
                  ?.winner === true,
              status: null,
              avatar: getAvatarForPlayer(state.playerNames[seat]),
              extra: (
                <span className="wojna-stack-extra">
                  <span className="wojna-stack-count">
                    {count} {cardsWord(count)}
                  </span>
                </span>
              ),
              variant: "standard" as const,
              disconnected: link ? !link.connected : false,
              handLimit,
            };
          })}
          status={
            <span
              className="wojna-hud-status"
              title={`Wojna: ${WOJNA_WAR_FACE_DOWN[state.variant]} zakryte + 1 odkryta`}
              aria-label={`Bitwy: ${state.battlesDone} z ${WOJNA_MAX_BATTLES}. Wojna: ${WOJNA_WAR_FACE_DOWN[state.variant]} zakryte + 1 odkryta.`}
            >
              Bitwy: {state.battlesDone} / {WOJNA_MAX_BATTLES}
            </span>
          }
          center={
            <div className="wojna-center">
              <span className="table-eyebrow">
                {!playing
                  ? "KONIEC PARTII"
                  : battle
                    ? battle.war
                      ? "WOJNA"
                      : "BITWA"
                    : "WOJNA"}
              </span>
              <div
                className={`wojna-battle ${battle?.war ? "is-war" : ""}`}
                aria-label={
                  battle
                    ? `Bitwa ${battle.number}: ${battle.entries
                        .map(
                          (entry) =>
                            `${state.playerNames[entry.player]} ${entry.card ? entry.card.rank : "—"}`,
                        )
                        .join(", ")}`
                    : "Plansza bitwy"
                }
              >
                {battle?.entries.map((entry) => (
                  <div
                    key={entry.player}
                    className={`wojna-battle-seat ${entry.winner ? "is-winner" : ""} ${entry.out ? "is-out" : ""}`}
                  >
                    <span className="wojna-battle-name">
                      {state.playerNames[entry.player]}
                    </span>
                    <div className="wojna-battle-cards">
                      {entry.faceDown > 0 && (
                        <span
                          className="wojna-war-stack"
                          aria-label={`${entry.faceDown} zakryte karty`}
                        >
                          {Array.from(
                            { length: Math.min(entry.faceDown, 3) },
                            (_, index) => (
                              <span key={index} className="wojna-war-back" />
                            ),
                          )}
                        </span>
                      )}
                      {entry.card ? (
                        <span className="wojna-battle-card">
                          <PlayingCard card={entry.card} />
                        </span>
                      ) : (
                        <span className="wojna-battle-empty">—</span>
                      )}
                    </div>
                    <span className="wojna-battle-tag">
                      {entry.winner ? "Wygrywa" : entry.out ? "Bez kart" : "\u00a0"}
                    </span>
                  </div>
                ))}
              </div>
              <span className="wojna-caption">{caption}</span>
              <span className="sr-only">{warInfo}</span>
            </div>
          }
          hand={
            <div
              className="wojna-player-hand"
              aria-label={`Twój stos: ${myCards} ${cardsWord(myCards)}`}
            >
              {myCards > 0 ? (
                <UnifiedHiddenHand
                  count={myCards}
                  size="standard"
                  limit={handLimit}
                />
              ) : (
                <span className="wojna-hand-empty">Brak kart</span>
              )}
            </div>
          }
          humanSeatNode={
            <div className="human-seat wojna-seat">
              <span className="avatar avatar-0 avatar-small">
                <Hand size={17} strokeWidth={1.5} />
              </span>
              <strong>{state.playerNames[humanSeat]}</strong>
              <span className="wojna-seat-count">
                {myCards} {cardsWord(myCards)}
              </span>
              <span className="human-seat-divider" />
              <span className="human-status">{humanStatus}</span>
            </div>
          }
          actions={
            <div className="action-buttons pan-actions wojna-actions">
              {canControl ? (
                <>
                  <button
                    type="button"
                    className="button button-gold wojna-play-toggle"
                    onClick={togglePause}
                    disabled={!playing}
                    aria-label={paused ? "Wznów bitwy" : "Wstrzymaj bitwy"}
                  >
                    {paused ? (
                      <Play size={15} />
                    ) : (
                      <Pause size={15} />
                    )}
                    {paused ? "Graj" : "Pauza"}
                  </button>
                  <button
                    type="button"
                    className="button button-outline wojna-step"
                    onClick={handleStep}
                    disabled={!paused || !playing}
                    title="Rozegraj jedną bitwę ręcznie (gdy pauza)"
                  >
                    <SkipForward size={15} />
                    Krok
                  </button>
                  <button
                    type="button"
                    className="button button-outline wojna-speed"
                    onClick={toggleSpeed}
                    aria-label={`Tempo bitew ×${pace}. Przełącz na ×${pace === 1 ? 2 : 1}`}
                    title={`Tempo bitew ×${pace}`}
                  >
                    ×{pace}
                  </button>
                </>
              ) : (
                <span className="config-note wojna-guest-note">
                  Host steruje tempem
                </span>
              )}
            </div>
          }
        />

        <div
          className={`action-dock ${playing && !paused && canControl ? "dock-active" : ""} ${!playing ? "dock-round-over" : ""}`}
        >
          <div className="action-copy">
            <span className="action-icon">
              {!playing ? (
                <Flag size={21} strokeWidth={1.6} />
              ) : paused ? (
                <Pause size={21} strokeWidth={1.6} />
              ) : (
                <Crown size={21} strokeWidth={1.6} />
              )}
            </span>
            <div aria-live="polite">
              <h3>
                {!playing
                  ? "Koniec partii"
                  : paused
                    ? "Pauza"
                    : "Bitwy trwają"}
                {playing && !paused && canControl && (
                  <span className="action-live-dot" />
                )}
              </h3>
              <p>
                {!playing
                  ? "Zobacz wynik i zagraj jeszcze raz."
                  : paused
                    ? canControl
                      ? "Kliknij Graj, aby wznowić, albo Krok, aby rozegrać jedną bitwę."
                      : "Host wznowi bitwy przyciskiem Graj albo rozegra jedną Krok."
                    : !canControl
                      ? "Host steruje tempem. Możesz obserwować bitwy."
                      : "Karty odkrywają się same. Możesz wstrzymać bitwy, zrobić krok albo zmienić tempo."}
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
          <span>Wojna: wygrywa największa liczba kart.</span>
        </footer>
      </section>

      <aside className="game-aside" aria-label="Stosy i przebieg partii">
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
            {state.playerNames.map((name, player) => {
              const count = state.hands[player]?.length ?? 0;
              return (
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
                    <span className="kierki-round-points">
                      {count === 0 ? "bez kart" : `${count} ${cardsWord(count)}`}
                    </span>
                  </div>
                  <strong className="score-value">{count}</strong>
                </div>
              );
            })}
          </div>
          <div className="score-goal">
            <Flag size={13} />
            <span>
              Limit <strong>{WOJNA_MAX_BATTLES} bitew</strong>. Więcej kart
              wygrywa.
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
                className={`activity-item event-${event.kind === "war" ? "meld" : "info"} ${index === 0 ? "latest-event" : ""}`}
                key={event.id}
              >
                <span className="activity-bullet" />
                <p>{event.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="table-tip wojna-tip">
          <span className="eyebrow">JAK GRAĆ</span>
          <h3>Więcej kart na koniec.</h3>
          <p>
            Każda bitwa odkrywa po jednej karcie z każdego stosu. Wyższa
            wygrywa i zgarnia wszystkie karty na spód stosu. Remis to wojna:{" "}
            {WOJNA_WAR_FACE_DOWN.standard} zakryte i jedna odkryta w wersji
            standard, {WOJNA_WAR_FACE_DOWN.mini} zakryte i jedna odkryta w
            mini. Po {WOJNA_MAX_BATTLES} bitwach wygrywa największa liczba
            kart.
          </p>
        </section>
      </aside>

      {state.phase === "gameOver" && outcome && (
        <Modal
          title={resultTitle}
          subtitle={resultSubtitle}
          onClose={onMenu}
        >
          <div className="pan-result wojna-result">
            {state.playerNames.map((name, player) => {
              const count = state.hands[player]?.length ?? 0;
              const isWinner = outcome.winner === player;
              const isTied = outcome.kind === "tie" && outcome.leaders.includes(player);
              return (
                <div
                  className={`pan-result-row ${isWinner ? "is-winner" : ""} ${isTied ? "is-tied" : ""}`}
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
                    <span className="trophy-row-name">{name}</span>
                  </span>
                  <strong className="wojna-result-cards">
                    {count} {cardsWord(count)}
                    {isWinner ? " · wygrywa" : isTied ? " · remis" : ""}
                  </strong>
                </div>
              );
            })}
          </div>
          <div className="wojna-result-meta">
            <span>Bitwy: {state.battlesDone} / {WOJNA_MAX_BATTLES}</span>
            <span>
              Talia: {state.variant === "mini" ? "Mini (24 karty)" : "Standard (52 karty)"}
            </span>
          </div>
          <div className="wojna-result-actions">
            {canControl && (
              <button
                type="button"
                className="button button-green"
                onClick={handleRestart}
                disabled={!!link && link.isHost === false}
              >
                Nowa partia
                <ArrowRight size={16} />
              </button>
            )}
            <button
              type="button"
              className="button button-outline"
              onClick={onMenu}
            >
              Menu
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
