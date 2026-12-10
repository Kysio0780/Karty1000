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
  Layers,
  Loader2,
  Minus,
  Plus,
  Settings2,
  ShieldCheck,
  Spade,
  UserRound,
  UsersRound,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import {
  AI_DIFFICULTY_LABELS,
  AI_NAMES,
  aiDifficultyStars,
  createGame,
  gameReducer,
  isGameState,
  legalCards,
  marriages,
  maxBid,
  MELD_POINTS,
  SUIT_NAMES,
  type AIDifficulty,
  type Difficulty,
  type GameAction,
  type GameState,
} from "./game";
import { createLoopbackTransport, createWebRtcTransport, isSdpPayload, type Transport, type PlayerId } from "./network/transport";
import { createPeerTransport } from "./network/peerTransport";
import { isValidRoomCode, normalizeRoomCode } from "./network/roomCode";
import { sanitizeName } from "./utils/names";
import PanTable from "./pan/PanTable";
import { clearSavedPanGame } from "./pan/storage";
import { createPanGame, panReducer, type PanAction, type PanGameState } from "./pan/pan";
import {
  compressPanSignal,
  createPanLink,
  createPanPeerLink,
  decompressPanSignal,
  type PanLink,
} from "./network/panTransport";
import { getGame, type GameId } from "./games/registry";
import { hasSavedGame, resolveBoot } from "./games/boot";
import { CardBack, PlayingCard } from "./components/Cards";
import MakaoTable from "./makao/MakaoTable";
import {
  createMakaoGame,
  makaoReducer,
  type MakaoAction,
  type MakaoGameState,
} from "./makao/makao";
import { clearSavedMakaoGame } from "./makao/storage";
import {
  compressMakaoSignal,
  createMakaoLink,
  createMakaoPeerLink,
  decompressMakaoSignal,
  type MakaoLink,
} from "./network/makaoTransport";
import Dialogs, { type DialogKind } from "./components/Dialogs";
import StartPage from "./components/StartPage";
import SuitIcon from "./components/SuitIcon";
import {
  clearSavedGame,
  DEFAULT_STATS,
  loadGame,
  readPlayerName,
  readSettings,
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

// Układ desktopowy (≥941px) — potrzebny, by baner rozdania istniał w DOM tylko na desktopie.
function useDesktopLayout() {
  const query = "(min-width: 941px)";
  const [matches, setMatches] = useState(
    () => window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return matches;
}

export default function App() {
  const [game, dispatch] = useReducer(
    (
      state: GameState,
      action:
        | GameAction
        | { type: "RESET"; playerName: string; difficulty: Difficulty }
        | { type: "HYDRATE"; state: GameState },
    ) => {
      if (action.type === "RESET") {
        return createGame(Math.random, action.playerName, action.difficulty);
      }
      if (action.type === "HYDRATE") {
        if (!isGameState(action.state)) {
          // Stan od zdalnego peera nie przechodzi walidatora zapisu.
          console.warn("HYDRATE: odrzucono nieprawidłowy stan gry.");
          return state;
        }
        return action.state;
      }
      return gameReducer(state, action);
    },
    undefined,
    loadGame,
  );

  // Bootstrap: imię + zapis ostatniej gry → stolik, inaczej strona startowa.
  const [boot] = useState(() =>
    resolveBoot({
      playerName: readPlayerName(),
      lastGame: readSettings().lastGame,
      hasSave: hasSavedGame,
    }),
  );
  const [playerName, setPlayerName] = useState(readPlayerName);
  const [settings, setSettings] = useState<Settings>(readSettings);
  const [gameStarted, setGameStarted] = useState(boot.screen === "table");
  const [startPageOpen, setStartPageOpen] = useState(boot.screen === "start");
  const [startNotice, setStartNotice] = useState("");
  const [currentGame, setCurrentGame] = useState<GameId>(boot.game);
  const [panKey, setPanKey] = useState(0);
  const [panInProgress, setPanInProgress] = useState(false);
  // Makao: liczba miejsc i typy przeciwników (AI / Wi-Fi) z dialogu nowej gry.
  const [makaoKey, setMakaoKey] = useState(0);
  const [makaoInProgress, setMakaoInProgress] = useState(false);
  const [makaoSetup, setMakaoSetup] = useState<{
    playerCount: number;
    seats: ("ai" | "remote")[];
    /** Poziom per miejsce AI; null = poziom globalny z ustawień. */
    levels: (AIDifficulty | null)[];
  }>({ playerCount: 3, seats: ["ai", "ai"], levels: [null, null] });
  // „Przez Wi-Fi” w Makao: host + gość + AI na wolnych miejscach.
  const [makaoMode, setMakaoMode] = useState<{
    role: "host" | "guest";
    localSeat: number;
    remoteSeat: number;
    connected: boolean;
    kind: "peer" | "manual";
  } | null>(null);
  const [makaoState, setMakaoState] = useState<MakaoGameState | null>(null);
  const [makaoHostCode, setMakaoHostCode] = useState("");
  const [makaoGuestAnswer, setMakaoGuestAnswer] = useState("");
  const [makaoError, setMakaoError] = useState("");
  // Odliczanie po rozłączeniu gościa: po 10 s AI przejmuje jego miejsce.
  const [makaoDisconnect, setMakaoDisconnect] = useState<number | null>(null);
  const makaoLinkRef = useRef<MakaoLink | null>(null);
  const makaoStateRef = useRef<MakaoGameState | null>(null);
  const makaoClientNameRef = useRef("");
  const makaoLeavingRef = useRef(false);
  // „Przez Wi-Fi” w Panie: host + gość + AI (osobny link, Tysiąc nietknięty).
  const [panMode, setPanMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1;
    connected: boolean;
    /** Kod pokoju (PeerJS) albo ręczne kody SDP. */
    kind: "peer" | "manual";
  } | null>(null);
  const [panState, setPanState] = useState<PanGameState | null>(null);
  const [panHostCode, setPanHostCode] = useState("");
  const [panGuestAnswer, setPanGuestAnswer] = useState("");
  const [panError, setPanError] = useState("");
  const panLinkRef = useRef<PanLink | null>(null);
  const panStateRef = useRef<PanGameState | null>(null);
  const panClientNameRef = useRef("");
  const panLeavingRef = useRef(false);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [stats, setStats] = useState<Stats>(() =>
    readStored(STATS_KEY, DEFAULT_STATS),
  );
  // Multiplayer state
  const [isMultiplayer, setIsMultiplayer] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [mpPlayerId, setMpPlayerId] = useState<0 | 1 | 2>(0);
  const [mpPlayerNames, setMpPlayerNames] = useState<string[]>([]);
  const [mpConnected, setMpConnected] = useState(false);
  const [mpError, setMpError] = useState("");
  const [mpPendingSignal, setMpPendingSignal] = useState<{
    type: "offer" | "answer";
    sdp: string;
    playerName: string;
  } | null>(null);
  const [mpHumanCount, setMpHumanCount] = useState(2);
  // Tysiąc: kod pokoju (PeerJS) albo ręczne kody SDP (fallback).
  const [mpLinkMode, setMpLinkMode] = useState<"manual" | "peer">("manual");
  const [mpRoomCode, setMpRoomCode] = useState("");
  const [mpPeerError, setMpPeerError] = useState("");
  const mpRoomRef = useRef(""); // 1, 2, or 3 humans including host
  // Disconnect toast notification
  const [mpDisconnectToast, setMpDisconnectToast] = useState<string | null>(null);
  const [selectedCards, setSelectedCards] = useState<string[]>([]);
  const [bidValue, setBidValue] = useState(game.bid + 10);
  const [saved, setSaved] = useState(true);
  const [activityOpen, setActivityOpen] = useState(
    () => window.matchMedia("(min-width: 941px)").matches,
  );
  const audioRef = useRef<AudioContext | null>(null);
  const closeDialog = useCallback(() => {
    if (gameStarted || startPageOpen) setDialog(null);
  }, [gameStarted, startPageOpen]);

  // Transport layer for action routing (Phase 1: loopback)
  const transportRef = useRef<Transport | null>(null);
  const gameRef = useRef(game);
  gameRef.current = game; // Always current for transport callbacks
  const offerCreatedRef = useRef(false);
  const offerHandledRef = useRef(false);
  const wasMpClientRef = useRef(false);

  // Reset signaling deduplication flags on new game
  useEffect(() => {
    offerCreatedRef.current = false;
    offerHandledRef.current = false;
  }, [game.gameId]);

  // Set guard when leaving multiplayer: prevents save overwrite after disconnect
  // when loopback AI runs on stale MP state. Reset in newGame().
  useEffect(() => {
    if (isMultiplayer) return;
    wasMpClientRef.current = true;
  }, [isMultiplayer]);

  // Auto-dismiss disconnect toast after 3 seconds
  useEffect(() => {
    if (!mpDisconnectToast) return;
    const timer = setTimeout(() => {
      setMpDisconnectToast(null);
    }, 3000);
    return () => clearTimeout(timer);
  }, [mpDisconnectToast]);

  // Initialize transport once per multiplayer session (NOT on gameId changes —
  // destroying the transport would close the RTCPeerConnection mid-game).
  // Re-initializes only when entering/leaving multiplayer or changing host role.
  useEffect(() => {
    if (transportRef.current) {
      transportRef.current.destroy();
    }

    let transport: Transport;
    // Offline AI loopback runs only for the table that is actually displayed.
    // A paused transport (Pan on screen) keeps the Tysiąc save untouched.
    const offlinePaused = !isMultiplayer && currentGame !== "tysiac";

    if (isMultiplayer) {
      // Determine human player IDs based on human count (1-3, including host)
      // Host is always player 0; remaining humans are assigned sequentially
      const aiLevels = game.aiLevels ?? ["hard", "hard"];
      const humanPlayerIds: Set<PlayerId> = new Set();
      if (isHost) {
        humanPlayerIds.add(0); // Host is always human
        // Assign remaining humans: 1, 2, ... up to mpHumanCount-1
        for (let i = 1; i < mpHumanCount; i++) {
          humanPlayerIds.add(i as PlayerId);
        }
      } else {
        // Client: human ID will be updated on player-assign; mark initial as human
        humanPlayerIds.add(mpPlayerId);
      }
      // Wspólne zachowanie połączenia (kod pokoju i ręczne kody SDP).
      const mpCallbacks = {
        onConnectionChange: (connected: boolean) => {
          setMpConnected(connected);
          if (connected) {
            setDialog((d) => (d === "multiplayer" ? null : d));
          } else if (isMultiplayer && gameStarted) {
            const toastMessage = isHost
              ? "Połączenie z graczem utracone. Powrót do menu..."
              : "Połączenie z gospodarzem utracone. Powrót do menu...";
            setMpDisconnectToast(toastMessage);
            if (isHost) {
              setTimeout(() => {
                setMpDisconnectToast(null);
                setIsMultiplayer(false);
                setIsHost(false);
                setGameStarted(false);
                setMpError("Połączenie utracone");
                clearSavedGame();
                openStartPage();
              }, 5000);
            } else {
              setIsMultiplayer(false);
              setIsHost(false);
              setGameStarted(false);
              setMpError("Połączenie utracone");
              clearSavedGame();
              openStartPage();
            }
          } else if (isMultiplayer) {
            setMpError("Połączenie utracone");
          }
        },
        onPlayerAssigned: (playerId: PlayerId, playerNames: string[]) => {
          setMpPlayerId(playerId);
          setMpPlayerNames(playerNames);
        },
        onGameStart: (state: GameState) => {
          dispatch({ type: "HYDRATE", state });
        },
      };

      if (mpLinkMode === "peer") {
        // Kod pokoju: SDP wymienia PeerJS, gracz wpisuje 6 znaków.
        transport = createPeerTransport({
          isHost,
          roomCode: mpRoomRef.current,
          localPlayerId: mpPlayerId,
          playerName: playerName || (isHost ? "Gospodarz" : "Gość"),
          aiLevels,
          random: Math.random,
          getState: () => gameRef.current,
          applyAction: (action) => {
            const newState = gameReducer(gameRef.current, action);
            dispatch(action);
            return newState;
          },
          getSpeed: () => settings.speed,
          onRoomReady: (code) => {
            mpRoomRef.current = code;
            setMpRoomCode(code);
          },
          onClientName: (name) => {
            const clientName = sanitizeName(name, "Gość");
            const current = gameRef.current;
            const renamed = {
              ...current,
              playerNames: [
                current.playerNames[0],
                clientName,
                current.playerNames[2],
              ] as [string, string, string],
            };
            gameRef.current = renamed;
            dispatch({ type: "HYDRATE", state: renamed });
          },
          onError: (message) => {
            setMpPeerError(message);
            setMpError(message);
          },
          ...mpCallbacks,
        });
      } else {
      // WebRTC transport for multiplayer
      transport = createWebRtcTransport({
        localPlayerId: mpPlayerId,
        aiLevels: aiLevels,
        random: Math.random,
        getState: () => gameRef.current,
        applyAction: (action) => {
          const newState = gameReducer(gameRef.current, action);
          dispatch(action);
          return newState;
        },
        getSpeed: () => settings.speed,
        isHost,
        playerName: playerName || (isHost ? "Gospodarz" : "Gość"),
        onSignal: (message) => {
          // Handle signaling messages for manual copy-paste
          if (message.type === "offer" || message.type === "answer") {
            setMpPendingSignal(message);
          }
          // ICE candidates are embedded in the SDP (we wait for gathering to finish),
          // so no separate candidate forwarding is needed. Forwarding our own
          // candidates back into our own PC before setRemoteDescription causes
          // "remote description was null".
        },
        onConnectionChange: (connected) => {
          setMpConnected(connected);
          if (connected) {
            // Free the table once the session is live; the WiFi nav item stays active.
            setDialog((d) => (d === "multiplayer" ? null : d));
          } else if (isMultiplayer && gameStarted) {
            // Show toast in game view when disconnected mid-game
            const toastMessage = isHost
              ? "Połączenie z graczem utracone. Powrót do menu..."
              : "Połączenie z gospodarzem utracone. Powrót do menu...";
            setMpDisconnectToast(toastMessage);
            if (isHost) {
              // Host: auto-dismiss toast and return to menu after a delay
              setTimeout(() => {
                setMpDisconnectToast(null);
                setIsMultiplayer(false); // Trigger transport cleanup
                setIsHost(false);
                setGameStarted(false); // Clean up game view
                setMpError("Połączenie utracone");
                clearSavedGame(); // Clean up localStorage
                openStartPage(); // Wróć do strony startowej
              }, 5000);
            } else {
              // Client: immediately clean up view state and return to menu
              setIsMultiplayer(false);
              setIsHost(false);
              setGameStarted(false);
              setMpError("Połączenie utracone");
              clearSavedGame();
              openStartPage(); // Wróć do strony startowej od razu
              // Toast will be dismissed by its 3s auto-dismiss (see mp-disconnect-toast rendering)
            }
          } else if (isMultiplayer) {
            setMpError("Połączenie utracone");
          }
        },
        onPlayerAssigned: (playerId, playerNames) => {
          setMpPlayerId(playerId);
          setMpPlayerNames(playerNames);
        },
        onGameStart: (state) => {
          // Client receives initial state from host
          dispatch({ type: "HYDRATE", state });
        },
      });
      }
    } else {
      // Loopback transport for offline play
      transport = createLoopbackTransport({
        localPlayerId: 0,
        aiLevels: game.aiLevels ?? ["hard", "hard"],
        random: Math.random,
        getState: () => gameRef.current,
        applyAction: (action) => {
          const newState = gameReducer(gameRef.current, action);
          dispatch(action);
          return newState;
        },
        getSpeed: () => settings.speed,
      });
    }

    transportRef.current = transport;
    if (!offlinePaused) transport.init(mpPlayerId);

    // Host creates the offer once, immediately after its transport is ready.
    if (isMultiplayer && isHost && mpLinkMode === "manual" && transport._signaling) {
      if (!offerCreatedRef.current) {
        offerCreatedRef.current = true;
        transport._signaling.createOffer().catch((error: unknown) => {
          setMpError(
            "Nie udało się utworzyć kodu salonika: " +
              (error instanceof Error ? error.message : "błąd połączenia"),
          );
        });
      }
    }

    // Subscribe to state updates (for WebRTC client)
    const unsubscribeState = transport.onState((state) => {
      if (isMultiplayer && !isHost) {
        dispatch({ type: "HYDRATE", state });
      }
    });

    // Subscribe to actions from other players (for AI simulation)
    const unsubscribeAction = transport.onAction(() => {
      // Actions are already applied by host, this is for observation
    });

    return () => {
      unsubscribeState();
      unsubscribeAction();
      // Only notify connection loss if we're still in multiplayer mode
      // (not during intentional cleanup like mode switch or new game)
      if (isMultiplayer) {
        setMpConnected(false);
        setMpError("Połączenie utracone");
      }
      transport.destroy();
      transportRef.current = null;
    };
  }, [isMultiplayer, isHost, settings.speed, mpHumanCount, currentGame, mpLinkMode]); // Re-initialize only on mode/role change or game switch

  // Client handles an incoming offer on the EXISTING transport — no re-init, so
  // the RTCPeerConnection that produced the answer stays alive for the answer.
  useEffect(() => {
    if (!isMultiplayer || isHost || mpPendingSignal?.type !== "offer") return;
    const signaling = transportRef.current?._signaling;
    if (!signaling || offerHandledRef.current) return;
    offerHandledRef.current = true;
    signaling.handleOffer(mpPendingSignal.sdp).catch((error: unknown) => {
      setMpError(
        "Nie udało się połączyć: " +
          (error instanceof Error ? error.message : "nieprawidłowy kod"),
      );
    });
  }, [mpPendingSignal, isMultiplayer, isHost]);

  const desktopLayout = useDesktopLayout();
  const activeGame = getGame(currentGame);
  const humanPlayerId = isMultiplayer ? mpPlayerId : 0;
  const humanTurn = game.turn === humanPlayerId;
  const canPlay = humanTurn && game.phase === "playing";
  const canExchange = humanTurn && game.phase === "exchange";
  const availableCards = canPlay ? legalCards(game, humanPlayerId) : [];
  const pairSuits = marriages(game.hands[humanPlayerId]);
  const roundOver = game.phase === "roundEnd" || game.phase === "gameOver";
  const roundInProgress =
    currentGame === "pan"
      ? panInProgress
      : currentGame === "makao"
        ? makaoInProgress || makaoMode !== null
        : gameStarted && !roundOver;
  const trickWinnerLabel =
    game.trickWinner === humanPlayerId
      ? "Bierzesz lewę"
      : game.trickWinner !== null
        ? `${game.playerNames[game.trickWinner]} bierze lewę`
        : "";

  useEffect(() => {
    // Skip save if we were a multiplayer client transitioning out of multiplayer.
    // Guard: wasMpClientRef stays true until newGame resets it; prevents save overwrite
    // after disconnect when loopback AI runs on stale MP state.
    if (wasMpClientRef.current && !isMultiplayer) {
      return;
    }
    if (!isMultiplayer || isHost) {
      setSaved(saveGame(game));
    }
  }, [game, isMultiplayer, isHost]);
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
    if (!roundOver || currentGame !== "tysiac") return;
    setDialog("round");
    const roundKey = `${game.gameId}:${game.round}`;
    setStats((previous) => {
      if (previous.lastRound === roundKey) return previous;
      const finished =
        game.phase === "gameOver" && previous.lastGame !== game.gameId;
      return {
        ...previous,
        rounds: previous.rounds + 1,
        best: Math.max(previous.best, game.scores[humanPlayerId]),
        games: previous.games + (finished ? 1 : 0),
        wins: previous.wins + (finished && game.winner === humanPlayerId ? 1 : 0),
        lastRound: roundKey,
        lastGame: finished ? game.gameId : previous.lastGame,
      };
    });
  }, [
    roundOver,
    currentGame,
    game.gameId,
    game.round,
    game.phase,
    game.scores,
    game.winner,
    humanPlayerId,
  ]);

  useEffect(() => {
    if (dialog || roundOver) return;
    if (game.phase === "trickEnd") {
      const timer = window.setTimeout(
        () => transportRef.current?.send({ type: "COLLECT" }),
        Math.max(950, speedDelay[settings.speed]),
      );
      return () => clearTimeout(timer);
    }
    // AI turns are now handled by the transport layer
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
    transportRef.current?.send(action);
  }
  function newGame(nextPlayerName?: string) {
    const name = (nextPlayerName ?? playerName).trim().slice(0, 24);
    if (!name) return;
    // Reset MP state so WebRTC transport is cleaned up (new game = offline)
    setIsMultiplayer(false);
    setIsHost(false);
    setMpPlayerId(0);
    setMpPlayerNames([]);
    setMpConnected(false);
    setMpError("");
    setMpPendingSignal(null);
    // Nowa gra = offline: zamykamy sesję Pana/Makao przez Wi-Fi, jeśli trwała.
    if (panLinkRef.current) resetPanLink();
    if (makaoLinkRef.current) resetMakaoLink();
    // Reset MP client flag – no save on new game
    wasMpClientRef.current = false;
    // Save player name but do NOT persist game state
    setPlayerName(name);
    setGameStarted(true);
    setStartPageOpen(false);
    setStartNotice("");
    // Drop any saved game so history is clean for next session
    clearSavedPanGame();
    clearSavedMakaoGame();
    if (currentGame === "makao") {
      if (makaoRemoteSeat() !== null) {
        startMakaoHost(name, "peer");
        return;
      }
      startMakaoLocal(name);
      return;
    }
    if (currentGame === "pan") {
      setPanKey((key) => key + 1);
      setDialog(null);
      return;
    }
    dispatch({
      type: "RESET",
      playerName: name,
      difficulty: settings.difficulty,
    });
    setBidValue(110);
    setSelectedCards([]);
    setDialog(null);
  }
  /** „Nowa gra": strona startowa (w trakcie partii najpierw potwierdzenie). */
  function openStartPage() {
    setStartNotice("");
    setStartPageOpen(true);
    setDialog(null);
  }
  /** Potwierdzenie opuszczenia gry przed jej zakończeniem. */
  function openExitConfirm() {
    if (!roundInProgress) {
      openStartPage();
      return;
    }
    setDialog("exitConfirm");
  }
  /** Potwierdzone „Wyjdź": kończy partię i wraca na stronę startową. */
  function exitToLobby() {
    if (makaoLinkRef.current) resetMakaoLink();
    setGameStarted(false);
    setStartNotice("");
    setStartPageOpen(true);
    setDialog(null);
  }
  /** „Kontynuuj": zawsze pokazuje wybór trybu nowej gry (nie wczytuje zapisu). */
  function continueSavedGame() {
    // Always show new game modes – don't auto-load saved game.
    setStartNotice("");
    setStartPageOpen(false);
    setDialog("newGame");
  }
  /** Kafelek gry ze strony startowej: wybór gry, potem poziom AI w dialogu nowej gry. */
  function pickGameForNewGame(id: GameId) {
    if (isMultiplayer) return;
    if (getGame(id).status !== "gotowa") return;
    // `lastGame` ustawia dopiero start partii — zamknięcie dialogu nie zmienia
    // gry, do której wraca „Kontynuuj".
    setCurrentGame(id);
    setSelectedCards([]);
    setStartNotice("");
    setDialog("newGame");
  }
  /**
   * Wybór gry z menu (także kafelek „Gry” w sidebarze): zawsze nowa partia.
   * Zapis gry przywraca wyłącznie przycisk „Kontynuuj”.
   */
  function chooseGame(id: GameId) {
    pickGameForNewGame(id);
  }
  function nextRound() {
    act({ type: "NEXT_ROUND" });
    setDialog(null);
  }
  function bomb() {
    act({ type: "BOMB", player: 0 });
    setDialog(null);
  }

  // ── Pan „Przez Wi-Fi” (codeshare: kod stołu + kod odpowiedzi) ──────────
  function panAiLevels() {
    const level = settings.difficulty === "random" ? "hard" : settings.difficulty;
    return [level, level] as ("easy" | "medium" | "hard" | "master")[];
  }

  /** Sprzątanie sesji Pana: link, stan i dialog. */
  function resetPanLink() {
    panLeavingRef.current = true;
    panLinkRef.current?.destroy();
    panLinkRef.current = null;
    panStateRef.current = null;
    setPanState(null);
    setPanMode(null);
    setPanHostCode("");
    setPanGuestAnswer("");
    setPanError("");
    panClientNameRef.current = "";
    window.setTimeout(() => {
      panLeavingRef.current = false;
    }, 0);
  }

  /** Rozłączenie w trakcie partii: powrót na stronę startową (jak w Tysiącu). */
  function handlePanDisconnect() {
    if (panLeavingRef.current) return;
    resetPanLink();
    setGameStarted(false);
    setPanInProgress(false);
    openStartPage();
    // Komunikat na stronie startowej (toast żyje w widoku stołu).
    setStartNotice("Połączenie utracone — wracasz do menu.");
  }

  function panSendAction(action: PanAction) {
    panLinkRef.current?.send(action);
  }

  function panHostCreate(name: string) {
    const hostName = name.trim().slice(0, 24) || "Gospodarz";
    resetPanLink();
    savePlayerName(hostName);
    setPlayerName(hostName);
    setCurrentGame("pan");
    setSettings((previous) => ({ ...previous, lastGame: "pan" }));
    setGameStarted(true);
    setStartPageOpen(false);
    const initial = createPanGame(Math.random, hostName, settings.difficulty);
    initial.playerNames = [hostName, "Gość", "AI"];
    panStateRef.current = initial;
    setPanState(initial);
    setPanMode({ role: "host", localSeat: 0, connected: false, kind: "peer" });
    setDialog("panWifi");
    const link = createPanPeerLink({
      isHost: true,
      roomCode: "",
      playerName: hostName,
      localSeat: 0,
      aiSeats: [2],
      aiLevels: panAiLevels(),
      speed: settings.speed,
      getState: () => panStateRef.current,
      applyAction: (action) => {
        const current = panStateRef.current;
        if (!current) return null;
        const next = panReducer(current, action);
        panStateRef.current = next;
        setPanState(next);
        return next;
      },
      onRemoteState: () => {},
      onConnected: (connected) => {
        setPanMode((mode) => (mode ? { ...mode, connected } : mode));
        if (!connected) handlePanDisconnect();
      },
      getClientName: () => panClientNameRef.current,
      onClientName: (name) => {
        const clientName = sanitizeName(name, "Gość");
        panClientNameRef.current = clientName;
        const current = panStateRef.current;
        if (!current) return;
        const renamed: PanGameState = {
          ...current,
          playerNames: [current.playerNames[0], clientName, current.playerNames[2]],
        };
        panStateRef.current = renamed;
        setPanState(renamed);
      },
      onRoomReady: (code) => setPanHostCode(code),
      onError: (message) => setPanError(message),
    });
    panLinkRef.current = link;
  }

  function panHostCreateManual(name: string) {
    const hostName = name.trim().slice(0, 24) || "Gospodarz";
    resetPanLink();
    savePlayerName(hostName);
    setPlayerName(hostName);
    setCurrentGame("pan");
    setSettings((previous) => ({ ...previous, lastGame: "pan" }));
    setGameStarted(true);
    setStartPageOpen(false);
    const initial = createPanGame(Math.random, hostName, settings.difficulty);
    initial.playerNames = [hostName, "Gość", "AI"];
    panStateRef.current = initial;
    setPanState(initial);
    setPanMode({ role: "host", localSeat: 0, connected: false, kind: "manual" });
    setDialog("panWifi");
    const link = createPanLink({
      isHost: true,
      localSeat: 0,
      playerName: hostName,
      aiSeats: [2],
      aiLevels: panAiLevels(),
      speed: settings.speed,
      getState: () => panStateRef.current,
      applyAction: (action) => {
        const current = panStateRef.current;
        if (!current) return null;
        const next = panReducer(current, action);
        panStateRef.current = next;
        setPanState(next);
        return next;
      },
      onSignal: (message) => {
        if (message.type === "offer") {
          setPanHostCode(compressPanSignal(message));
          return;
        }
        // Kod odpowiedzi gościa: znamy jego imię przed player-assign.
        const clientName = sanitizeName(message.playerName, "Gość");
        if (message.playerName) panClientNameRef.current = clientName;
        const current = panStateRef.current;
        if (current && message.playerName) {
          const renamed: PanGameState = {
            ...current,
            playerNames: [current.playerNames[0], clientName, current.playerNames[2]],
          };
          panStateRef.current = renamed;
          setPanState(renamed);
        }
      },
      onRemoteState: () => {},
      onConnected: (connected) => {
        setPanMode((mode) => (mode ? { ...mode, connected } : mode));
        if (!connected) handlePanDisconnect();
      },
      getClientName: () => panClientNameRef.current,
    });
    panLinkRef.current = link;
    const pendingOffer = link.createOffer?.();
    pendingOffer?.catch((error: unknown) => {
      setPanError(
        "Nie udało się utworzyć kodu: " +
          (error instanceof Error ? error.message : "błąd połączenia"),
      );
    });
  }

  function panJoin(rawName: string, rawCode: string) {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      setPanError("Kod pokoju ma 6 znaków (bez 0/O i 1/I).");
      return;
    }
    const guestName = sanitizeName(rawName, "Gość");
    resetPanLink();
    savePlayerName(guestName);
    setPlayerName(guestName);
    setCurrentGame("pan");
    setSettings((previous) => ({ ...previous, lastGame: "pan" }));
    setStartPageOpen(false);
    setPanMode({ role: "guest", localSeat: 1, connected: false, kind: "peer" });
    setPanHostCode(code);
    setDialog("panWifi");
    const link = createPanPeerLink({
      isHost: false,
      roomCode: code,
      playerName: guestName,
      localSeat: 1,
      aiSeats: [2],
      aiLevels: panAiLevels(),
      speed: settings.speed,
      getState: () => panStateRef.current,
      applyAction: () => null,
      onRemoteState: (state) => {
        panStateRef.current = state;
        setPanState(state);
      },
      onConnected: (connected) => {
        setPanMode((mode) => (mode ? { ...mode, connected } : mode));
        if (!connected) handlePanDisconnect();
      },
      onGameStart: (state) => {
        panStateRef.current = state;
        setPanState(state);
        setGameStarted(true);
        setStartPageOpen(false);
      },
      onError: (message) => setPanError(message),
    });
    panLinkRef.current = link;
  }

  function panJoinManual(name: string, code: string) {
    const guestName = sanitizeName(name, "Gość");
    const signal = decompressPanSignal(code);
    if (!signal || signal.type !== "offer") {
      setPanError("To nie jest kod pokoju — wklej kod od gospodarza.");
      return;
    }
    resetPanLink();
    savePlayerName(guestName);
    setPlayerName(guestName);
    setCurrentGame("pan");
    setSettings((previous) => ({ ...previous, lastGame: "pan" }));
    setStartPageOpen(false);
    setPanMode({ role: "guest", localSeat: 1, connected: false, kind: "manual" });
    setDialog("panWifi");
    const link = createPanLink({
      isHost: false,
      localSeat: 1,
      playerName: guestName,
      aiSeats: [2],
      aiLevels: panAiLevels(),
      speed: settings.speed,
      getState: () => panStateRef.current,
      applyAction: () => null,
      onSignal: (message) => setPanGuestAnswer(compressPanSignal(message)),
      onRemoteState: (state) => {
        panStateRef.current = state;
        setPanState(state);
      },
      onConnected: (connected) => {
        setPanMode((mode) => (mode ? { ...mode, connected } : mode));
        if (!connected) handlePanDisconnect();
      },
      onGameStart: (state) => {
        panStateRef.current = state;
        setPanState(state);
        setGameStarted(true);
        setStartPageOpen(false);
      },
    });
    panLinkRef.current = link;
    const pending = link.handleOffer?.(signal.sdp);
    pending?.catch((error: unknown) => {
      setPanError(
        "Nie udało się połączyć: " +
          (error instanceof Error ? error.message : "nieprawidłowy kod"),
      );
    });
  }

  function panSignalResponse(answerCode: string) {
    const signal = decompressPanSignal(answerCode);
    if (!signal || signal.type !== "answer") {
      setPanError("To nie jest kod odpowiedzi od gracza.");
      return;
    }
    setPanError("");
    if (signal.playerName) {
      const clientName = sanitizeName(signal.playerName, "Gość");
      panClientNameRef.current = clientName;
      const current = panStateRef.current;
      if (current) {
        const renamed: PanGameState = {
          ...current,
          playerNames: [
            current.playerNames[0],
            clientName,
            current.playerNames[2],
          ],
        };
        panStateRef.current = renamed;
        setPanState(renamed);
      }
    }
    const pending = panLinkRef.current?.handleAnswer?.(signal.sdp);
    pending?.catch((error: unknown) => {
      setPanError(
        "Nie udało się połączyć: " +
          (error instanceof Error ? error.message : "nieprawidłowy kod"),
      );
    });
  }

  function panLeave() {
    resetPanLink();
    setDialog(null);
    setGameStarted(false);
    openStartPage();
  }

  function panCopy(text: string) {
    if (!text) return;
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  }

  // ── Makao: stół lokalny i „Przez Wi-Fi” (host + gość + AI) ────────────
  /** Miejsce gościa Wi-Fi w konfiguracji z dialogu nowej gry. */
  function makaoRemoteSeat(): number | null {
    const index = makaoSetup.seats.findIndex((type) => type === "remote");
    return index < 0 ? null : index + 1;
  }

  function makaoAiSeats(remoteSeat: number): number[] {
    return Array.from(
      { length: makaoSetup.playerCount },
      (_, seat) => seat,
    ).filter((seat) => seat !== 0 && seat !== remoteSeat);
  }

  function makaoAiLevels() {
    const global =
      settings.difficulty === "random" ? "hard" : settings.difficulty;
    return Array.from(
      { length: Math.max(1, makaoSetup.playerCount - 1) },
      (_, index) => makaoSetup.levels[index] ?? global,
    ) as ("easy" | "medium" | "hard" | "master")[];
  }

  function resetMakaoLink() {
    makaoLeavingRef.current = true;
    makaoLinkRef.current?.destroy();
    makaoLinkRef.current = null;
    makaoStateRef.current = null;
    setMakaoState(null);
    setMakaoMode(null);
    setMakaoHostCode("");
    setMakaoGuestAnswer("");
    setMakaoError("");
    setMakaoDisconnect(null);
    makaoClientNameRef.current = "";
    window.setTimeout(() => {
      makaoLeavingRef.current = false;
    }, 0);
  }

  /** Gość stracił połączenie: wraca na stronę startową (jak w Panie). */
  function handleMakaoGuestDisconnect() {
    if (makaoLeavingRef.current) return;
    resetMakaoLink();
    setGameStarted(false);
    setMakaoInProgress(false);
    openStartPage();
    setStartNotice("Połączenie utracone — wracasz do menu.");
  }

  function makaoSendAction(action: MakaoAction) {
    makaoLinkRef.current?.send(action);
  }

  function startMakaoLocal(name: string) {
    resetMakaoLink();
    const localName = name.trim().slice(0, 24) || "Gracz";
    savePlayerName(localName);
    setPlayerName(localName);
    setCurrentGame("makao");
    setSettings((previous) => ({ ...previous, lastGame: "makao" }));
    setGameStarted(true);
    setStartPageOpen(false);
    clearSavedMakaoGame();
    setMakaoKey((key) => key + 1);
    setDialog(null);
  }

  /** Host Makao: tworzy stół i link (kod pokoju albo ręczne SDP). */
  function startMakaoHost(name: string, kind: "peer" | "manual") {
    const remoteSeat = makaoRemoteSeat();
    if (remoteSeat === null) {
      startMakaoLocal(name);
      return;
    }
    resetMakaoLink();
    const hostName = name.trim().slice(0, 24) || "Gospodarz";
    savePlayerName(hostName);
    setPlayerName(hostName);
    setCurrentGame("makao");
    setSettings((previous) => ({ ...previous, lastGame: "makao" }));
    setGameStarted(true);
    setStartPageOpen(false);
    const initial = createMakaoGame(
      Math.random,
      hostName,
      settings.difficulty,
      makaoSetup.playerCount,
      makaoSetup.seats,
      makaoAiLevels(),
    );
    initial.playerNames[remoteSeat] = "Gość";
    makaoStateRef.current = initial;
    setMakaoState(initial);
    setMakaoHostCode("");
    setMakaoGuestAnswer("");
    setMakaoError("");
    setMakaoDisconnect(null);
    setMakaoMode({
      role: "host",
      localSeat: 0,
      remoteSeat,
      connected: false,
      kind,
    });
    setDialog("panWifi");

    const config = {
      isHost: true,
      roomCode: "",
      playerName: hostName,
      localSeat: 0,
      remoteSeat,
      aiSeats: makaoAiSeats(remoteSeat),
      aiLevels: makaoAiLevels(),
      speed: settings.speed,
      getState: () => makaoStateRef.current,
      applyAction: (action: MakaoAction) => {
        const current = makaoStateRef.current;
        if (!current) return null;
        const next = makaoReducer(current, action);
        // Nielegalny ruch nie może wstrzymać kolejki AI — ignorujemy go.
        if (next === current) return null;
        makaoStateRef.current = next;
        setMakaoState(next);
        return next;
      },
      takeoverRemote: (seat: number) => {
        const current = makaoStateRef.current;
        if (!current) return null;
        const next: MakaoGameState = structuredClone(current);
        next.playerTypes[seat] = "ai";
        makaoStateRef.current = next;
        setMakaoState(next);
        return next;
      },
      onRemoteState: () => {},
      onConnected: (connected: boolean) => {
        setMakaoMode((mode) => (mode ? { ...mode, connected } : mode));
        if (connected) setMakaoDisconnect(null);
      },
      onPeerLost: () => setMakaoDisconnect(10),
      getClientName: () => makaoClientNameRef.current,
      onClientName: (clientName: string) => {
        const safeName = sanitizeName(clientName, "Gość");
        makaoClientNameRef.current = safeName;
        const current = makaoStateRef.current;
        if (!current) return;
        const next: MakaoGameState = structuredClone(current);
        next.playerNames[remoteSeat] = safeName;
        makaoStateRef.current = next;
        setMakaoState(next);
      },
    };

    if (kind === "peer") {
      makaoLinkRef.current = createMakaoPeerLink({
        ...config,
        onRoomReady: (code) => setMakaoHostCode(code),
        onError: (message) => setMakaoError(message),
      });
      return;
    }
    const link = createMakaoLink({
      ...config,
      onSignal: (message) => {
        if (message.type === "offer") {
          setMakaoHostCode(compressMakaoSignal(message));
          return;
        }
        if (message.playerName) {
          const clientName = sanitizeName(message.playerName, "Gość");
          makaoClientNameRef.current = clientName;
          const current = makaoStateRef.current;
          if (current) {
            const next: MakaoGameState = structuredClone(current);
            next.playerNames[remoteSeat] = clientName;
            makaoStateRef.current = next;
            setMakaoState(next);
          }
        }
      },
    });
    makaoLinkRef.current = link;
    const pendingOffer = link.createOffer?.();
    pendingOffer?.catch((error: unknown) => {
      setMakaoError(
        "Nie udało się utworzyć kodu: " +
          (error instanceof Error ? error.message : "błąd połączenia"),
      );
    });
  }

  function makaoHostCreate(rawName: string) {
    startMakaoHost(rawName, "peer");
  }

  function makaoHostCreateManual(rawName: string) {
    startMakaoHost(rawName, "manual");
  }

  function makaoJoin(rawName: string, rawCode: string) {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      setMakaoError("Kod pokoju ma 6 znaków (bez 0/O i 1/I).");
      return;
    }
    const guestName = sanitizeName(rawName, "Gość");
    resetMakaoLink();
    savePlayerName(guestName);
    setPlayerName(guestName);
    setCurrentGame("makao");
    setSettings((previous) => ({ ...previous, lastGame: "makao" }));
    setStartPageOpen(false);
    setMakaoMode({
      role: "guest",
      localSeat: 1,
      remoteSeat: 1,
      connected: false,
      kind: "peer",
    });
    setMakaoHostCode(code);
    setMakaoError("");
    setDialog("panWifi");
    makaoLinkRef.current = createMakaoPeerLink({
      isHost: false,
      roomCode: code,
      playerName: guestName,
      localSeat: 1,
      remoteSeat: 1,
      aiSeats: [],
      aiLevels: makaoAiLevels(),
      speed: settings.speed,
      getState: () => makaoStateRef.current,
      applyAction: () => null,
      onRemoteState: (state) => {
        makaoStateRef.current = state;
        setMakaoState(state);
      },
      onConnected: (connected) => {
        setMakaoMode((mode) => (mode ? { ...mode, connected } : mode));
        if (!connected) handleMakaoGuestDisconnect();
      },
      onPlayerAssigned: (seat) => {
        setMakaoMode((mode) =>
          mode ? { ...mode, localSeat: seat, remoteSeat: seat } : mode,
        );
      },
      onGameStart: (state) => {
        makaoStateRef.current = state;
        setMakaoState(state);
        setGameStarted(true);
        setStartPageOpen(false);
      },
      onError: (message) => setMakaoError(message),
    });
  }

  function makaoJoinManual(rawName: string, code: string) {
    const signal = decompressMakaoSignal(code);
    if (!signal || signal.type !== "offer") {
      setMakaoError("To nie jest kod pokoju — wklej kod od gospodarza.");
      return;
    }
    const guestName = sanitizeName(rawName, "Gość");
    resetMakaoLink();
    savePlayerName(guestName);
    setPlayerName(guestName);
    setCurrentGame("makao");
    setSettings((previous) => ({ ...previous, lastGame: "makao" }));
    setStartPageOpen(false);
    setMakaoMode({
      role: "guest",
      localSeat: 1,
      remoteSeat: 1,
      connected: false,
      kind: "manual",
    });
    setMakaoError("");
    setDialog("panWifi");
    const link = createMakaoLink({
      isHost: false,
      playerName: guestName,
      localSeat: 1,
      remoteSeat: 1,
      aiSeats: [],
      aiLevels: makaoAiLevels(),
      speed: settings.speed,
      getState: () => makaoStateRef.current,
      applyAction: () => null,
      onSignal: (message) => setMakaoGuestAnswer(compressMakaoSignal(message)),
      onRemoteState: (state) => {
        makaoStateRef.current = state;
        setMakaoState(state);
      },
      onConnected: (connected) => {
        setMakaoMode((mode) => (mode ? { ...mode, connected } : mode));
        if (!connected) handleMakaoGuestDisconnect();
      },
      onPlayerAssigned: (seat) => {
        setMakaoMode((mode) =>
          mode ? { ...mode, localSeat: seat, remoteSeat: seat } : mode,
        );
      },
      onGameStart: (state) => {
        makaoStateRef.current = state;
        setMakaoState(state);
        setGameStarted(true);
        setStartPageOpen(false);
      },
    });
    makaoLinkRef.current = link;
    const pending = link.handleOffer?.(signal.sdp);
    pending?.catch((error: unknown) => {
      setMakaoError(
        "Nie udało się połączyć: " +
          (error instanceof Error ? error.message : "nieprawidłowy kod"),
      );
    });
  }

  function makaoSignalResponse(answerCode: string) {
    const signal = decompressMakaoSignal(answerCode);
    if (!signal || signal.type !== "answer") {
      setMakaoError("To nie jest kod odpowiedzi od gracza.");
      return;
    }
    setMakaoError("");
    if (signal.playerName) {
      const clientName = sanitizeName(signal.playerName, "Gość");
      makaoClientNameRef.current = clientName;
      const current = makaoStateRef.current;
      if (current) {
        const next: MakaoGameState = structuredClone(current);
        const remoteSeat = makaoMode?.remoteSeat ?? 1;
        next.playerNames[remoteSeat] = clientName;
        makaoStateRef.current = next;
        setMakaoState(next);
      }
    }
    const pending = makaoLinkRef.current?.handleAnswer?.(signal.sdp);
    pending?.catch((error: unknown) => {
      setMakaoError(
        "Nie udało się połączyć: " +
          (error instanceof Error ? error.message : "nieprawidłowy kod"),
      );
    });
  }

  function makaoLeave() {
    resetMakaoLink();
    setDialog(null);
    setGameStarted(false);
    openStartPage();
  }

  function makaoCopy(text: string) {
    if (!text) return;
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  }

  // Rozłączenie gościa: 10 s widocznego odliczania, potem AI przejmuje miejsce.
  useEffect(() => {
    if (makaoDisconnect === null) return;
    if (makaoDisconnect <= 0) {
      makaoLinkRef.current?.takeover?.();
      setMakaoMode((mode) => (mode ? { ...mode, connected: false } : mode));
      setMakaoDisconnect(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setMakaoDisconnect((seconds) =>
        seconds === null ? null : seconds - 1,
      );
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [makaoDisconnect]);

  /** Tysiąc przez kod pokoju (PeerJS): host tworzy stół pod kodem. */
  function handleHostCreatePeer(rawName: string) {
    const name = rawName.trim().slice(0, 24) || "Gospodarz";
    setCurrentGame("tysiac");
    setSettings((previous) => ({ ...previous, lastGame: "tysiac" }));
    savePlayerName(name);
    setPlayerName(name);
    clearSavedGame();
    setGameStarted(true);
    setStartPageOpen(false);
    setIsMultiplayer(true);
    setIsHost(true);
    setMpPlayerId(0);
    const humanCount = mpHumanCount === 0 ? 2 : mpHumanCount;
    setMpPlayerNames(
      Array.from({ length: 3 }, (_, i) =>
        i === 0 ? name : i < humanCount ? `Gracz ${i}` : `AI ${i - 1}`,
      ),
    );
    setMpError("");
    setMpPendingSignal(null);
    setMpPeerError("");
    setMpRoomCode("");
    mpRoomRef.current = "";
    setMpLinkMode("peer");
    dispatch({ type: "RESET", playerName: name, difficulty: settings.difficulty });
    setBidValue(110);
    setSelectedCards([]);
    setDialog("multiplayer");
  }

  /** Tysiąc przez kod pokoju: gość wpisuje 6 znaków i łączy się sam. */
  function handleJoinPeer(rawName: string, rawCode: string) {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      setMpPeerError("Kod pokoju ma 6 znaków (bez 0/O i 1/I).");
      return;
    }
    const name = sanitizeName(rawName, "Gość");
    setCurrentGame("tysiac");
    setSettings((previous) => ({ ...previous, lastGame: "tysiac" }));
    savePlayerName(name);
    setPlayerName(name);
    clearSavedGame();
    setGameStarted(true);
    setStartPageOpen(false);
    setIsMultiplayer(true);
    setIsHost(false);
    setMpError("");
    setMpPendingSignal(null);
    setMpPeerError("");
    setMpRoomCode(code);
    mpRoomRef.current = code;
    setMpLinkMode("peer");
    setDialog("multiplayer");
  }

  // Multiplayer handlers
  function handleHostCreate(playerName: string) {
    const name = sanitizeName(playerName, "Gospodarz");
    setMpLinkMode("manual");
    setMpRoomCode("");
    // Multiplayer v1 obsługuje wyłącznie Tysiąca.
    setCurrentGame("tysiac");
    setSettings((previous) => ({ ...previous, lastGame: "tysiac" }));
    savePlayerName(name);
    setPlayerName(name);
    clearSavedGame();
    setGameStarted(true);
    setStartPageOpen(false);
    setIsMultiplayer(true);
    setIsHost(true);
    setMpPlayerId(0);
    // Set human count: host + (mpHumanCount-1) humans among remaining players
    const humanCount = mpHumanCount === 0 ? 2 : mpHumanCount; // default 2 if somehow 0
    setMpPlayerNames(Array.from({ length: 3 }, (_, i) =>
      i === 0 ? name : (i < humanCount ? "Gracz " + i : "AI " + (i - 1))
    ));
    setMpError("");
    setMpPendingSignal(null);

    // Create new game with this player as host
    dispatch({
      type: "RESET",
      playerName: name,
      difficulty: settings.difficulty,
    });
    setBidValue(110);
    setSelectedCards([]);
    setDialog("multiplayer"); // Keep dialog open to show connection code
  }

  function handleJoin(playerName: string, offerCode: string) {
    // Najpierw walidacja kodu — błędny kod nie może przestawić gry w tryb Wi-Fi.
    let offer: { sdp: string; playerName: string };
    try {
      const offerData: unknown = JSON.parse(offerCode);
      const parsed = offerData as {
        type?: unknown;
        sdp?: unknown;
        playerName?: unknown;
      };
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        parsed.type !== "offer" ||
        !isSdpPayload(parsed.sdp)
      ) {
        setMpError("Nieprawidłowy kod salonika");
        return;
      }
      offer = {
        sdp: parsed.sdp,
        playerName: sanitizeName(parsed.playerName, "Gospodarz"),
      };
    } catch {
      setMpError("Nieprawidłowy kod salonika");
      return;
    }

    const name = sanitizeName(playerName, "Gość");
    setMpLinkMode("manual");
    setMpRoomCode("");
    // Multiplayer v1 obsługuje wyłącznie Tysiąca.
    setCurrentGame("tysiac");
    setSettings((previous) => ({ ...previous, lastGame: "tysiac" }));
    savePlayerName(name);
    setPlayerName(name);
    // Multiplayer state comes from the host; drop any stale local table save.
    clearSavedGame();
    setGameStarted(true);
    setStartPageOpen(false);
    setIsMultiplayer(true);
    setIsHost(false);
    setMpError("");
    // The actual connection will be established via the transport's signaling handler.
    setMpPendingSignal({ type: "offer", sdp: offer.sdp, playerName: offer.playerName });

    // Start a new game - client will receive state from host
    dispatch({
      type: "RESET",
      playerName: name,
      difficulty: settings.difficulty,
    });
    // Player names are set by the host via signaling; use defaults here,
    // the transport will update them when the game starts.
    setMpPlayerNames(["Gospodarz", "Gość", "AI"]);
    setBidValue(110);
    setSelectedCards([]);
    setDialog("multiplayer"); // Keep dialog open to show connection status
  }

  function handleCopyOffer() {
    if (mpPendingSignal) {
      navigator.clipboard.writeText(JSON.stringify(mpPendingSignal));
    }
  }

  function handleCopyAnswer() {
    if (mpPendingSignal?.type === "answer") {
      navigator.clipboard.writeText(JSON.stringify(mpPendingSignal));
    }
  }

  function handleSignalResponse(answerCode: string) {
    try {
      const answerData: unknown = JSON.parse(answerCode);
      const parsed = answerData as {
        type?: unknown;
        sdp?: unknown;
        playerName?: unknown;
      };
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        parsed.type !== "answer" ||
        !isSdpPayload(parsed.sdp)
      ) {
        setMpError("Nieprawidłowy kod odpowiedzi");
        return;
      }
      const transport = transportRef.current as any;
      if (transport._signaling?.handleAnswer) {
        const clientName =
          typeof parsed.playerName === "string" && parsed.playerName
            ? sanitizeName(parsed.playerName, "Gość")
            : "";
        // Pass playerName from answer so host can use it in player-assign
        const pending = transport._signaling.handleAnswer(parsed.sdp, clientName);
        pending?.catch((error: unknown) => {
          setMpError(
            "Błąd połączenia: " +
              (error instanceof Error ? error.message : "nieprawidłowy kod"),
          );
        });
        // Update game state's playerNames so game-start/state-update have correct name
        if (clientName) {
          gameRef.current.playerNames[1] = clientName;
        }
      }
    } catch {
      setMpError("Nieprawidłowy kod odpowiedzi");
    }
  }

  function leaveMultiplayer() {
    setIsMultiplayer(false);
    setIsHost(false);
    setMpPlayerId(0);
    setMpPlayerNames([]);
    setMpConnected(false);
    setMpError("");
    setMpPeerError("");
    setMpPendingSignal(null);
    setMpRoomCode("");
    mpRoomRef.current = "";
    setDialog(null);
    // Revert to offline mode - will reinitialize transport on next game
  }

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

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
    } else if (canPlay) {
      if (selectedCardId === cardId) {
        // Confirm playing the selected card
        act({ type: "PLAY", player: humanPlayerId, cardId });
        setSelectedCardId(null);
      } else if (!selectedCardId) {
        // Select the card first
        setSelectedCardId(cardId);
      } else {
        // Replace selection
        setSelectedCardId(cardId);
      }
    }
  }

  // Opponent player IDs for UI (the two players who are not the human)
  const opponentIds = [0, 1, 2].filter((id) => id !== humanPlayerId);

  let actionTitle = "Licytacja";
  let actionDescription =
    game.phase === "bidding" &&
    humanTurn &&
    game.bid + 10 > maxBid(game.hands[humanPlayerId])
      ? `Twoje karty pozwalają licytować do ${maxBid(game.hands[humanPlayerId])} pkt. Wybierz pas.`
      : "Ile punktów zdobędziesz w tym rozdaniu?";
  if (!humanTurn && !roundOver) {
    actionTitle =
      game.phase === "trickEnd"
        ? trickWinnerLabel
        : `${game.playerNames[game.turn]} ${game.phase === "playing" ? "wybiera kartę" : game.phase === "exchange" ? "przekazuje karty" : "myśli"}…`;
    actionDescription =
      game.phase === "bidding"
        ? `Aktualna stawka: ${game.bid} punktów. ${game.passed[humanPlayerId] ? "Czekasz na wynik licytacji." : "Za chwilę Twoja kolej."}`
        : game.phase === "talon"
          ? "Karty z musika są widoczne dla wszystkich."
          : "Rozsiądź się wygodnie. Dobry ruch wymaga chwili.";
  } else if (game.phase === "talon") {
    actionTitle = "Musik jest Twój";
    actionDescription =
      "Zabierz trzy karty. Potem podzielisz się z przeciwnikami.";
  } else if (game.phase === "exchange") {
    actionTitle = "Dwie karty dla towarzystwa";
    actionDescription = `Wybierz po jednej karcie dla ${game.playerNames[opponentIds[0]]} i ${game.playerNames[opponentIds[1]]}.`;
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
        ? `${game.winner === humanPlayerId ? "Wygrywasz" : `${game.playerNames[game.winner!]} wygrywa`}. Może mały rewanż?`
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
    game.bidder === humanPlayerId &&
    ["talon", "exchange", "contract"].includes(game.phase);
  const continueAvailable = startPageOpen
    ? hasSavedGame(settings.lastGame)
    : false;

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
        {startPageOpen ? (
          <StartPage
            playerName={playerName}
            lastGameId={settings.lastGame}
            canContinue={continueAvailable}
            notice={startNotice}
            roundInProgress={roundInProgress}
            switchBlocked={
              isMultiplayer || panMode !== null || makaoMode !== null
            }
            onContinue={continueSavedGame}
            onPickGame={pickGameForNewGame}
            onStay={() => setStartPageOpen(false)}
          />
        ) : (
        <>
        <aside className="sidebar">
          <button
            className="brand"
            aria-label={`${activeGame.name}, Twój stolik`}
            onClick={closeDialog}
          >
            <span className="brand-emblem">
              <span />
              <span />
              <span />
              <span />
            </span>
            <span>
              {activeGame.name.toLocaleLowerCase("pl")}
              <span className="brand-period">.</span>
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
            {currentGame === "tysiac" && (
              <>
            <button
              className="nav-item"
              onClick={() => setDialog("stats")}
              title="Statystyki"
            >
              <ChartNoAxesColumnIncreasing size={19} strokeWidth={1.7} />
              <span>Statystyki</span>
            </button>
            <button
              className="nav-item local-status"
              onClick={() => setDialog("difficulty")}
              title={`Gra z komputerem — poziom ${AI_DIFFICULTY_LABELS[settings.difficulty]}`}
              aria-label={`Gra z komputerem, poziom ${AI_DIFFICULTY_LABELS[settings.difficulty]}. Zmień poziom`}
            >
              <span className="local-ai" aria-hidden="true">
                <Bot size={19} strokeWidth={1.7} />
                <span className="difficulty-stars">
                  {aiDifficultyStars(settings.difficulty)}
                </span>
              </span>
              <span>Gra z komputerem</span>
            </button>
            <button
              className={`nav-item ${isMultiplayer ? "mp-active" : ""}`}
              onClick={() => setDialog("multiplayer")}
              title={isMultiplayer ? (mpConnected ? "Połączono — gra przez WiFi" : "Łączenie...") : "Gra przez WiFi"}
            >
              {isMultiplayer ? (
                mpConnected ? (
                  <Wifi size={19} strokeWidth={1.7} />
                ) : (
                  <Loader2 size={19} strokeWidth={1.7} className="spin" />
                )
              ) : (
                <UsersRound size={19} strokeWidth={1.7} />
              )}
              <span>Gra przez WiFi</span>
              {isMultiplayer && <span className="nav-active-dot" />}
            </button>
            <button
              className="nav-item"
              onClick={() => setDialog("rules")}
              title="Zasady gry"
            >
              <BookOpen size={19} strokeWidth={1.7} />
              <span>Zasady gry</span>
            </button>
              </>
            )}
            <button
              className="nav-item"
              onClick={() => setDialog("gameSelect")}
              title="Wybierz grę"
            >
              <Layers size={19} strokeWidth={1.7} />
              <span>Gry</span>
            </button>
            <div className="nav-divider" />
            <button
              className="nav-item new-game-nav"
              onClick={roundInProgress ? openExitConfirm : openStartPage}
              title="Wyjdź z gry"
              aria-label="Wyjdź z gry"
            >
              X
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
              <div className="eyebrow">{activeGame.eyebrow}</div>
              <h1>{activeGame.headline}</h1>
            </div>
            {currentGame === "tysiac" && roundOver && desktopLayout && (
              <div className="round-banner" aria-live="polite">
                <span className="round-banner-icon">
                  <Flag size={21} strokeWidth={1.6} />
                </span>
                <div>
                  <h3>{actionTitle}</h3>
                  <p>{actionDescription}</p>
                </div>
              </div>
            )}
          </header>

          {mpDisconnectToast && (
            <div className="mp-disconnect-toast" role="alert" aria-live="assertive">
              {mpDisconnectToast}
            </div>
          )}

          {currentGame === "pan" && panMode && !panState ? (
            <div className="pan-wait" role="status">
              <span className="table-eyebrow">GRA PRZEZ WI-FI</span>
              <h2>Czekam na gospodarza…</h2>
              <p>Stolik pojawi się, gdy gospodarz wklei Twój kod odpowiedzi.</p>
            </div>
          ) : currentGame === "pan" ? (
            <PanTable
              key={panKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={openStartPage}
              onProgressChange={setPanInProgress}
              link={
                panMode && panState
                  ? {
                      state: panState,
                      localSeat: panMode.localSeat,
                      humanSeats: [0, 1],
                      connected: panMode.connected,
                      send: panSendAction,
                    }
                  : undefined
              }
            />
          ) : currentGame === "makao" && makaoMode && !makaoState ? (
            <div className="pan-wait" role="status">
              <span className="table-eyebrow">GRA PRZEZ WI-FI</span>
              <h2>Czekam na stół…</h2>
              <p>
                Stolik pojawi się, gdy gospodarz utworzy pokój i gracz dołączy
                kodem.
              </p>
            </div>
          ) : currentGame === "makao" ? (
            <MakaoTable
              key={makaoKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              playerCount={makaoSetup.playerCount}
              opponentTypes={makaoSetup.seats}
              opponentLevels={makaoAiLevels()}
              onNewGame={openStartPage}
              onProgressChange={setMakaoInProgress}
              link={
                makaoMode && makaoState
                  ? {
                      state: makaoState,
                      localSeat: makaoMode.localSeat,
                      connected: makaoMode.connected,
                      send: makaoSendAction,
                      disconnectSeconds: makaoDisconnect,
                    }
                  : undefined
              }
            />
          ) : (
            <>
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
                <PlayerSeat player={opponentIds[0]} game={game} />
                <PlayerSeat player={opponentIds[1]} game={game} />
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
                  className={`human-hand ${game.hands[humanPlayerId].length > 8 ? "hand-large" : ""}`}
                  aria-label="Twoje karty"
                >
                  {game.hands[humanPlayerId].map((card, index) => {
                    const meld =
                      pairSuits.includes(card.suit) &&
                      ["Q", "K"].includes(card.rank) &&
                      !game.melded[humanPlayerId].includes(card.suit);
                    const selected =
                      selectedCards.includes(card.id) ||
                      selectedCardId === card.id;
                    return (
                      <PlayingCard
                        key={card.id}
                        card={card}
                        index={index}
                        total={game.hands[humanPlayerId].length}
                        interactive={canPlay || canExchange}
                        disabled={
                          canPlay &&
                          !availableCards.some((c) => c.id === card.id)
                        }
                        selected={selected}
                        meld={meld}
                        recipient={
                          selected
                            ? selectedCardId === card.id
                              ? game.playerNames[selectedCards.indexOf(card.id) + 1]
                              : "wybrano kartę"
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
                    player={humanPlayerId}
                    small
                    active={
                      humanTurn && !roundOver && game.phase !== "trickEnd"
                    }
                  />
                  <strong>{game.playerNames[humanPlayerId]}</strong>{" "}
                  {game.dealer === humanPlayerId && (
                    <span className="human-dealer" title="Rozdający">
                      R
                    </span>
                  )}
                  <span className="human-seat-divider" />
                  <span className="human-status">
                    {humanTurn && !roundOver && game.phase !== "trickEnd"
                      ? "Twój ruch"
                      : roundOver
                        ? `${game.roundPoints[humanPlayerId]} pkt w rozdaniu`
                        : game.passed[humanPlayerId] && game.phase === "bidding"
                          ? "Pas"
                          : game.bidder === humanPlayerId && game.phase !== "bidding"
                            ? `Grasz za ${game.bid}`
                            : "Dobrego rozdania"}
                  </span>
                  <span className="seat-score" title="Wynik ogólny">
                    {game.scores[humanPlayerId]}
                  </span>
                  {game.roundPoints[humanPlayerId] > 0 && (
                    <span
                      className="seat-round-points"
                      title="Punkty w tym rozdaniu"
                    >
                      +{game.roundPoints[humanPlayerId]}
                    </span>
                  )}
                </div>
                <div className="table-bottom-left">
                  <ShieldCheck size={12} />
                  TWOJE KARTY, TWÓJ RUCH
                </div>
                <div className="table-bottom-right">
                  {game.phase === "playing" || game.phase === "trickEnd"
                    ? `${game.roundPoints[humanPlayerId]} pkt`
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
                          ? openStartPage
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
                className={`action-dock ${humanTurn && !roundOver ? "dock-active" : ""} ${roundOver ? "dock-round-over" : ""}`}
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
                          {player === (isHost ? 0 : mpPlayerId) && <span> to Ty</span>}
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
            </>
          )}
        </main>
        </>
        )}

        <AnimatePresence>
          <Dialogs
            key={dialog ?? "closed"}
            kind={
              (currentGame === "pan" || currentGame === "makao") &&
              dialog !== null &&
              !["gameSelect", "newGame", "settings", "panWifi"].includes(dialog)
                ? null
                : dialog
            }
            game={game}
            stats={stats}
            settings={settings}
            onClose={closeDialog}
            onSettings={setSettings}
            onNewGame={newGame}
            onRequestNewGame={openStartPage}
            onExitGame={exitToLobby}
            onRequestMultiplayer={() =>
              setDialog(
                currentGame === "tysiac" ? "multiplayer" : "panWifi",
              )
            }
            mpRoomCode={mpRoomCode}
            mpPeerError={mpPeerError}
            onHostCreatePeer={handleHostCreatePeer}
            onJoinPeer={handleJoinPeer}
            onCopyRoomCode={(code) => {
              void navigator.clipboard?.writeText(code).catch(() => undefined);
            }}
            panLinkKind={
              (currentGame === "makao" ? makaoMode?.kind : panMode?.kind) ??
              "peer"
            }
            onPanHostCreateManual={
              currentGame === "makao"
                ? makaoHostCreateManual
                : panHostCreateManual
            }
            onPanJoinManual={
              currentGame === "makao" ? makaoJoinManual : panJoinManual
            }
            panRole={
              currentGame === "makao"
                ? (makaoMode?.role ?? null)
                : (panMode?.role ?? null)
            }
            panConnected={
              currentGame === "makao"
                ? (makaoMode?.connected ?? false)
                : (panMode?.connected ?? false)
            }
            panError={currentGame === "makao" ? makaoError : panError}
            panHostCode={
              currentGame === "makao" ? makaoHostCode : panHostCode
            }
            panGuestAnswer={
              currentGame === "makao" ? makaoGuestAnswer : panGuestAnswer
            }
            panPlayerNames={
              currentGame === "makao"
                ? (makaoState?.playerNames ?? [])
                : (panState?.playerNames ?? [])
            }
            onPanHostCreate={
              currentGame === "makao" ? makaoHostCreate : panHostCreate
            }
            onPanJoin={currentGame === "makao" ? makaoJoin : panJoin}
            onPanSignalResponse={
              currentGame === "makao" ? makaoSignalResponse : panSignalResponse
            }
            onPanLeave={currentGame === "makao" ? makaoLeave : panLeave}
            onPanCopy={currentGame === "makao" ? makaoCopy : panCopy}
            wifiGame={currentGame === "makao" ? "makao" : "pan"}
            makaoPlayerCount={makaoSetup.playerCount}
            onMakaoPlayerCount={(count) =>
              setMakaoSetup((setup) => ({
                playerCount: count,
                seats: Array.from(
                  { length: count - 1 },
                  (_, index) => setup.seats[index] ?? "ai",
                ),
                levels: Array.from(
                  { length: count - 1 },
                  (_, index) => setup.levels[index] ?? null,
                ),
              }))
            }
            makaoSeatTypes={makaoSetup.seats}
            makaoSeatLevels={makaoSetup.levels}
            onMakaoSeatLevel={(index, level) =>
              setMakaoSetup((setup) => {
                const levels = [...setup.levels];
                levels[index] = level;
                return { ...setup, levels };
              })
            }
            onMakaoSeatType={(index, type) =>
              setMakaoSetup((setup) => {
                const seats = [...setup.seats];
                seats[index] = type;
                if (type === "remote") {
                  for (let seat = 0; seat < seats.length; seat++) {
                    if (seat !== index) seats[seat] = "ai";
                  }
                }
                return { ...setup, seats };
              })
            }
            onNextRound={nextRound}
            onBomb={bomb}
            playerName={playerName}
            gameDifficulty={game.aiDifficulty ?? "hard"}
            gameLevels={game.aiLevels}
            currentGameId={currentGame}
            onSelectGame={chooseGame}
            gameInProgress={roundInProgress}
            switchBlocked={
              isMultiplayer || panMode !== null || makaoMode !== null
            }
            gameName={activeGame.name}
            // Multiplayer
            isMultiplayer={isMultiplayer}
            isHost={isHost}
            mpConnected={mpConnected}
            mpError={mpError}
            mpPendingSignal={mpPendingSignal}
            mpPlayerNames={mpPlayerNames}
            mpPlayerId={mpPlayerId}
            mpHumanCount={mpHumanCount}
            setMpHumanCount={setMpHumanCount}
            onHostCreate={handleHostCreate}
            onJoin={handleJoin}
            onCopyOffer={handleCopyOffer}
            onCopyAnswer={handleCopyAnswer}
            onSignalResponse={handleSignalResponse}
            onLeaveMultiplayer={leaveMultiplayer}
          />
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}





