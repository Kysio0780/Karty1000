import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bomb,
  Bot,
  ChartNoAxesColumnIncreasing,
  Check,
  ChevronDown,
  ChevronRight,
  CloudCheck,
  Crown,
  Flag,
  Gavel,
  History,
  Minus,
  Plus,
  Settings2,
  ShieldCheck,
  Spade,
  UserRound,
  UsersRound,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  AI_NAMES,
  chooseAIAction,
  createGame,
  gameReducer,
  legalCards,
  marriages,
  maxBid,
  MELD_POINTS,
  SUIT_NAMES,
  type GameAction,
  type GameState,
} from "./game";
import { CardBack, PlayingCard } from "./components/Cards";
import Dialogs, { type DialogKind } from "./components/Dialogs";
import SuitIcon from "./components/SuitIcon";
import {
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  loadGame,
  readPlayerName,
  readStored,
  saveGame,
  savePlayerName,
  SETTINGS_KEY,
  STATS_KEY,
  writeStored,
  type Settings,
  type Stats,
} from "./storage";

function Avatar({
  player,
  small = false,
  active = false,
  avatar,
}: {
  player: number;
  small?: boolean;
  active?: boolean;
  avatar?: string;
}) {
  return (
    <span
      className={`avatar ${small ? "avatar-small" : ""} ${active ? "avatar-active" : ""} avatar-${player}`}
    >
      {player === 0 ? (
        <UserRound size={small ? 17 : 23} strokeWidth={1.5} />
      ) : (
        <img
          src={`${import.meta.env.BASE_URL}avatars/${avatar || "marek"}.svg`}
          alt=""
        />
      )}
    </span>
  );
}

function HiddenHand({ count }: { count: number }) {
  return (
    <div className="hidden-hand" aria-label={`${count} zakrytych kart`}>
      {Array.from({ length: count }, (_, index) => (
        <motion.div
          key={index}
          className="hidden-card"
          initial={{ opacity: 0, y: -16 }}
          animate={{
            opacity: 1,
            y: Math.abs(index - (count - 1) / 2) * 2,
            rotate: (index - (count - 1) / 2) * 5,
          }}
          transition={{ duration: 0.4, delay: index * 0.035 }}
        >
          <CardBack />
        </motion.div>
      ))}
    </div>
  );
}

function PlayerSeat({ player, game }: { player: number; game: GameState }) {
  const active =
    game.turn === player &&
    !["roundEnd", "gameOver", "trickEnd"].includes(game.phase);
  const auction = game.phase === "bidding";
  const status = auction
    ? game.passed[player]
      ? "Pas"
      : game.bidder === player
        ? `${game.bid} pkt`
        : active
          ? "Licytuje…"
          : "W grze"
    : null;
  const roundPts = game.roundPoints[player];
  const avatar = player === 0 ? undefined : getAvatarForPlayer(game.playerNames[player]);
  return (
    <div className={`player-seat seat-${player}`}>
      <div className="player-identity">
        <div className="avatar-wrap">
          <Avatar player={player} active={active} avatar={avatar} />
          {game.dealer === player && (
            <span className="dealer-marker" title="Rozdający">
              R
            </span>
          )}
        </div>
        <div className="player-name">
          <strong>
            {game.playerNames[player]}
            <span className="computer-label"> AI</span>
            <span className="seat-score" title="Wynik ogólny">
              {game.scores[player]}
            </span>
          </strong>
          {status !== null && (
            <span
              className={auction && game.bidder === player ? "player-bid" : ""}
            >
              {status}
            </span>
          )}
          {!auction && roundPts > 0 && (
            <span className="seat-round-points" title="Punkty w tym rozdaniu">
              +{roundPts} w rozdaniu
            </span>
          )}
        </div>
      </div>
      <HiddenHand count={game.hands[player].length} />
    </div>
  );
}

const AVATAR_BY_NAME: Record<string, string> = {
  marek: "marek",
  kuba: "kuba",
  piotr: "piotr",
  tomek: "tomek",
  bartek: "bartek",
  "paweł": "pawel",
  anna: "anna",
  zofia: "zofia",
  ewa: "ewa",
  alicja: "alicja",
  magda: "magda",
  julia: "julia",
};

function getAvatarForPlayer(name: string): string {
  const key = name.trim().toLocaleLowerCase("pl");
  const mapped = AVATAR_BY_NAME[key];
  if (mapped) return mapped;
  const hash = name.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return AI_NAMES[hash % AI_NAMES.length].toLocaleLowerCase("pl").replace("ł", "l");
}

function BidStepper({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="bid-stepper">
      <button
        aria-label="Zmniejsz stawkę o 10"
        disabled={value <= min}
        onClick={() => onChange(value - 10)}
      >
        <Minus size={15} />
      </button>
      <span aria-live="polite">
        {value}
        <small>pkt</small>
      </span>
      <button
        aria-label="Zwiększ stawkę o 10"
        disabled={value + 10 > max}
        onClick={() => onChange(value + 10)}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}

const speedDelay = { slow: 1700, normal: 950, fast: 300 };

export default function App() {
  const [game, dispatch] = useReducer(
    (
      state: GameState,
      action: GameAction | { type: "RESET"; playerName: string },
    ) =>
      action.type === "RESET"
        ? createGame(Math.random, action.playerName)
        : gameReducer(state, action),
    undefined,
    loadGame,
  );
  const [playerName, setPlayerName] = useState(readPlayerName);
  const [gameStarted, setGameStarted] = useState(() =>
    Boolean(readPlayerName()),
  );
  const [dialog, setDialog] = useState<DialogKind>(() =>
    gameStarted ? null : "newGame",
  );
  const [settings, setSettings] = useState<Settings>(() =>
    readStored(SETTINGS_KEY, DEFAULT_SETTINGS),
  );
  const [stats, setStats] = useState<Stats>(() =>
    readStored(STATS_KEY, DEFAULT_STATS),
  );
  const [selectedCards, setSelectedCards] = useState<string[]>([]);
  const [bidValue, setBidValue] = useState(game.bid + 10);
  const [saved, setSaved] = useState(true);
  const [activityOpen, setActivityOpen] = useState(
    () => window.matchMedia("(min-width: 941px)").matches,
  );
  const audioRef = useRef<AudioContext | null>(null);
  const closeDialog = useCallback(() => {
    if (gameStarted) setDialog(null);
  }, [gameStarted]);

  const humanTurn = game.turn === 0;
  const canPlay = humanTurn && game.phase === "playing";
  const canExchange = humanTurn && game.phase === "exchange";
  const availableCards = canPlay ? legalCards(game, 0) : [];
  const pairSuits = marriages(game.hands[0]);
  const roundOver = game.phase === "roundEnd" || game.phase === "gameOver";
  const trickWinnerLabel =
    game.trickWinner === 0
      ? "Bierzesz lewę"
      : game.trickWinner !== null
        ? `${game.playerNames[game.trickWinner]} bierze lewę`
        : "";

  useEffect(() => {
    setSaved(saveGame(game));
  }, [game]);
  useEffect(() => {
    writeStored(SETTINGS_KEY, settings);
  }, [settings]);
  useEffect(() => {
    writeStored(STATS_KEY, stats);
  }, [stats]);
  useEffect(() => {
    const min = game.phase === "contract" ? game.bid : game.bid + 10;
    setBidValue(min);
    setSelectedCards([]);
  }, [game.phase, game.bid, game.round]);

  useEffect(() => {
    if (!roundOver) return;
    setDialog("round");
    const roundKey = `${game.gameId}:${game.round}`;
    setStats((previous) => {
      if (previous.lastRound === roundKey) return previous;
      const finished =
        game.phase === "gameOver" && previous.lastGame !== game.gameId;
      return {
        ...previous,
        rounds: previous.rounds + 1,
        best: Math.max(previous.best, game.scores[0]),
        games: previous.games + (finished ? 1 : 0),
        wins: previous.wins + (finished && game.winner === 0 ? 1 : 0),
        lastRound: roundKey,
        lastGame: finished ? game.gameId : previous.lastGame,
      };
    });
  }, [
    roundOver,
    game.gameId,
    game.round,
    game.phase,
    game.scores,
    game.winner,
  ]);

  useEffect(() => {
    if (dialog || roundOver) return;
    if (game.phase === "trickEnd") {
      const timer = window.setTimeout(
        () => dispatch({ type: "COLLECT" }),
        Math.max(950, speedDelay[settings.speed]),
      );
      return () => clearTimeout(timer);
    }
    if (game.turn === 0) return;
    const action = chooseAIAction(game);
    if (!action) return;
    const timer = window.setTimeout(
      () => dispatch(action),
      game.phase === "talon"
        ? Math.max(1400, speedDelay[settings.speed])
        : speedDelay[settings.speed],
    );
    return () => clearTimeout(timer);
  }, [game, settings.speed, dialog, roundOver]);

  function playSound() {
    if (!settings.sound) return;
    try {
      const context = audioRef.current ?? new AudioContext();
      audioRef.current = context;
      if (context.state === "suspended") void context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(470, context.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(
        280,
        context.currentTime + 0.07,
      );
      gain.gain.setValueAtTime(0.035, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.09);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.09);
    } catch {
      /* Audio is optional when a browser does not provide Web Audio. */
    }
  }

  function act(action: GameAction) {
    playSound();
    dispatch(action);
  }
  function newGame(nextPlayerName?: string) {
    const name = (nextPlayerName ?? playerName).trim().slice(0, 24);
    if (!name) return;
    savePlayerName(name);
    setPlayerName(name);
    setGameStarted(true);
    dispatch({ type: "RESET", playerName: name });
    setBidValue(110);
    setSelectedCards([]);
    setDialog(null);
  }
  function nextRound() {
    act({ type: "NEXT_ROUND" });
    setDialog(null);
  }
  function bomb() {
    act({ type: "BOMB", player: 0 });
    setDialog(null);
  }
  function onCardClick(cardId: string) {
    if (canExchange) {
      playSound();
      setSelectedCards((previous) =>
        previous.includes(cardId)
          ? previous.filter((id) => id !== cardId)
          : previous.length < 2
            ? [...previous, cardId]
            : [...previous.slice(0, 1), cardId],
      );
    } else if (canPlay) act({ type: "PLAY", player: 0, cardId });
  }

  let actionTitle = "Licytacja";
  let actionDescription =
    game.phase === "bidding" &&
    humanTurn &&
    game.bid + 10 > maxBid(game.hands[0])
      ? `Twoje karty pozwalają licytować do ${maxBid(game.hands[0])} pkt. Wybierz pas.`
      : "Ile punktów zdobędziesz w tym rozdaniu?";
  if (!humanTurn && !roundOver) {
    actionTitle =
      game.phase === "trickEnd"
        ? trickWinnerLabel
        : `${game.playerNames[game.turn]} ${game.phase === "playing" ? "wybiera kartę" : game.phase === "exchange" ? "przekazuje karty" : "myśli"}…`;
    actionDescription =
      game.phase === "bidding"
        ? `Aktualna stawka: ${game.bid} punktów. ${game.passed[0] ? "Czekasz na wynik licytacji." : "Za chwilę Twoja kolej."}`
        : game.phase === "talon"
          ? "Karty z musika są widoczne dla wszystkich."
          : "Rozsiądź się wygodnie. Dobry ruch wymaga chwili.";
  } else if (game.phase === "talon") {
    actionTitle = "Musik jest Twój";
    actionDescription =
      "Zabierz trzy karty. Potem podzielisz się z przeciwnikami.";
  } else if (game.phase === "exchange") {
    actionTitle = "Dwie karty dla towarzystwa";
    actionDescription = `Wybierz po jednej karcie dla ${game.playerNames[1]} i ${game.playerNames[2]}.`;
  } else if (game.phase === "contract") {
    actionTitle = "Na ile się umawiamy?";
    actionDescription = `Możesz podnieść kontrakt lub pozostać przy ${game.bid} punktach.`;
  } else if (game.phase === "playing") {
    actionTitle = "Twój ruch";
    actionDescription =
      !game.trick.length && pairSuits.length
        ? "Zagraj króla lub damę z pary, aby zameldować."
        : availableCards.length === 1
          ? "Masz jedną dozwoloną kartę. Zagraj ją na stół."
          : "Wybierz kartę. Pamiętaj o kolorze i przebijaniu.";
  } else if (game.phase === "trickEnd") {
    actionTitle = trickWinnerLabel;
    actionDescription = "Punkty za te karty trafią do zwycięzcy lewy.";
  } else if (roundOver) {
    actionTitle =
      game.phase === "gameOver"
        ? "To była dobra partia"
        : "Czas na kolejne rozdanie";
    actionDescription =
      game.phase === "gameOver"
        ? `${game.winner === 0 ? "Wygrywasz" : `${game.playerNames[game.winner!]} wygrywa`}. Może mały rewanż?`
        : "Nowe karty to zawsze nowe możliwości.";
  }

  const sortedPlayers = [0, 1, 2].sort(
    (a, b) => game.scores[b] - game.scores[a],
  );
  const recentEvents = [...game.log]
    .reverse()
    .filter((event) => event.round === game.round)
    .slice(0, 4);
  const cardScale = Math.min(1.2, Math.max(0.8, settings.cardScale));
  const canBomb =
    game.bidder === 0 &&
    ["talon", "exchange", "contract"].includes(game.phase);

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
        <aside className="sidebar">
          <button
            className="brand"
            aria-label="Tysiąc, Twój stolik"
            onClick={closeDialog}
          >
            <span className="brand-emblem">
              <span />
              <span />
              <span />
              <span />
            </span>
            <span>
              tysiąc<span className="brand-period">.</span>
            </span>
          </button>
          <div className="brand-subtitle">DOBRZE ROZEGRANY CZAS</div>
          <nav className="sidebar-nav" aria-label="Menu główne">
            <button
              className="nav-item active"
              onClick={closeDialog}
              title="Twój stolik"
            >
              <Spade size={19} strokeWidth={1.7} />
              <span>Twój stolik</span>
              <span className="nav-active-dot" />
            </button>
            <button
              className="nav-item"
              onClick={() => setDialog("stats")}
              title="Statystyki"
            >
              <ChartNoAxesColumnIncreasing size={19} strokeWidth={1.7} />
              <span>Statystyki</span>
            </button>
            <div className="nav-item local-status" title="Gra z komputerem">
              <Bot size={19} strokeWidth={1.7} aria-hidden="true" />
              <span>Gra z komputerem</span>
            </div>
            <button
              className="nav-item"
              onClick={() => setDialog("rules")}
              title="Zasady gry"
            >
              <BookOpen size={19} strokeWidth={1.7} />
              <span>Zasady gry</span>
            </button>
            <div className="nav-divider" />
            <button
              className="nav-item new-game-nav"
              onClick={() => setDialog("newGame")}
              title="Nowa gra"
            >
              <Plus size={19} strokeWidth={1.7} />
              <span>Nowa gra</span>
            </button>
          </nav>
          <div className="sidebar-tagline">
            <div className="tagline-suits">
              <SuitIcon suit="spades" size={14} />
              <SuitIcon suit="hearts" size={14} />
              <SuitIcon suit="clubs" size={14} />
              <SuitIcon suit="diamonds" size={14} />
            </div>
            <p>
              Dobra gra.
              <br />W dobrym towarzystwie.
            </p>
            <span>Mała przerwa. Wielka klasyka.</span>
          </div>
          <button
            className="sidebar-profile"
            onClick={() => setDialog("settings")}
            title="Ustawienia Twojego profilu"
          >
            <Avatar player={0} small />
            <span>
              <strong>Twój profil</strong>
              <small>Gracz lokalny</small>
            </span>
            <Settings2 size={17} />
          </button>
        </aside>

        <main className="main-content">
          <header className="page-header">
            <div>
              <div className="eyebrow">TWOJA CHWILA PRZY STOLIKU</div>
              <h1>Wszystkie karty na stół.</h1>
            </div>
          </header>

          <div className="game-layout">
            <section className="play-column" aria-label="Stół do gry w tysiąca">
              <div className="section-heading">
                <h2>
                  Twój stolik<span className="table-mode">Klasyczny</span>
                </h2>
                <span className="round-number">
                  Rozdanie {String(game.round).padStart(2, "0")}
                </span>
              </div>

              <motion.div
                className="game-table"
                style={{ "--card-scale": cardScale } as CSSProperties}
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
                  <div className="table-trump-status" aria-live="polite">
                    {game.trump !== null && game.trumpPlayer !== null ? (
                      <span className="table-trump-item">
                        <SuitIcon
                          suit={game.trump}
                          size={12}
                          className={
                            game.trump === "hearts" || game.trump === "diamonds"
                              ? "red-suit"
                              : ""
                          }
                        />
                        <span className="trump-player-name">
                          {game.playerNames[game.trumpPlayer]}
                          {" · "}
                        </span>
                        <span className="trump-suit-name">
                          {SUIT_NAMES[game.trump]}
                        </span>{" "}
                        <strong>{MELD_POINTS[game.trump]} pkt</strong>
                      </span>
                    ) : (
                      <span>Brak atu</span>
                    )}
                  </div>
                  <div className="table-tool-group">
                    <button
                      title={settings.sound ? "Wyłącz dźwięk" : "Włącz dźwięk"}
                      aria-label={
                        settings.sound ? "Wyłącz dźwięk" : "Włącz dźwięk"
                      }
                      onClick={() =>
                        setSettings((previous) => ({
                          ...previous,
                          sound: !previous.sound,
                        }))
                      }
                    >
                      {settings.sound ? (
                        <Volume2 size={16} />
                      ) : (
                        <VolumeX size={16} />
                      )}
                    </button>
                  </div>
                </div>
                {(game.phase === "contract" ||
                  game.phase === "playing" ||
                  game.phase === "trickEnd") && (
                  <div className="table-round-target" aria-live="polite">
                    Do ugrania: <strong>{game.bid} pkt</strong>
                  </div>
                )}
                <PlayerSeat player={1} game={game} />
                <PlayerSeat player={2} game={game} />
                <div className="table-watermark" aria-hidden="true">
                  tysiąc<span>.</span>
                  <small>DOBRZE ROZEGRANY CZAS</small>
                </div>

                <AnimatePresence mode="wait">
                  {(game.phase === "bidding" || game.phase === "talon") && (
                    <motion.div
                      key="talon"
                      className="table-center talon-center"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                    >
                      <span className="table-eyebrow">
                        {game.phase === "bidding"
                          ? "CZAS NA LICYTACJĘ"
                          : "OTO KARTY Z MUSIKA"}
                      </span>
                      <div
                        className={`talon-cards ${game.phase === "talon" ? "talon-revealed" : ""}`}
                      >
                        {(game.phase === "bidding"
                          ? game.talon
                          : game.revealedTalon
                        ).map((card, index) => (
                          <motion.div
                            key={card.id}
                            style={{
                              rotate: (index - 1) * 7,
                              y: index === 1 ? -4 : 0,
                            }}
                            className="talon-card"
                          >
                            {game.phase === "bidding" ? (
                              <CardBack />
                            ) : (
                              <PlayingCard card={card} />
                            )}
                          </motion.div>
                        ))}
                      </div>
                      <span className="talon-caption">
                        Musik <i /> 3 karty
                      </span>
                    </motion.div>
                  )}
                  {(game.phase === "exchange" || game.phase === "contract") && (
                    <motion.div
                      key="prepare"
                      className="table-center prepare-center"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                    >
                      <span className="prepare-icon">
                        {game.phase === "exchange" ? (
                          <UsersRound size={25} strokeWidth={1.2} />
                        ) : (
                          <Crown size={27} strokeWidth={1.2} />
                        )}
                      </span>
                      <h3>
                        {game.phase === "exchange"
                          ? humanTurn
                            ? "Podziel się kartami."
                            : "Mała wymiana kart."
                          : "Słowo przy stoliku."}
                      </h3>
                      <p>
                        {game.phase === "exchange"
                          ? humanTurn
                            ? `${selectedCards.length} z 2 kart wybranych`
                            : `${game.playerNames[game.bidder]} wybiera karty dla Was.`
                          : `Kontrakt: co najmniej ${game.bid} punktów`}
                      </p>
                    </motion.div>
                  )}
                  {(game.phase === "playing" || game.phase === "trickEnd") && (
                    <motion.div
                      key="trick"
                      className="table-center trick-center"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                    >
                      <div className="trick-cards">
                        {game.trick.length === 0 ? (
                          <div className="empty-trick">
                            <SuitIcon suit="diamonds" size={21} />
                            <span>
                              {humanTurn
                                ? "Twój ruch otwiera lewę"
                                : `${game.playerNames[game.turn]} rozpoczyna lewę`}
                            </span>
                          </div>
                        ) : (
                          game.trick.map((play) => (
                            <motion.div
                              className={`trick-card played-by-${play.player}`}
                              key={play.card.id}
                              initial={{
                                opacity: 0,
                                x:
                                  play.player === 1
                                    ? -90
                                    : play.player === 2
                                      ? 90
                                      : 0,
                                y: play.player === 0 ? 90 : -25,
                                rotate: 0,
                              }}
                              animate={{
                                opacity: 1,
                                x:
                                  play.player === 1
                                    ? -54
                                    : play.player === 2
                                      ? 54
                                      : 0,
                                y: play.player === 0 ? 30 : -17,
                                rotate:
                                  play.player === 1
                                    ? -12
                                    : play.player === 2
                                      ? 12
                                      : 2,
                              }}
                              transition={{
                                type: "spring",
                                stiffness: 220,
                                damping: 24,
                              }}
                            >
                              <PlayingCard card={play.card} />
                            </motion.div>
                          ))
                        )}
                      </div>
                      <span className="trick-caption">
                        {game.phase === "trickEnd"
                          ? trickWinnerLabel
                          : `${game.bidder === 0 ? "Grasz" : `${game.playerNames[game.bidder]} gra`} za ${game.bid}`}
                      </span>
                    </motion.div>
                  )}
                  {roundOver && (
                    <motion.div
                      key="finished"
                      className="table-center finished-center"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                    >
                      <Crown size={32} strokeWidth={1.2} />
                      <h3>
                        {game.phase === "gameOver"
                          ? "Dobra partia."
                          : "Dobre rozdanie."}
                      </h3>
                      <button onClick={() => setDialog("round")}>
                        Zobacz wyniki <ArrowRight size={14} />
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div
                  className={`human-hand ${game.hands[0].length > 8 ? "hand-large" : ""}`}
                  aria-label="Twoje karty"
                >
                  {game.hands[0].map((card, index) => {
                    const meld =
                      pairSuits.includes(card.suit) &&
                      ["Q", "K"].includes(card.rank) &&
                      !game.melded[0].includes(card.suit);
                    const selected = selectedCards.includes(card.id);
                    return (
                      <PlayingCard
                        key={card.id}
                        card={card}
                        index={index}
                        total={game.hands[0].length}
                        interactive={canPlay || canExchange}
                        disabled={
                          canPlay &&
                          !availableCards.some((c) => c.id === card.id)
                        }
                        selected={selected}
                        meld={meld}
                        recipient={
                          selected
                            ? game.playerNames[selectedCards.indexOf(card.id) + 1]
                            : undefined
                        }
                        onClick={() => onCardClick(card.id)}
                      />
                    );
                  })}
                </div>
                <div
                  className={`human-seat ${humanTurn && !roundOver && game.phase !== "trickEnd" ? "your-turn" : ""}`}
                >
                  <Avatar
                    player={0}
                    small
                    active={
                      humanTurn && !roundOver && game.phase !== "trickEnd"
                    }
                  />
                  <strong>{game.playerNames[0]}</strong>{" "}
                  {game.dealer === 0 && (
                    <span className="human-dealer" title="Rozdający">
                      R
                    </span>
                  )}
                  <span className="human-seat-divider" />
                  <span className="human-status">
                    {humanTurn && !roundOver && game.phase !== "trickEnd"
                      ? "Twój ruch"
                      : roundOver
                        ? `${game.roundPoints[0]} pkt w rozdaniu`
                        : game.passed[0] && game.phase === "bidding"
                          ? "Pas"
                          : game.bidder === 0 && game.phase !== "bidding"
                            ? `Grasz za ${game.bid}`
                            : "Dobrego rozdania"}
                  </span>
                  <span className="seat-score" title="Wynik ogólny">
                    {game.scores[0]}
                  </span>
                  {game.roundPoints[0] > 0 && (
                    <span
                      className="seat-round-points"
                      title="Punkty w tym rozdaniu"
                    >
                      +{game.roundPoints[0]}
                    </span>
                  )}
                </div>
                <div className="table-bottom-left">
                  <ShieldCheck size={12} />
                  TWOJE KARTY, TWÓJ RUCH
                </div>
                <div className="table-bottom-right">
                  {game.phase === "playing" || game.phase === "trickEnd"
                    ? `${game.roundPoints[0]} pkt`
                    : "DO 1000 PKT"}
                </div>
                <div className="action-buttons">
                  {canBomb && (
                    <button
                      className="button button-outline bomb-button"
                      title="Zrezygnuj z rozdania przed pierwszym ruchem"
                      aria-label="Bomba"
                      onClick={() => setDialog("bomb")}
                    >
                      <Bomb size={17} aria-hidden="true" />
                      <span className="bomb-button-label">Bomba</span>
                    </button>
                  )}
                  {humanTurn && game.phase === "bidding" && (
                    <>
                      <BidStepper
                        value={bidValue}
                        min={game.bid + 10}
                        max={maxBid(game.hands[0])}
                        onChange={setBidValue}
                      />
                      <button
                        className="button button-outline pass-button"
                        onClick={() => act({ type: "PASS", player: 0 })}
                      >
                        Pas
                      </button>
                      <button
                        className="button button-gold bid-button"
                        disabled={bidValue > maxBid(game.hands[0])}
                        onClick={() =>
                          act({ type: "BID", player: 0, amount: bidValue })
                        }
                      >
                        Licytuj {bidValue}
                        <ArrowRight size={16} />
                      </button>
                    </>
                  )}
                  {humanTurn && game.phase === "talon" && (
                    <button
                      className="button button-gold"
                      onClick={() => act({ type: "TAKE_TALON", player: 0 })}
                    >
                      Zabierz musik
                      <ArrowRight size={16} />
                    </button>
                  )}
                  {canExchange && (
                    <>
                      <span className="selection-count">
                        {selectedCards.length}
                        <span>/ 2</span>
                      </span>
                      <button
                        className="button button-gold"
                        disabled={selectedCards.length !== 2}
                        onClick={() =>
                          act({
                            type: "EXCHANGE",
                            player: 0,
                            cards: selectedCards,
                          })
                        }
                      >
                        Przekaż karty
                        <ArrowRight size={16} />
                      </button>
                    </>
                  )}
                  {humanTurn && game.phase === "contract" && (
                    <>
                      <BidStepper
                        value={bidValue}
                        min={game.bid}
                        max={Math.max(game.bid, maxBid(game.hands[0]))}
                        onChange={setBidValue}
                      />
                      <button
                        className="button button-gold"
                        onClick={() =>
                          act({ type: "DECLARE", player: 0, amount: bidValue })
                        }
                      >
                        Gram za {bidValue}
                        <Check size={16} />
                      </button>
                    </>
                  )}
                  {game.phase === "playing" && (
                    <button
                      className="last-trick-button"
                      disabled={!game.lastTrick.length}
                      onClick={() => setDialog("lastTrick")}
                    >
                      <History size={16} />
                      <span>Ostatnia lewa</span>
                    </button>
                  )}
                  {!humanTurn &&
                    !roundOver &&
                    !["playing", "trickEnd"].includes(game.phase) && (
                      <span
                        className="thinking-dots"
                        aria-label="Przeciwnik myśli"
                      >
                        <i />
                        <i />
                        <i />
                      </span>
                    )}
                  {roundOver && (
                    <button
                      className="button button-gold"
                      onClick={
                        game.phase === "gameOver"
                          ? () => setDialog("newGame")
                          : nextRound
                      }
                    >
                      {game.phase === "gameOver"
                        ? "Zagraj ponownie"
                        : "Następne rozdanie"}
                      <ArrowRight size={16} />
                    </button>
                  )}
                </div>
              </motion.div>

              <div
                className={`action-dock ${humanTurn && !roundOver ? "dock-active" : ""}`}
              >
                <div className="action-copy">
                  <span className="action-icon">
                    {game.phase === "bidding" ? (
                      <Gavel size={21} strokeWidth={1.6} />
                    ) : roundOver ? (
                      <Flag size={21} strokeWidth={1.6} />
                    ) : (
                      <Spade size={21} strokeWidth={1.6} />
                    )}
                  </span>
                  <div aria-live="polite">
                    <h3>
                      {actionTitle}
                      {humanTurn && !roundOver && (
                        <span className="action-live-dot" />
                      )}
                    </h3>
                    <p>{actionDescription}</p>
                  </div>
                </div>
              </div>
              <footer className="table-footer">
                <span>
                  <CloudCheck size={13} />
                  {saved
                    ? "Twój stolik zapisuje się automatycznie"
                    : "Zapis niedostępny w tej przeglądarce"}
                </span>
                <span>Bez pośpiechu. Po prostu dobra gra.</span>
              </footer>
            </section>

            <aside className="game-aside" aria-label="Wyniki i przebieg gry">
              <section className="score-section">
                <div className="aside-heading">
                  <h2>Przy stoliku</h2>
                  <UsersRound size={16} />
                </div>
                <div className="score-caption">
                  <span>GRACZ</span>
                  <span>PUNKTY</span>
                </div>
                <div className="score-list">
                  {sortedPlayers.map((player, index) => (
                    <div
                      className={`score-row ${player === 0 ? "your-score" : ""}`}
                      key={player}
                    >
                      <span className="score-position">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <Avatar
                        player={player}
                        small
                        avatar={player === 0 ? undefined : getAvatarForPlayer(game.playerNames[player])}
                      />
                      <div className="score-name">
                        <strong>
                          {game.playerNames[player]}
                          {player === 0 && <span> to Ty</span>}
                        </strong>
                        <div className="score-track">
                          <motion.span
                            initial={false}
                            animate={{
                              width: `${Math.max(0, Math.min(100, game.scores[player] / 10))}%`,
                            }}
                          />
                        </div>
                      </div>
                      <strong className="score-value">
                        {game.scores[player]}
                      </strong>
                    </div>
                  ))}
                </div>
                <div className="score-goal">
                  <Flag size={13} />
                  <span>
                    Pierwszy do <strong>1000</strong> wygrywa.
                  </span>
                </div>
              </section>

              <section
                className={`activity-section ${activityOpen ? "activity-open" : ""}`}
              >
                <div className="aside-heading">
                  <h2>
                    <button
                      type="button"
                      className="activity-toggle"
                      aria-expanded={activityOpen}
                      onClick={() => setActivityOpen((open) => !open)}
                    >
                      Przebieg gry
                      <ChevronDown size={13} className="activity-chevron" />
                    </button>
                  </h2>
                  <button
                    className="bare-icon"
                    onClick={() => setDialog("history")}
                    title="Pełna historia gry"
                    aria-label="Pełna historia gry"
                  >
                    <History size={16} />
                  </button>
                </div>
                {activityOpen && (
                  <>
                <div className="activity-label">
                  <span />
                  ROZDANIE {String(game.round).padStart(2, "0")}
                </div>
                <div className="activity-list" aria-live="polite">
                  <AnimatePresence initial={false}>
                    {recentEvents.map((event, index) => (
                      <motion.div
                        className={`activity-item event-${event.kind} ${index === 0 ? "latest-event" : ""}`}
                        key={event.id}
                        initial={{ opacity: 0, x: 6 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.25 }}
                      >
                        <span className="activity-bullet" />
                        <p>{event.text}</p>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
                <button
                  className="text-link history-link"
                  onClick={() => setDialog("history")}
                >
                  Cała historia
                  <ChevronRight size={13} />
                </button>
                  </>
                )}
              </section>

              <section className="table-tip">
                <div className="tip-illustration" aria-hidden="true">
                  <span>
                    <b>K</b>
                    <SuitIcon suit="hearts" size={16} />
                  </span>
                  <span>
                    <b>Q</b>
                    <SuitIcon suit="hearts" size={16} />
                  </span>
                  <i>+100</i>
                </div>
                <span className="eyebrow">MAŁA PODPOWIEDŹ</span>
                <h3>Zgrana para ma moc.</h3>
                <p>
                  Król i dama w jednym kolorze to meldunek. Ten w kierach jest
                  wart aż 100 punktów.
                </p>
                <button
                  className="text-link"
                  onClick={() => setDialog("rules")}
                >
                  Poznaj meldunki
                  <ArrowUpRight size={13} />
                </button>
              </section>
            </aside>
          </div>
          <div className="mobile-settings">
            <span>
              <UsersRound size={13} />
              {game.playerNames.join(", ")}. Dobry skład.
            </span>
            <button onClick={() => setDialog("settings")}>
              <Settings2 size={15} />
              Ustawienia
            </button>
          </div>
        </main>

        <AnimatePresence>
          <Dialogs
            key={dialog ?? "closed"}
            kind={dialog}
            game={game}
            stats={stats}
            settings={settings}
            onClose={closeDialog}
            onSettings={setSettings}
            onNewGame={newGame}
            onRequestNewGame={() => setDialog("newGame")}
            onNextRound={nextRound}
            onBomb={bomb}
            playerName={playerName}
          />
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
