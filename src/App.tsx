import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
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
    Info,
    Layers,
    Loader2,
    Minus,
    Plus,
    Settings2,
    Smartphone,
    Spade,
    UsersRound,
    Wifi,
    X,
  } from "lucide-react";
import {
  AI_DIFFICULTY_LABELS,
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
import {
  createLobbySession,
  lobbyPlayerCountFor,
  type LobbyGameConfig,
  type LobbyGameId,
  type LobbySnapshot,
} from "./network/lobbySession";
import MultiWindow from "./components/MultiWindow";
import LobbyStatusButton from "./components/LobbyStatusButton";
import { isValidRoomCode, normalizeRoomCode } from "./network/roomCode";
import { sanitizeName } from "./utils/names";
import { TrophyIcon } from "./components/TrophyIcon";
import { competitionRanks, trophyRank } from "./utils/trophies";
import PanTable, { type PanSnapshot } from "./pan/PanTable";
import { clearSavedPanGame } from "./pan/storage";
import {
  createPanGame,
  panLettersLabel,
  panReducer,
  type PanAction,
  type PanGameState,
} from "./pan/pan";
import {
  compressPanSignal,
  createPanLink,
  createPanPeerLink,
  decompressPanSignal,
  type PanLink,
} from "./network/panTransport";
import KierkiTable, { type KierkiSnapshot } from "./kierki/KierkiTable";
import { clearSavedKierkiGame } from "./kierki/storage";
import {
  createKierkiGame,
  type KierkiAction,
  type KierkiGameState,
} from "./kierki/kierki";
import MemoryTable, { type MemorySnapshot } from "./memory/MemoryTable";
import {
  clearSavedMemoryGame,
  loadSavedMemoryGame,
} from "./memory/storage";
import {
  createMemoryGame,
  type MemoryAction,
  type MemoryGameState,
} from "./memory/memory";
import ConnectTable, { type ConnectSnapshot } from "./connect/ConnectTable";
import {
  clearSavedConnectGame,
  loadSavedConnectGame,
} from "./connect/storage";
import {
  createConnectGame,
  type ConnectAction,
  type ConnectGameState,
} from "./connect/connect";
import KolkoTable, { type KolkoSnapshot } from "./kolko/KolkoTable";
import {
  clearSavedKolkoGame,
  loadSavedKolkoGame,
} from "./kolko/storage";
import {
  createKolkoGame,
  kolkoAILevel,
  normalizeKolkoDifficulty,
  normalizeKolkoTarget,
  type KolkoAction,
  type KolkoGameState,
} from "./kolko/kolko";
import WarcabyTable, { type WarcabySnapshot } from "./warcaby/WarcabyTable";
import {
  clearSavedWarcabyGame,
  loadSavedWarcabyGame,
} from "./warcaby/storage";
import {
  createWarcabyGame,
  normalizeWarcabyDifficulty,
  warcabyAILevel,
  type WarcabyAction,
  type WarcabyGameState,
} from "./warcaby/warcaby";
import WilkiTable, { type WilkiSnapshot } from "./wilki/WilkiTable";
import {
  clearSavedWilkiGame,
  loadSavedWilkiGame,
} from "./wilki/storage";
import {
  createWilkiGame,
  normalizeWilkiDifficulty,
  wilkiAILevel,
  wilkiRoleLabel,
  type WilkiAction,
  type WilkiGameState,
} from "./wilki/wilki";
import KropkiTable, { type KropkiSnapshot } from "./kropki/KropkiTable";
import {
  clearSavedKropkiGame,
  loadSavedKropkiGame,
} from "./kropki/storage";
import {
  createKropkiGame,
  kropkiAILevel,
  kropkiColorLabel,
  normalizeKropkiDifficulty,
  type KropkiAction,
  type KropkiGameState,
} from "./kropki/kropki";
import ChinczykTable, { type ChinczykSnapshot } from "./chinczyk/ChinczykTable";
import {
  clearSavedChinczykGame,
  loadSavedChinczykGame,
} from "./chinczyk/storage";
import {
  chinczykAILevel,
  chinczykColorLabel,
  createChinczykGame,
  normalizeChinczykDifficulty,
  type ChinczykAction,
  type ChinczykGameState,
} from "./chinczyk/chinczyk";
import KapitanTable, { type KapitanSnapshot } from "./kapitan/KapitanTable";
import {
  clearSavedKapitanGame,
  loadSavedKapitanGame,
} from "./kapitan/storage";
import {
  createKapitanGame,
  kapitanAILevel,
  normalizeKapitanDifficulty,
  normalizeKapitanRounds,
  type KapitanAction,
  type KapitanGameState,
} from "./kapitan/kapitan";
import StatkiTable, { type StatkiSnapshot } from "./statki/StatkiTable";
import {
  clearSavedStatkiGame,
  loadSavedStatkiGame,
} from "./statki/storage";
import {
  createStatkiGame,
  type StatkiAction,
  type StatkiFleetVariant,
  type StatkiGameState,
} from "./statki/statki";
import { getGame, type GameId } from "./games/registry";
import { hasSavedGame, resolveBoot } from "./games/boot";
import { CardBack, PlayingCard } from "./components/Cards";
import Dialogs, { type DialogKind } from "./components/Dialogs";
import { DEFAULT_MODAL_EYEBROW, ModalEyebrowContext } from "./components/Modal";
import { InfoSheet } from "./components/InfoSheet";
import StartPage, {
  TransitionVideo,
  type GameConfig,
  type WifiEntry,
} from "./components/StartPage";
import { SplashVideo } from "./components/SplashVideo";
import SuitIcon from "./components/SuitIcon";
import { TableLayout } from "./components/TableLayout";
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
import { Avatar, getAvatarForPlayer } from "./utils/avatars";
import { CardBackStyleContext, getMotyw } from "./themes";
import { LanguageProvider, t, tr, type MessageKey } from "./i18n";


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
        aria-label={t("Zmniejsz stawkę o 10")}
        disabled={value <= min}
        onClick={() => onChange(value - 10)}
      >
        <Minus size={15} />
      </button>
      <span aria-live="polite">
        {value}
        <small>{t("pkt")}</small>
      </span>
      <button
        aria-label={t("Zwiększ stawkę o 10")}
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
  // Personalizacja wyglądu (SPEC 09, 12, 34): motyw (tło, panele, akcenty,
  // gradient stołu) i rewers. Motyw decyduje o `data-theme` (krem → light,
  // pozostałe → dark), żeby reguły ciemnego UI działały spójnie.
  useEffect(() => {
    const motyw = getMotyw(settings.motyw);
    document.documentElement.style.setProperty(
      "--table-gradient",
      motyw.gradient,
    );
    document.documentElement.dataset.motyw = motyw.id;
    document.documentElement.dataset.theme = motyw.uiTheme;
  }, [settings.motyw]);
  // Rewers: kolor + wzór w jednym kontekście (SPEC 11/12).
  const cardBackStyle = useMemo(
    () => ({
      theme: settings.cardBackTheme,
      pattern: settings.cardBackPattern,
    }),
    [settings.cardBackTheme, settings.cardBackPattern],
  );
  // ?pokoj=ABC123 — wejście z linku/QR: krok 1 z wpisanym kodem.
  // SPEC 14: parametr gra= jest ignorowany — grę wybiera gospodarz w saloniku.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("pokoj");
      if (!code) return;
      const normalized = normalizeRoomCode(code);
      if (!isValidRoomCode(normalized)) {
        setStartNotice(t("To nie jest kod pokoju."));
        return;
      }
      setJoinCodePrefill(normalized);
      setPanJoinPrefill(normalized);
      setWifiRole("join");
      if (boot.screen === "start") {
        setWifiEntry({ game: "tysiac", code: normalized });
      } else {
        // W grze: bez przełączania stołu, tylko dialog dołączenia (fallback SDP).
        setDialog((d) =>
          d === null ? (boot.game === "pan" ? "panWifi" : "multiplayer") : d,
        );
      }
    } catch {
      /* bez parametru — nic nie robimy */
    }
  }, []);
  const [gameStarted, setGameStarted] = useState(boot.screen === "table");
  const [startPageOpen, setStartPageOpen] = useState(boot.screen === "start");
  // Ekran ładowania (wideo) tylko przy pierwszym uruchomieniu sesji; powroty z gier bez powtórki.
  const [splash, setSplash] = useState(true);
  const [startNotice, setStartNotice] = useState("");
  // Wideo przejścia przed planszą gry (po kliknięciu "Nowa gra").
  const [transition, setTransition] = useState<{
    gameId: GameId | null;
    active: boolean;
  }>({ gameId: null, active: false });
  const [currentGame, setCurrentGame] = useState<GameId>(boot.game);
  const [panKey, setPanKey] = useState(0);
  const [pendingGame, setPendingGame] = useState<GameId | null>(null);
  const [panConfig, setPanConfig] = useState<{
    initialState: PanGameState;
    humanSeats: number[];
  } | null>(null);
  const [panInProgress, setPanInProgress] = useState(false);
  const [panMode, setPanMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1 | 2 | 3;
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
  /** Poziomy AI per miejsce (indeks 0 = miejsce 1) z panelu startowego. */
  const panSeatLevelsRef = useRef<Difficulty[] | null>(null);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const infoTriggerRef = useRef<HTMLButtonElement>(null);
  const [panRound, setPanRound] = useState(0);
  const [panSnapshot, setPanSnapshot] = useState<PanSnapshot | null>(null);
  // Kierki (SPEC 16): stan offline z panelu oraz stan sesji saloniku.
  const [kierkiKey, setKierkiKey] = useState(0);
  const [kierkiConfig, setKierkiConfig] = useState<{
    initialState: KierkiGameState;
    humanSeats: number[];
  } | null>(null);
  const [kierkiInProgress, setKierkiInProgress] = useState(false);
  const [kierkiMode, setKierkiMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1 | 2 | 3;
    connected: boolean;
  } | null>(null);
  const [kierkiState, setKierkiState] = useState<KierkiGameState | null>(null);
  const kierkiStateRef = useRef<KierkiGameState | null>(null);
  const [kierkiRound, setKierkiRound] = useState(0);
  const [kierkiSnapshot, setKierkiSnapshot] = useState<KierkiSnapshot | null>(
    null,
  );
  // Memory (SPEC 19): stan offline z panelu oraz stan sesji saloniku.
  const [memoryKey, setMemoryKey] = useState(0);
  const [memoryConfig, setMemoryConfig] = useState<{
    initialState: MemoryGameState;
    humanSeats: number[];
  } | null>(null);
  const [memoryInProgress, setMemoryInProgress] = useState(false);
  const [memoryMode, setMemoryMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1 | 2 | 3;
    connected: boolean;
  } | null>(null);
  const [memoryState, setMemoryState] = useState<MemoryGameState | null>(null);
  const memoryStateRef = useRef<MemoryGameState | null>(null);
  const [memorySnapshot, setMemorySnapshot] = useState<MemorySnapshot | null>(
    null,
  );
  // Connect (SPEC 21): stan offline z panelu oraz stan sesji saloniku.
  const [connectKey, setConnectKey] = useState(0);
  const [connectConfig, setConnectConfig] = useState<{
    initialState: ConnectGameState;
    humanSeats: number[];
  } | null>(null);
  const [connectInProgress, setConnectInProgress] = useState(false);
  const [connectMode, setConnectMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1;
    connected: boolean;
  } | null>(null);
  const [connectState, setConnectState] = useState<ConnectGameState | null>(
    null,
  );
  const connectStateRef = useRef<ConnectGameState | null>(null);
  const [connectSnapshot, setConnectSnapshot] = useState<ConnectSnapshot | null>(
    null,
  );
  // Kółko i Krzyżyk (SPEC 24): stan offline z panelu oraz stan sesji saloniku.
  const [kolkoKey, setKolkoKey] = useState(0);
  const [kolkoConfig, setKolkoConfig] = useState<{
    initialState: KolkoGameState;
    humanSeats: number[];
  } | null>(null);
  const [kolkoInProgress, setKolkoInProgress] = useState(false);
  const [kolkoMode, setKolkoMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1;
    connected: boolean;
  } | null>(null);
  const [kolkoState, setKolkoState] = useState<KolkoGameState | null>(null);
  const kolkoStateRef = useRef<KolkoGameState | null>(null);
  const [kolkoSnapshot, setKolkoSnapshot] = useState<KolkoSnapshot | null>(
    null,
  );
  // Warcaby (SPEC 28): stan offline z panelu oraz stan sesji saloniku.
  const [warcabyKey, setWarcabyKey] = useState(0);
  const [warcabyConfig, setWarcabyConfig] = useState<{
    initialState: WarcabyGameState;
    humanSeats: number[];
  } | null>(null);
  const [warcabyInProgress, setWarcabyInProgress] = useState(false);
  const [warcabyMode, setWarcabyMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1;
    connected: boolean;
  } | null>(null);
  const [warcabyState, setWarcabyState] = useState<WarcabyGameState | null>(
    null,
  );
  const warcabyStateRef = useRef<WarcabyGameState | null>(null);
  const [warcabySnapshot, setWarcabySnapshot] =
    useState<WarcabySnapshot | null>(null);
  // Wilki i owca (SPEC 29): stan offline z panelu oraz stan sesji saloniku.
  const [wilkiKey, setWilkiKey] = useState(0);
  const [wilkiConfig, setWilkiConfig] = useState<{
    initialState: WilkiGameState;
    humanSeats: number[];
  } | null>(null);
  const [wilkiInProgress, setWilkiInProgress] = useState(false);
  const [wilkiMode, setWilkiMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1;
    connected: boolean;
  } | null>(null);
  const [wilkiState, setWilkiState] = useState<WilkiGameState | null>(null);
  const wilkiStateRef = useRef<WilkiGameState | null>(null);
  const [wilkiSnapshot, setWilkiSnapshot] = useState<WilkiSnapshot | null>(
    null,
  );
  // Kropki (SPEC 30): stan offline z panelu oraz stan sesji saloniku.
  const [kropkiKey, setKropkiKey] = useState(0);
  const [kropkiConfig, setKropkiConfig] = useState<{
    initialState: KropkiGameState;
    humanSeats: number[];
  } | null>(null);
  const [kropkiInProgress, setKropkiInProgress] = useState(false);
  const [kropkiMode, setKropkiMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1;
    connected: boolean;
  } | null>(null);
  const [kropkiState, setKropkiState] = useState<KropkiGameState | null>(null);
  const kropkiStateRef = useRef<KropkiGameState | null>(null);
  const [kropkiSnapshot, setKropkiSnapshot] = useState<KropkiSnapshot | null>(
    null,
  );
  // Chińczyk (SPEC 31): stan offline z panelu oraz stan sesji saloniku.
  const [chinczykKey, setChinczykKey] = useState(0);
  const [chinczykConfig, setChinczykConfig] = useState<{
    initialState: ChinczykGameState;
    humanSeats: number[];
  } | null>(null);
  const [chinczykInProgress, setChinczykInProgress] = useState(false);
  const [chinczykMode, setChinczykMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1 | 2 | 3;
    connected: boolean;
  } | null>(null);
  const [chinczykState, setChinczykState] = useState<ChinczykGameState | null>(
    null,
  );
  const chinczykStateRef = useRef<ChinczykGameState | null>(null);
  const [chinczykSnapshot, setChinczykSnapshot] =
    useState<ChinczykSnapshot | null>(null);
  // Kapitan: stan offline z panelu oraz stan sesji saloniku.
  const [kapitanKey, setKapitanKey] = useState(0);
  const [kapitanConfig, setKapitanConfig] = useState<{
    initialState: KapitanGameState;
    humanSeats: number[];
  } | null>(null);
  const [kapitanInProgress, setKapitanInProgress] = useState(false);
  const [kapitanMode, setKapitanMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1 | 2 | 3;
    connected: boolean;
  } | null>(null);
  const [kapitanState, setKapitanState] = useState<KapitanGameState | null>(
    null,
  );
  const kapitanStateRef = useRef<KapitanGameState | null>(null);
  const [kapitanSnapshot, setKapitanSnapshot] =
    useState<KapitanSnapshot | null>(null);
  // Statki (SPEC 22): stan offline z panelu oraz stan sesji saloniku.
  const [statkiKey, setStatkiKey] = useState(0);
  const [statkiConfig, setStatkiConfig] = useState<{
    initialState: StatkiGameState;
    humanSeats: number[];
  } | null>(null);
  const [statkiInProgress, setStatkiInProgress] = useState(false);
  const [statkiMode, setStatkiMode] = useState<{
    role: "host" | "guest";
    localSeat: 0 | 1;
    connected: boolean;
  } | null>(null);
  const [statkiState, setStatkiState] = useState<StatkiGameState | null>(null);
  const statkiStateRef = useRef<StatkiGameState | null>(null);
  const [statkiSnapshot, setStatkiSnapshot] = useState<StatkiSnapshot | null>(
    null,
  );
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
  // Potwierdzenie wejścia gościa przez hosta (hello → Wpuść/Odrzuć).
  const [pendingJoinName, setPendingJoinName] = useState<string | null>(null);
  // Link QR: ?pokoj=ABC123 — kod wstawiony do pola „Kod pokoju".
  const [joinCodePrefill, setJoinCodePrefill] = useState("");
  // ?pokoj=KOD&gra=pan — kod wstawiony do pola Pana.
  const [panJoinPrefill, setPanJoinPrefill] = useState("");
  // Gra przez Wi-Fi z menu: rola z kroku 2 i wejście z linku (?pokoj=).
  const [wifiRole, setWifiRole] = useState<"host" | "join" | null>(null);
  const [wifiEntry, setWifiEntry] = useState<WifiEntry | null>(null);
  /** Komunikat „gospodarz nie wpuścił / zła gra" dla gościa Pana. */
  const panDeclineRef = useRef<string | null>(null);
  // Tysiąc: kod pokoju (PeerJS) albo ręczne kody SDP (fallback).
  const [mpLinkMode, setMpLinkMode] = useState<"manual" | "peer">("manual");
  const [mpRoomCode, setMpRoomCode] = useState("");
  const [mpPeerError, setMpPeerError] = useState("");
  const mpRoomRef = useRef(""); // 1, 2, or 3 humans including host
  /** Komunikat „host odrzucił gościa" — przetrzymywany do powrotu na stronę startową. */
  const mpDeclineRef = useRef<string | null>(null);
  // SPEC 14: salonik (połączenie → lobby z czatem → wybór gry przez hosta).
  const lobbyRef = useRef<ReturnType<typeof createLobbySession> | null>(null);
  const lobbyLeavingRef = useRef(false);
  const [lobby, setLobby] = useState<LobbySnapshot | null>(null);
  const [mpViaLobby, setMpViaLobby] = useState(false);
  const [multiOpen, setMultiOpen] = useState(false);
  const [multiSeen, setMultiSeen] = useState(0);
  const pendingJoinQueueRef = useRef<{ id: string; name: string }[]>([]);
  // SPEC 15: prośby o wejście gości widoczne w panelu Online (host).
  const [pendingJoins, setPendingJoins] = useState<{ id: string; name: string }[]>([]);
  const [mpHumanSeats, setMpHumanSeats] = useState<number[]>([0]);
  const [panHumanSeats, setPanHumanSeats] = useState<number[]>([0, 1]);
  const [mpDisconnectToast, setMpDisconnectToast] = useState<string | null>(null);
  const [selectedCards, setSelectedCards] = useState<string[]>([]);
  // Cel każdej wybranej karty w fazie exchange (dwaj różni przeciwnicy, po jednej karcie).
  const [exchangeTargets, setExchangeTargets] = useState<number[]>([]);
  const [bidValue, setBidValue] = useState(game.bid + 10);
  const [saved, setSaved] = useState(true);
  const [activityOpen, setActivityOpen] = useState(false);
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
  const hostDisconnectTimerRef = useRef<number | undefined>(undefined);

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

    // SPEC 14: sesja saloniku prowadzi grę (host = źródło prawdy), więc nie
    // tworzymy drugiego transportu PeerJS.
    if (isMultiplayer && mpViaLobby) {
      transportRef.current = null;
      return;
    }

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
            // Ręczne kody SDP: brak osobnego potwierdzenia wejścia — dialog
            // chowamy od razu. Kod pokoju czeka na „Wpuść" i game-start.
            if (mpLinkMode === "manual") {
              setDialog((d) => (d === "multiplayer" ? null : d));
            }
          } else if (isMultiplayer && gameStarted) {
            // Rozłączenie = KONIEC partii sieciowej (bez AI-takeover): od razu zamykamy
            // sesję i wracamy na stronę startową z trwałym komunikatem. Wcześniejszy
            // 5 s zwłoki hosta dawał loopback/AI czas na przejęcie miejsca gościa.
            const toastMessage = isHost
              ? t("Połączenie z graczem utracone. Powrót do menu...")
              : t("Połączenie z gospodarzem utracone. Powrót do menu...");
            const notice = mpDeclineRef.current ?? toastMessage;
            mpDeclineRef.current = null;
            setMpDisconnectToast(toastMessage);
            setIsMultiplayer(false);
            setIsHost(false);
            setGameStarted(false);
            setDialog(null);
            setPendingJoinName(null);
            setMpError(notice);
            clearSavedGame();
            openStartPage();
            setStartNotice(notice);
          } else if (isMultiplayer) {
            setMpError(t("Połączenie utracone"));
          }
        },
        onPlayerAssigned: (playerId: PlayerId, playerNames: string[]) => {
          setMpPlayerId(playerId);
          setMpPlayerNames(playerNames);
        },
        onGameStart: (state: GameState) => {
          dispatch({ type: "HYDRATE", state });
          // Partia wystartowała — okno Wi-Fi nie może zasłaniać stołu.
          closeWifiDialogs();
        },
        onJoinDeclined: (reason: string) => {
          mpDeclineRef.current = reason;
        },
      };

      if (mpLinkMode === "peer") {
        // Kod pokoju: SDP wymienia PeerJS, gracz wpisuje 6 znaków.
        transport = createPeerTransport({
          isHost,
          roomCode: mpRoomRef.current,
          localPlayerId: mpPlayerId,
          playerName: playerName || (isHost ? t("Gospodarz") : t("Gość")),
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
            const clientName = sanitizeName(name, t("Gość"));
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
            // Lista „Przy stoliku" w oknie Wi-Fi musi pokazywać to samo imię
            // co plakietka gościa (nie zastępcze „Gracz 1").
            setMpPlayerNames(renamed.playerNames);
          },
          onGuestJoinRequest: (name) => {
            // Host dostaje „gość chce wejść" — pyka o potwierdzenie.
            setPendingJoinName(name);
            setDialog("wifiJoinConfirm");
          },
          onError: (message) => {
            if (message.includes(t("nie wpuścił"))) mpDeclineRef.current = message;
            setMpPeerError(message);
            setMpError(message);
            // Komunikat (np. stara wersja gościa) musi być widoczny, nawet gdy
            // dialog zamknął się po otwarciu połączenia.
            if (isHost) {
              setMpConnected(false);
              setDialog("multiplayer");
            }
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
        playerName: playerName || (isHost ? t("Gospodarz") : t("Gość")),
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
            if (hostDisconnectTimerRef.current !== undefined) {
              window.clearTimeout(hostDisconnectTimerRef.current);
              hostDisconnectTimerRef.current = undefined;
            }
          } else if (isMultiplayer && gameStarted) {
            // Show toast in game view when disconnected mid-game
            const toastMessage = isHost
              ? t("Połączenie z graczem utracone. Powrót do menu...")
              : t("Połączenie z gospodarzem utracone. Powrót do menu...");
            setMpDisconnectToast(toastMessage);
            if (isHost) {
              // Host: auto-dismiss toast and return to menu after a delay
              if (hostDisconnectTimerRef.current !== undefined) {
                window.clearTimeout(hostDisconnectTimerRef.current);
              }
              hostDisconnectTimerRef.current = window.setTimeout(() => {
                hostDisconnectTimerRef.current = undefined;
                setMpDisconnectToast(null);
                setIsMultiplayer(false); // Trigger transport cleanup
                setIsHost(false);
                setGameStarted(false); // Clean up game view
                setMpError(t("Połączenie utracone"));
                clearSavedGame(); // Clean up localStorage
                openStartPage(); // Wróć do strony startowej
              }, 5000);
            } else {
              // Client: immediately clean up view state and return to menu
              setIsMultiplayer(false);
              setIsHost(false);
              setGameStarted(false);
              setMpError(t("Połączenie utracone"));
              clearSavedGame();
              openStartPage(); // Wróć do strony startowej od razu
              // Toast will be dismissed by its 3s auto-dismiss (see mp-disconnect-toast rendering)
            }
          } else if (isMultiplayer) {
            setMpError(t("Połączenie utracone"));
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
            t("Nie udało się utworzyć kodu salonika: ") +
              (error instanceof Error ? error.message : t("błąd połączenia")),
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
      if (hostDisconnectTimerRef.current !== undefined) {
        window.clearTimeout(hostDisconnectTimerRef.current);
        hostDisconnectTimerRef.current = undefined;
      }
      // Only notify connection loss if we're still in multiplayer mode
      // (not during intentional cleanup like mode switch or new game)
      if (isMultiplayer) {
        setMpConnected(false);
        setMpError(t("Połączenie utracone"));
      }
      transport.destroy();
      transportRef.current = null;
    };
  }, [isMultiplayer, isHost, settings.speed, mpHumanCount, currentGame, mpLinkMode, mpViaLobby]); // Re-initialize only on mode/role change or game switch

  // Client handles an incoming offer on the EXISTING transport — no re-init, so
  // the RTCPeerConnection that produced the answer stays alive for the answer.
  useEffect(() => {
    if (!isMultiplayer || isHost || mpPendingSignal?.type !== "offer") return;
    const signaling = transportRef.current?._signaling;
    if (!signaling || offerHandledRef.current) return;
    offerHandledRef.current = true;
    signaling.handleOffer(mpPendingSignal.sdp).catch((error: unknown) => {
      setMpError(
        t("Nie udało się połączyć: ") +
          (error instanceof Error ? error.message : t("nieprawidłowy kod")),
      );
    });
  }, [mpPendingSignal, isMultiplayer, isHost]);

  const activeGame = getGame(currentGame);
  const humanPlayerId = isMultiplayer ? mpPlayerId : 0;
  // Tysiąc ma 3 miejsca — w Panie gość może siedzieć na miejscu 3.
  const tysiacSeat = Math.min(2, humanPlayerId);
  const humanTurn = game.turn === humanPlayerId;
  const canPlay = humanTurn && game.phase === "playing";
  const canExchange = humanTurn && game.phase === "exchange";
  const availableCards = canPlay ? legalCards(game, tysiacSeat) : [];
  const pairSuits = marriages(game.hands[tysiacSeat] ?? []);
  const roundOver = game.phase === "roundEnd" || game.phase === "gameOver";
  const roundInProgress =
      currentGame === "pan"
        ? panInProgress || (gameStarted && !startPageOpen)
        : currentGame === "kierki"
          ? kierkiInProgress || (gameStarted && !startPageOpen)
          : currentGame === "memory"
            ? memoryInProgress || (gameStarted && !startPageOpen)
            : currentGame === "connect"
              ? connectInProgress || (gameStarted && !startPageOpen)
              : currentGame === "kolko"
                ? kolkoInProgress || (gameStarted && !startPageOpen)
              : currentGame === "statki"
                ? statkiInProgress || (gameStarted && !startPageOpen)
                : currentGame === "warcaby"
                  ? warcabyInProgress || (gameStarted && !startPageOpen)
                  : currentGame === "wilki"
                    ? wilkiInProgress || (gameStarted && !startPageOpen)
                    : currentGame === "kropki"
                      ? kropkiInProgress || (gameStarted && !startPageOpen)
                      : currentGame === "chinczyk"
                        ? chinczykInProgress || (gameStarted && !startPageOpen)
                        : currentGame === "kapitan"
                          ? kapitanInProgress || (gameStarted && !startPageOpen)
                          : gameStarted && !roundOver;
  const trickWinnerLabel =
    game.trickWinner === humanPlayerId
      ? t("Bierzesz lewę")
      : game.trickWinner !== null
        ? t("{name} bierze lewę", {
            name: game.playerNames[game.trickWinner],
          })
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
    setExchangeTargets([]);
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
    if (lobbyRef.current && mpViaLobby) return;
    if (dialog || roundOver) return;
    if (game.phase === "trickEnd") {
      const timer = window.setTimeout(
        () => transportRef.current?.send({ type: "COLLECT" }),
        Math.max(950, speedDelay[settings.speed]),
      );
      return () => clearTimeout(timer);
    }
    // AI turns are now handled by the transport layer
  }, [game, settings.speed, dialog, roundOver, mpViaLobby]);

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
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendGameAction(action);
      return;
    }
    transportRef.current?.send(action);
  }
  function newGame(nextPlayerName?: string, difficulty: Difficulty = settings.difficulty) {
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
    // Nowa gra = offline: zamykamy sesję Pana przez Wi-Fi, jeśli trwała.
    if (panLinkRef.current) resetPanLink();
    // Reset MP client flag – no save on new game
    wasMpClientRef.current = false;
    // Save player name but do NOT persist game state
    setPlayerName(name);
    setGameStarted(true);
    setStartPageOpen(false);
    setStartNotice("");
    // Drop any saved game so history is clean for next session
    clearSavedPanGame();
    // Animacja przejścia startuje po rozpoczęciu partii, nie po wyborze gry.
    // Tylko gra lokalna/AI i tylko bez prefers-reduced-motion.
    if (
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setTransition({ gameId: currentGame, active: true });
    }
    if (currentGame === "pan") {
          setPanKey((key) => key + 1);
          setDialog(null);
          return;
        }
        dispatch({
          type: "RESET",
          playerName: name,
          difficulty,
        });
    setBidValue(110);
    setSelectedCards([]);
    setExchangeTargets([]);
    setDialog(null);
  }
  /**
   * Celowe wyjście do menu: czyścimy zapisy wszystkich gier, żeby kolejne
   * wejście zaczynało od nowa (brak wznawiania z zapisu). Odświeżenie strony
   * w trakcie partii nadal korzysta z zapisu, bo tu go nie ruszamy.
   */
  function clearAllSavedGames() {
    clearSavedGame();
    clearSavedPanGame();
    clearSavedKierkiGame();
    clearSavedMemoryGame();
    clearSavedConnectGame();
    clearSavedStatkiGame();
    clearSavedKolkoGame();
    clearSavedWarcabyGame();
    clearSavedWilkiGame();
    clearSavedKropkiGame();
    clearSavedChinczykGame();
    clearSavedKapitanGame();
  }
  /** „Nowa gra": strona startowa (w trakcie partii najpierw potwierdzenie). */
  function openStartPage() {
    // SPEC 23: w salonie „nowa gra"/powrót po partii NIE zrywa połączenia —
    // wszyscy wracają do tego samego pokoju (host wybiera kolejną grę).
    if (lobbyRef.current) {
      returnToLobbyFromGame();
      return;
    }
    clearAllSavedGames();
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
    if (lobbyRef.current) {
      returnToLobbyFromGame();
      return;
    }
    clearAllSavedGames();
    setGameStarted(false);
    setStartNotice("");
    setStartPageOpen(true);
    setDialog(null);
  }
  // SPEC 15: prośby o wejście z saloniku trafiają do panelu Online (bez dialogu).
  function presentJoinRequest() {
    setPendingJoins([...pendingJoinQueueRef.current]);
  }

  function resolveJoinRequest(admit: boolean, guestId?: string) {
    const queue = pendingJoinQueueRef.current;
    const index = guestId
      ? queue.findIndex((entry) => entry.id === guestId)
      : 0;
    if (index < 0) return;
    const [current] = queue.splice(index, 1);
    if (lobbyRef.current) {
      if (admit) lobbyRef.current.admitGuest(current.id);
      else lobbyRef.current.rejectGuest(current.id);
    } else {
      queue.splice(index, 0, current);
    }
    setPendingJoins([...queue]);
  }

  /** SPEC 23: czyści lokalny widok partii, ale zostawia sesję saloniku. */
  function resetLocalGameView() {
    setMultiOpen(false);
    setMpViaLobby(false);
    setIsMultiplayer(false);
    setIsHost(false);
    setMpConnected(false);
    setMpHumanSeats([0]);
    setPanHumanSeats([0, 1]);
    setPendingJoinName(null);
    pendingJoinQueueRef.current = [];
    setPendingJoins([]);
    setPendingGame(null);
    setPanMode(null);
    setPanInProgress(false);
    setKierkiMode(null);
    setKierkiState(null);
    kierkiStateRef.current = null;
    setKierkiInProgress(false);
    setMemoryMode(null);
    setMemoryState(null);
    memoryStateRef.current = null;
    setMemoryInProgress(false);
    setConnectMode(null);
    setConnectState(null);
    connectStateRef.current = null;
    setConnectInProgress(false);
    setKolkoMode(null);
    setKolkoState(null);
    kolkoStateRef.current = null;
    setKolkoInProgress(false);
    setStatkiMode(null);
    setStatkiState(null);
    statkiStateRef.current = null;
    setStatkiInProgress(false);
    setWarcabyMode(null);
    setWarcabyState(null);
    warcabyStateRef.current = null;
    setWarcabyInProgress(false);
    setWilkiMode(null);
    setWilkiState(null);
    wilkiStateRef.current = null;
    setWilkiInProgress(false);
    setKropkiMode(null);
    setKropkiState(null);
    kropkiStateRef.current = null;
    setKropkiInProgress(false);
    setChinczykMode(null);
    setChinczykState(null);
    chinczykStateRef.current = null;
    setChinczykInProgress(false);
    setKapitanMode(null);
    setKapitanState(null);
    kapitanStateRef.current = null;
    setKapitanInProgress(false);
    setGameStarted(false);
    setStartPageOpen(true);
    setDialog(null);
    clearSavedGame();
  }

  /** SPEC 23: powrót do saloniku po partii (host wysyła, gość prosi hosta). */
  function returnToLobbyFromGame() {
    const session = lobbyRef.current;
    resetLocalGameView();
    setStartNotice("");
    if (session) session.returnToLobby();
  }

  /** Gość: host wrócił do saloniku — pokaż salonik bez zrywania połączenia. */
  function handleLobbyReturned() {
    if (lobbyLeavingRef.current) return;
    resetLocalGameView();
    setStartNotice("");
  }

  /** Kończy salonik i wraca na stronę startową z komunikatem. */
  function endLobbySession(notice: string) {
    clearAllSavedGames();
    lobbyLeavingRef.current = true;
    lobbyRef.current?.destroy();
    lobbyRef.current = null;
    setLobby(null);
    resetLocalGameView();
    setStartNotice(notice);
    window.setTimeout(() => {
      lobbyLeavingRef.current = false;
    }, 0);
  }

  function handleLobbyGameStart(
    gameId: LobbyGameId,
    state:
      | GameState
      | PanGameState
      | KierkiGameState
      | MemoryGameState
      | ConnectGameState
      | StatkiGameState
      | KolkoGameState
      | WarcabyGameState
      | WilkiGameState
      | KropkiGameState
      | ChinczykGameState
      | KapitanGameState,
  ) {
    const snap = lobbyRef.current?.getSnapshot();
    const seat = snap?.selfSeat ?? 0;
    const players = snap?.players ?? [];
    const seats = players
      .map((player) => player.seat)
      .filter((value) => value >= 0);
    setMpViaLobby(true);
    setIsMultiplayer(true);
    setIsHost(!!snap?.isHost);
    setMpConnected(true);
    setMpPlayerId(seat as 0 | 1 | 2);
    setMpHumanSeats(seats.length > 0 ? seats : [0]);
    setCurrentGame(gameId);
    setGameStarted(true);
    setStartPageOpen(false);
    setStartNotice("");
    setDialog(null);
    setMultiOpen(false);
    if (gameId === "tysiac") {
      const next = state as GameState;
      setMpPlayerNames(next.playerNames);
      dispatch({ type: "HYDRATE", state: next });
      setSelectedCards([]);
    setExchangeTargets([]);
      setBidValue(next.bid + 10);
    } else if (gameId === "pan") {
      const next = state as PanGameState;
      panStateRef.current = next;
      setPanState(next);
      setPanHumanSeats(seats.length > 0 ? seats : [0]);
      setPanMode({
        role: snap?.isHost ? "host" : "guest",
        localSeat: seat as 0 | 1,
        connected: true,
        kind: "peer",
      });
      setPanInProgress(next.phase === "playing");
      setPanKey((key) => key + 1);
    } else if (gameId === "kierki") {
      const next = state as KierkiGameState;
      kierkiStateRef.current = next;
      setKierkiState(next);
      setKierkiMode({
        role: snap?.isHost ? "host" : "guest",
        localSeat: seat as 0 | 1 | 2 | 3,
        connected: true,
      });
      setKierkiInProgress(
        next.phase === "passing" || next.phase === "playing",
      );
      setKierkiKey((key) => key + 1);
    } else if (gameId === "memory") {
      const next = state as MemoryGameState;
      memoryStateRef.current = next;
      setMemoryState(next);
      setMemoryMode({
        role: snap?.isHost ? "host" : "guest",
        localSeat: seat as 0 | 1 | 2 | 3,
        connected: true,
      });
      setMemoryInProgress(next.phase === "playing" || next.phase === "resolve");
      setMemoryKey((key) => key + 1);
    } else if (gameId === "connect") {
      const next = state as ConnectGameState;
      connectStateRef.current = next;
      setConnectState(next);
      setConnectMode({
        role: snap?.isHost ? "host" : "guest",
        localSeat: seat as 0 | 1,
        connected: true,
      });
      setConnectInProgress(next.phase === "playing");
      setConnectKey((key) => key + 1);
    } else if (gameId === "kolko") {
      const next = state as KolkoGameState;
      kolkoStateRef.current = next;
      setKolkoState(next);
      setKolkoMode({
        role: snap?.isHost ? "host" : "guest",
        localSeat: seat as 0 | 1,
        connected: true,
      });
      setKolkoInProgress(next.phase !== "gameOver");
      setKolkoKey((key) => key + 1);
    } else if (gameId === "statki") {
      const next = state as StatkiGameState;
      statkiStateRef.current = next;
      setStatkiState(next);
      setStatkiMode({
        role: snap?.isHost ? "host" : "guest",
        localSeat: seat as 0 | 1,
        connected: true,
      });
      setStatkiInProgress(next.phase === "playing");
      setStatkiKey((key) => key + 1);
    } else if (gameId === "warcaby") {
      const next = state as WarcabyGameState;
      warcabyStateRef.current = next;
      setWarcabyState(next);
      setWarcabyMode({
        role: snap?.isHost ? "host" : "guest",
        localSeat: seat as 0 | 1,
        connected: true,
      });
      setWarcabyInProgress(next.phase !== "gameOver");
      setWarcabyKey((key) => key + 1);
    } else if (gameId === "wilki") {
      const next = state as WilkiGameState;
      wilkiStateRef.current = next;
      setWilkiState(next);
      setWilkiMode({
        role: snap?.isHost ? "host" : "guest",
        localSeat: seat as 0 | 1,
        connected: true,
      });
      setWilkiInProgress(next.phase !== "gameOver");
      setWilkiKey((key) => key + 1);
    } else if (gameId === "kropki") {
      const next = state as KropkiGameState;
      kropkiStateRef.current = next;
      setKropkiState(next);
      setKropkiMode({
        role: snap?.isHost ? "host" : "guest",
        localSeat: seat as 0 | 1,
        connected: true,
      });
      setKropkiInProgress(next.phase !== "gameOver");
      setKropkiKey((key) => key + 1);
    } else if (gameId === "chinczyk") {
      const next = state as ChinczykGameState;
      chinczykStateRef.current = next;
      setChinczykState(next);
      setChinczykMode({
        role: snap?.isHost ? "host" : "guest",
        localSeat: seat as 0 | 1 | 2 | 3,
        connected: true,
      });
      setChinczykInProgress(next.phase !== "gameOver");
      setChinczykKey((key) => key + 1);
    } else if (gameId === "kapitan") {
      const next = state as KapitanGameState;
      kapitanStateRef.current = next;
      setKapitanState(next);
      setKapitanMode({
        role: snap?.isHost ? "host" : "guest",
        localSeat: seat as 0 | 1 | 2 | 3,
        connected: true,
      });
      setKapitanInProgress(next.phase !== "gameOver");
      setKapitanKey((key) => key + 1);
    }
  }

  function handleLobbyGameState(
    gameId: LobbyGameId,
    state:
      | GameState
      | PanGameState
      | KierkiGameState
      | MemoryGameState
      | ConnectGameState
      | StatkiGameState
      | KolkoGameState
      | WarcabyGameState
      | WilkiGameState
      | KropkiGameState
      | ChinczykGameState
      | KapitanGameState,
  ) {
    if (gameId === "tysiac") {
      dispatch({ type: "HYDRATE", state: state as GameState });
    } else if (gameId === "pan") {
      panStateRef.current = state as PanGameState;
      setPanState(state as PanGameState);
    } else if (gameId === "kierki") {
      kierkiStateRef.current = state as KierkiGameState;
      setKierkiState(state as KierkiGameState);
    } else if (gameId === "memory") {
      memoryStateRef.current = state as MemoryGameState;
      setMemoryState(state as MemoryGameState);
    } else if (gameId === "connect") {
      connectStateRef.current = state as ConnectGameState;
      setConnectState(state as ConnectGameState);
    } else if (gameId === "kolko") {
      kolkoStateRef.current = state as KolkoGameState;
      setKolkoState(state as KolkoGameState);
    } else if (gameId === "statki") {
      statkiStateRef.current = state as StatkiGameState;
      setStatkiState(state as StatkiGameState);
    } else if (gameId === "warcaby") {
      warcabyStateRef.current = state as WarcabyGameState;
      setWarcabyState(state as WarcabyGameState);
    } else if (gameId === "wilki") {
      wilkiStateRef.current = state as WilkiGameState;
      setWilkiState(state as WilkiGameState);
    } else if (gameId === "kropki") {
      kropkiStateRef.current = state as KropkiGameState;
      setKropkiState(state as KropkiGameState);
    } else if (gameId === "chinczyk") {
      chinczykStateRef.current = state as ChinczykGameState;
      setChinczykState(state as ChinczykGameState);
    } else if (gameId === "kapitan") {
      kapitanStateRef.current = state as KapitanGameState;
      setKapitanState(state as KapitanGameState);
    }
  }

  /** Krok 1: połączenie przed wyborem gry (host/join + imię + kod). */
  function connectFromStart(role: "host" | "join", name: string, code: string) {
    if (lobbyRef.current) {
      lobbyRef.current.destroy();
      lobbyRef.current = null;
    }
    savePlayerName(name);
    setPlayerName(name);
    setStartNotice("");
    setWifiEntry(null);
    setWifiRole(role);
    const session = createLobbySession({
      isHost: role === "host",
      playerName: name,
      roomCode: role === "join" ? code : undefined,
      random: Math.random,
      speed: () => settings.speed,
      onSnapshot: (snapshot) => {
        setLobby(snapshot);
        if (snapshot.error) setStartNotice(snapshot.error);
      },
      onJoinRequest: (guestId, guestName) => {
        // Kilku gości może zapukać naraz — wszyscy czekają w panelu Online.
        pendingJoinQueueRef.current.push({ id: guestId, name: guestName });
        presentJoinRequest();
      },
      onGameStart: handleLobbyGameStart,
      onGameState: handleLobbyGameState,
      onLobbyReturn: handleLobbyReturned,
      onHostLeft: () => {
        if (!lobbyLeavingRef.current) {
          endLobbySession(t("Połączenie z gospodarzem zakończone. Wracasz do menu."));
        }
      },
      onDeclined: (reason) => {
        if (!lobbyLeavingRef.current) endLobbySession(reason);
      },
      onError: (message) => {
        if (!lobbyLeavingRef.current) setStartNotice(message);
      },
    });
    lobbyRef.current = session;
    setLobby(session.getSnapshot());
    // Panel Online pokazuje salonik; okno multi otwiera przycisk statusu.
    setMultiOpen(false);
    setDialog(null);
  }

  function leaveLobby() {
    endLobbySession(t("Opuściłeś salonik."));
  }

  function openMulti() {
    setMultiSeen(lobby?.chat.length ?? 0);
    setMultiOpen(true);
  }

  // Otwarte okno multi = wiadomości przeczytane (brak fałszywego nieprzeczytanego).
  useEffect(() => {
    if (multiOpen && lobby) setMultiSeen(lobby.chat.length);
  }, [multiOpen, lobby?.chat.length]);

  function selectLobbyGame(config: LobbyGameConfig) {
    lobbyRef.current?.selectGame(config);
  }

  function startLobbyGame() {
    lobbyRef.current?.startGame();
  }

  function setLobbyLineup(guestIds: string[]) {
    lobbyRef.current?.setLineup(guestIds);
  }

  function readyLobby() {
    lobbyRef.current?.setReady();
  }

  function cancelLobbyCountdown() {
    lobbyRef.current?.cancelCountdown();
  }

  function sendLobbyChat(text: string) {
    lobbyRef.current?.sendChat(text);
  }

  function renameInLobby(name: string) {
    lobbyRef.current?.rename(name);
    savePlayerName(name);
    setPlayerName(name);
  }

  /**
   * Gra przez Wi-Fi z menu głównego: ustawia grę i rolę, potem otwiera
   * istniejący dialog (Tysiąc: multiplayer, Pan: panWifi).
   */
  function openWifiFromMenu(id: GameId, role: "host" | "join") {
    setCurrentGame(id);
    setWifiRole(role);
    setWifiEntry(null);
    setStartNotice("");
    setDialog(id === "pan" ? "panWifi" : "multiplayer");
  }

  /** Kafelek gry ze strony startowej: otwiera panel konfiguracji, nie dialog. */
    function pickGameForNewGame(id: GameId | null) {
      // SPEC 27 (korekta): zamknięcie okna konfiguracji czyści też pendingGame,
      // żeby zmiana stanu saloniku nie otwierała ponownie starego okna.
      if (id === null) {
        setPendingGame(null);
        return;
      }
      if (isMultiplayer) return;
      if (getGame(id).status !== "gotowa") return;
      setCurrentGame(id);
      setSelectedCards([]);
    setExchangeTargets([]);
      setStartNotice("");
      setStartPageOpen(true);
      setDialog(null);
      setPendingGame(id);
    }

    /** Start z panelu: tworzy partię z wybranych miejsc i rozgrywa wideo. */
    function startWithConfig(id: GameId, config: GameConfig) {
      // SPEC 15: host w saloniku wybiera grę i warianty w „Nowej grze",
      // a start idzie przez salonik (miejsca = połączeni gracze + AI).
      const currentLobby = lobbyRef.current?.getSnapshot();
      if (currentLobby && currentLobby.isHost) {
        const pickedLevel =
          config.seats.find((seat) => seat.mode === "ai")?.difficulty ??
          config.seats[0]?.difficulty ??
          settings.difficulty;
        const level: AIDifficulty =
          id === "kolko"
            ? normalizeKolkoDifficulty(pickedLevel)
            : id === "warcaby"
              ? normalizeWarcabyDifficulty(pickedLevel)
              : id === "wilki"
                ? normalizeWilkiDifficulty(pickedLevel)
                : id === "kropki"
                  ? normalizeKropkiDifficulty(pickedLevel)
                  : id === "chinczyk"
                    ? normalizeChinczykDifficulty(pickedLevel)
                    : id === "kapitan"
                      ? normalizeKapitanDifficulty(pickedLevel)
                      : pickedLevel === "random"
                      ? "hard"
                      : pickedLevel;
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: id,
        }));
        setPendingGame(null);
        lobbyRef.current?.selectGame({
          gameId: id,
          aiLevel: level,
          playerCount: lobbyPlayerCountFor(id, config.playerCount),
          fleetVariant:
            id === "statki"
              ? (config.fleetVariant ?? "classic")
              : undefined,
          targetWins:
            id === "kolko"
              ? normalizeKolkoTarget(config.targetWins)
              : undefined,
          hostRole:
            id === "wilki" ? (config.hostRole ?? "random") : undefined,
          boardSize: id === "kropki" ? (config.boardSize === 15 ? 15 : 20) : undefined,
          linkDistance:
            id === "kropki" ? (config.linkDistance === 2 ? 2 : 1) : undefined,
          endMode:
            id === "chinczyk"
              ? config.endMode === "full"
                ? "full"
                : "first"
              : undefined,
          rounds:
            id === "kapitan" ? normalizeKapitanRounds(config.rounds) : undefined,
        });
        lobbyRef.current?.startGame();
        return;
      }
      if (id === "kolko") {
        const human = config.seats[0];
        const ai = config.seats.slice(1);
        const level = normalizeKolkoDifficulty(
          ai[0]?.difficulty ?? settings.difficulty,
        );
        const targetWins = normalizeKolkoTarget(config.targetWins);
        // SPEC 25: Hot Seat = oba miejsca ludzkie (imiona z panelu).
        const hotSeat = config.playMode === "hotseat";
        const humanSeats = hotSeat
          ? config.seats.map((_, index) => index)
          : [0];
        const playerNames = hotSeat
          ? config.seats.map((seat) => seat.name)
          : undefined;
        // Zapis po powrocie/reloadzie: rozpoczęty mecz o tej samej serii,
        // poziomie AI i składzie miejsc ludzkich jest kontynuowany.
        const saved = loadSavedKolkoGame();
        const resumable =
          saved &&
          saved.phase === "playing" &&
          (saved.moveCount > 0 || saved.round > 1) &&
          saved.targetWins === targetWins &&
          kolkoAILevel(saved, 1) === level &&
          (saved.humanSeats ?? [0]).join(",") === humanSeats.join(",")
            ? saved
            : null;
        const initial =
          resumable ??
          createKolkoGame(Math.random, human.name, level, [level], {
            targetWins,
            humanSeats,
            playerNames,
          });
        kolkoStateRef.current = null;
        setKolkoConfig({
          initialState: initial,
          humanSeats: initial.humanSeats ?? humanSeats,
        });
        setKolkoMode(null);
        setKolkoState(null);
        setKolkoInProgress(false);
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: "kolko",
        }));
        setPendingGame(null);
        setGameStarted(true);
        setStartPageOpen(false);
        setStartNotice("");
        if (!resumable) clearSavedKolkoGame();
        setTransition({ gameId: "kolko", active: true });
        setKolkoKey((key) => key + 1);
        setDialog(null);
        return;
      }
      if (id === "warcaby") {
        const human = config.seats[0];
        const ai = config.seats.slice(1);
        const level = normalizeWarcabyDifficulty(
          ai[0]?.difficulty ?? settings.difficulty,
        );
        // SPEC 25: Hot Seat = oba miejsca ludzkie (imiona z panelu).
        const hotSeat = config.playMode === "hotseat";
        const humanSeats = hotSeat
          ? config.seats.map((_, index) => index)
          : [0];
        const playerNames = hotSeat
          ? config.seats.map((seat) => seat.name)
          : undefined;
        // Zapis po powrocie/reloadzie: partia w toku o tym samym poziomie AI
        // (Komputer/Wi-Fi) albo składzie miejsc ludzkich (Hot Seat) wraca.
        const saved = loadSavedWarcabyGame();
        const resumable =
          saved &&
          saved.phase === "playing" &&
          saved.lastMove !== null &&
          (saved.humanSeats ?? [0]).join(",") === humanSeats.join(",") &&
          (hotSeat || warcabyAILevel(saved, 1) === level)
            ? saved
            : null;
        const initial =
          resumable ??
          createWarcabyGame(Math.random, human.name, level, [level], {
            humanSeats,
            playerNames,
          });
        warcabyStateRef.current = null;
        setWarcabyConfig({
          initialState: initial,
          humanSeats: initial.humanSeats ?? humanSeats,
        });
        setWarcabyMode(null);
        setWarcabyState(null);
        setWarcabyInProgress(false);
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: "warcaby",
        }));
        setPendingGame(null);
        setGameStarted(true);
        setStartPageOpen(false);
        setStartNotice("");
        if (!resumable) clearSavedWarcabyGame();
        setTransition({ gameId: "warcaby", active: true });
        setWarcabyKey((key) => key + 1);
        setDialog(null);
        return;
      }
      if (id === "wilki") {
        const human = config.seats[0];
        const ai = config.seats.slice(1);
        const level = normalizeWilkiDifficulty(
          ai[0]?.difficulty ?? settings.difficulty,
        );
        // SPEC 25/29: Hot Seat = oba miejsca ludzkie (gracz 1 Owca, gracz 2
        // Wilki); Komputer/Wi-Fi role losowane na starcie (albo rola hosta).
        const hotSeat = config.playMode === "hotseat";
        const humanSeats = hotSeat
          ? config.seats.map((_, index) => index)
          : [0];
        const playerNames = hotSeat
          ? config.seats.map((seat) => seat.name)
          : undefined;
        const hostRole = config.hostRole ?? "random";
        const roleForSeat0: "O" | "W" | undefined = hotSeat
          ? "O"
          : hostRole === "O" || hostRole === "W"
            ? hostRole
            : undefined;
        // Zapis po powrocie/reloadzie: partia w toku o tym samym poziomie AI
        // (Komputer/Wi-Fi) albo składzie miejsc ludzkich (Hot Seat) wraca.
        const saved = loadSavedWilkiGame();
        const resumable =
          saved &&
          saved.phase === "playing" &&
          saved.lastMove !== null &&
          (saved.humanSeats ?? [0]).join(",") === humanSeats.join(",") &&
          (hotSeat || wilkiAILevel(saved, 1) === level) &&
          (hotSeat ||
            hostRole === "random" ||
            saved.seatRoles[0] === hostRole)
            ? saved
            : null;
        const initial =
          resumable ??
          createWilkiGame(Math.random, human.name, level, [level], {
            humanSeats,
            playerNames,
            roleForSeat0,
          });
        wilkiStateRef.current = null;
        setWilkiConfig({
          initialState: initial,
          humanSeats: initial.humanSeats ?? humanSeats,
        });
        setWilkiMode(null);
        setWilkiState(null);
        setWilkiInProgress(false);
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: "wilki",
        }));
        setPendingGame(null);
        setGameStarted(true);
        setStartPageOpen(false);
        setStartNotice("");
        if (!resumable) clearSavedWilkiGame();
        setTransition({ gameId: "wilki", active: true });
        setWilkiKey((key) => key + 1);
        setDialog(null);
        return;
      }
      if (id === "kropki") {
        const human = config.seats[0];
        const ai = config.seats.slice(1);
        const level = normalizeKropkiDifficulty(
          ai[0]?.difficulty ?? settings.difficulty,
        );
        // SPEC 25/30: Hot Seat = oba miejsca ludzkie (Czerwony / Niebieski).
        const hotSeat = config.playMode === "hotseat";
        const humanSeats = hotSeat
          ? config.seats.map((_, index) => index)
          : [0];
        const playerNames = hotSeat
          ? config.seats.map((seat) => seat.name)
          : undefined;
        const boardSize = config.boardSize === 15 ? 15 : 20;
        const linkDistance = config.linkDistance === 2 ? 2 : 1;
        // Zapis po powrocie/reloadzie: partia w toku o tej samej planszy,
        // zasięgu łączenia, poziomie AI (Komputer) albo składzie (Hot Seat).
        const saved = loadSavedKropkiGame();
        const resumable =
          saved &&
          saved.phase === "playing" &&
          saved.moveHistory.length > 0 &&
          saved.boardSize === boardSize &&
          saved.linkDistance === linkDistance &&
          (saved.humanSeats ?? [0]).join(",") === humanSeats.join(",") &&
          (hotSeat || kropkiAILevel(saved, 1) === level)
            ? saved
            : null;
        const initial =
          resumable ??
          createKropkiGame(Math.random, human.name, level, [level], {
            humanSeats,
            playerNames,
            boardSize,
            linkDistance,
          });
        kropkiStateRef.current = null;
        setKropkiConfig({
          initialState: initial,
          humanSeats: initial.humanSeats ?? humanSeats,
        });
        setKropkiMode(null);
        setKropkiState(null);
        setKropkiInProgress(false);
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: "kropki",
        }));
        setPendingGame(null);
        setGameStarted(true);
        setStartPageOpen(false);
        setStartNotice("");
        if (!resumable) clearSavedKropkiGame();
        setTransition({ gameId: "kropki", active: true });
        setKropkiKey((key) => key + 1);
        setDialog(null);
        return;
      }
      if (id === "chinczyk") {
        const human = config.seats[0];
        const ai = config.seats.slice(1);
        const level = normalizeChinczykDifficulty(
          ai[0]?.difficulty ?? settings.difficulty,
        );
        // SPEC 25/31: Hot Seat = wszystkie miejsca ludzkie (imiona z panelu).
        const hotSeat = config.playMode === "hotseat";
        const humanSeats = hotSeat
          ? config.seats.map((_, index) => index)
          : [0];
        const playerNames = hotSeat
          ? config.seats.map((seat) => seat.name)
          : undefined;
        const playerCount = Math.min(4, Math.max(2, config.playerCount));
        const endMode = config.endMode === "full" ? "full" : "first";
        // Zapis po powrocie/reloadzie: partia w toku o tym samym składzie,
        // liczbie miejsc, końcu gry i poziomie AI.
        const saved = loadSavedChinczykGame();
        const resumable =
          saved &&
          saved.phase === "playing" &&
          saved.moveHistory.length > 0 &&
          saved.playerCount === playerCount &&
          saved.endMode === endMode &&
          (saved.humanSeats ?? [0]).join(",") === humanSeats.join(",") &&
          (hotSeat || chinczykAILevel(saved, 1) === level)
            ? saved
            : null;
        const initial =
          resumable ??
          createChinczykGame(Math.random, human.name, level, [level], {
            playerCount,
            humanSeats,
            playerNames,
            endMode,
          });
        chinczykStateRef.current = null;
        setChinczykConfig({
          initialState: initial,
          humanSeats: initial.humanSeats ?? humanSeats,
        });
        setChinczykMode(null);
        setChinczykState(null);
        setChinczykInProgress(false);
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: "chinczyk",
        }));
        setPendingGame(null);
        setGameStarted(true);
        setStartPageOpen(false);
        setStartNotice("");
        if (!resumable) clearSavedChinczykGame();
        setTransition({ gameId: "chinczyk", active: true });
        setChinczykKey((key) => key + 1);
        setDialog(null);
        return;
      }
      if (id === "kapitan") {
        const human = config.seats[0];
        const hotSeat = config.playMode === "hotseat";
        const humanSeats = hotSeat
          ? config.seats.map((_, index) => index)
          : [0];
        const playerNames = hotSeat
          ? config.seats.map((seat) => seat.name)
          : undefined;
        const playerCount = Math.min(4, Math.max(2, config.playerCount));
        const totalRounds = normalizeKapitanRounds(config.rounds);
        const level = normalizeKapitanDifficulty(
          config.seats[1]?.difficulty ?? settings.difficulty,
        );
        const aiLevels = Array.from({ length: 2 }, (_, index) =>
          normalizeKapitanDifficulty(
            config.seats[index + 1]?.difficulty ?? level,
          ),
        );
        const sameHumanSeats = (state: KapitanGameState) =>
          [...(state.humanSeats ?? [0])].sort((a, b) => a - b).join(",") ===
          [...humanSeats].sort((a, b) => a - b).join(",");
        const sameAiLevels = (state: KapitanGameState) => {
          if (hotSeat) return true;
          for (let seat = 0; seat < playerCount; seat += 1) {
            if (humanSeats.includes(seat)) continue;
            if (kapitanAILevel(state, seat) !== level) return false;
          }
          return state.aiLevels.length >= Math.max(1, playerCount - 1);
        };
        const saved = loadSavedKapitanGame();
        const resumable =
          saved &&
          saved.phase === "playing" &&
          saved.playerCount === playerCount &&
          sameHumanSeats(saved) &&
          sameAiLevels(saved) &&
          normalizeKapitanRounds(saved.totalRounds) === totalRounds
            ? saved
            : null;
        const initial =
          resumable ??
          createKapitanGame(Math.random, human?.name ?? playerName, level, aiLevels, {
            playerCount,
            humanSeats,
            playerNames,
            totalRounds,
          });
        kapitanStateRef.current = null;
        setKapitanConfig({
          initialState: initial,
          humanSeats: initial.humanSeats ?? humanSeats,
        });
        setKapitanMode(null);
        setKapitanState(null);
        setKapitanInProgress(false);
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: "kapitan",
        }));
        setPendingGame(null);
        setGameStarted(true);
        setStartPageOpen(false);
        setStartNotice("");
        if (!resumable) clearSavedKapitanGame();
        setTransition({ gameId: "kapitan", active: true });
        setKapitanKey((key) => key + 1);
        setDialog(null);
        return;
      }
      if (id === "connect") {
        const human = config.seats[0];
        const ai = config.seats.slice(1);
        const level = ai[0]?.difficulty ?? settings.difficulty;
        const seatLevels = ai.map((seat) => seat.difficulty);
        // SPEC 25: Hot Seat = oba miejsca ludzkie (imiona z panelu).
        const hotSeat = config.playMode === "hotseat";
        const humanSeats = hotSeat
          ? config.seats.map((_, index) => index)
          : [0];
        const playerNames = hotSeat
          ? config.seats.map((seat) => seat.name)
          : undefined;
        // Zapis po powrocie/reloadzie: rozpoczęta partia Connect (co najmniej
        // jeden żeton, w toku) o tym samym składzie miejsc ludzkich jest
        // kontynuowana zamiast nowej.
        const saved = loadSavedConnectGame();
        const resumable =
          saved &&
          saved.phase === "playing" &&
          saved.moveCount > 0 &&
          (saved.humanSeats ?? [0]).join(",") === humanSeats.join(",")
            ? saved
            : null;
        const initial =
          resumable ??
          createConnectGame(Math.random, human.name, level, seatLevels, undefined, {
            humanSeats,
            playerNames,
          });
        connectStateRef.current = null;
        setConnectConfig({
          initialState: initial,
          humanSeats: initial.humanSeats ?? humanSeats,
        });
        setConnectMode(null);
        setConnectState(null);
        setConnectInProgress(false);
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: "connect",
        }));
        setPendingGame(null);
        setGameStarted(true);
        setStartPageOpen(false);
        setStartNotice("");
        if (!resumable) clearSavedConnectGame();
        setTransition({ gameId: "connect", active: true });
        setConnectKey((key) => key + 1);
        setDialog(null);
        return;
      }
      if (id === "statki") {
        const human = config.seats[0];
        const ai = config.seats.slice(1);
        const level = ai[0]?.difficulty ?? settings.difficulty;
        const seatLevels = ai.map((seat) => seat.difficulty);
        const variant: StatkiFleetVariant = config.fleetVariant ?? "classic";
        // Zapis po powrocie/reloadzie: partia w toku i ten sam wariant floty.
        const saved = loadSavedStatkiGame();
        const resumable =
          saved &&
          saved.phase === "playing" &&
          saved.shots.length > 0 &&
          saved.variant === variant
            ? saved
            : null;
        const initial =
          resumable ??
          createStatkiGame(Math.random, human.name, level, seatLevels, {
            variant,
          });
        statkiStateRef.current = null;
        setStatkiConfig({ initialState: initial, humanSeats: [0] });
        setStatkiMode(null);
        setStatkiState(null);
        setStatkiInProgress(false);
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: "statki",
        }));
        setPendingGame(null);
        setGameStarted(true);
        setStartPageOpen(false);
        setStartNotice("");
        if (!resumable) clearSavedStatkiGame();
        setTransition({ gameId: "statki", active: true });
        setStatkiKey((key) => key + 1);
        setDialog(null);
        return;
      }
      if (id === "memory") {
        const human = config.seats[0];
        const ai = config.seats.slice(1);
        const level = ai[0]?.difficulty ?? settings.difficulty;
        const seatLevels = ai.map((seat) => seat.difficulty);
        // SPEC 25: Hot Seat = wszystkie wybrane miejsca ludzkie (2–4).
        const hotSeat = config.playMode === "hotseat";
        const humanSeats = hotSeat
          ? config.seats.map((_, index) => index)
          : [0];
        const playerNames = hotSeat
          ? config.seats.map((seat) => seat.name)
          : undefined;
        // Zapis po powrocie/reloadzie: partia Memory w toku o tym samym
        // składzie miejsc ludzkich wraca zamiast startować od nowa.
        const saved = loadSavedMemoryGame();
        const resumable =
          saved &&
          saved.phase !== "gameOver" &&
          saved.playerCount === config.playerCount &&
          (saved.attempts.some((attempts) => attempts > 0) ||
            saved.currentPicks.length > 0 ||
            saved.pairs.some((pairs) => pairs > 0)) &&
          (saved.humanSeats ?? [0]).join(",") === humanSeats.join(",")
            ? saved
            : null;
        const initial =
          resumable ??
          createMemoryGame(
            Math.random,
            human.name,
            level,
            config.playerCount,
            seatLevels,
            { humanSeats, playerNames },
          );
        memoryStateRef.current = null;
        setMemoryConfig({
          initialState: initial,
          humanSeats: initial.humanSeats ?? humanSeats,
        });
        setMemoryMode(null);
        setMemoryState(null);
        setMemoryInProgress(false);
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: "memory",
        }));
        setPendingGame(null);
        setGameStarted(true);
        setStartPageOpen(false);
        setStartNotice("");
        if (!resumable) clearSavedMemoryGame();
        setTransition({ gameId: "memory", active: true });
        setMemoryKey((key) => key + 1);
        setDialog(null);
        return;
      }
      if (id === "kierki") {
        const human = config.seats[0];
        const ai = config.seats.slice(1);
        const level = ai[0]?.difficulty ?? settings.difficulty;
        const seatLevels = ai.map((seat) => seat.difficulty);
        const initial = createKierkiGame(
          Math.random,
          human.name,
          level,
          seatLevels,
        );
        setKierkiConfig({ initialState: initial, humanSeats: [0] });
        setKierkiMode(null);
        setKierkiState(null);
        kierkiStateRef.current = null;
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: "kierki",
        }));
        setPendingGame(null);
        setGameStarted(true);
        setStartPageOpen(false);
        setStartNotice("");
        clearSavedKierkiGame();
        setTransition({ gameId: "kierki", active: true });
        setKierkiKey((key) => key + 1);
        setDialog(null);
        return;
      }
      if (id === "pan") {
        const human = config.seats[0];
        const ai = config.seats.slice(1);
        const level = ai[0]?.difficulty ?? settings.difficulty;
        // Każde miejsce AI zachowuje własny poziom wybrany w panelu.
        const seatLevels = ai.map((seat) => seat.difficulty);
        panSeatLevelsRef.current = seatLevels;
        const initial = createPanGame(
          Math.random,
          human.name,
          level,
          config.playerCount,
          seatLevels,
        );
        // Imiona AI zostają wylosowane w silniku (pula AI_NAMES) — etykieta
        // „AI 2” gubiła imię i awatar gracza.
        setPanConfig({ initialState: initial, humanSeats: [0] });
        setSettings((previous) => ({
          ...previous,
          difficulty: level,
          lastGame: "pan",
        }));
        setGameStarted(true);
        setStartPageOpen(false);
        setStartNotice("");
        clearSavedPanGame();
        setTransition({ gameId: "pan", active: true });
        setPanKey((key) => key + 1);
        setDialog(null);
        return;
      }
      const human = config.seats[0];
      const level = config.seats[1]?.difficulty ?? settings.difficulty;
      setSettings((previous) => ({
        ...previous,
        difficulty: level,
        lastGame: "tysiac",
      }));
      newGame(human.name, level);
    }

  /** Callback po zakończeniu animacji przejścia. */
  function onTransitionDone() {
    setTransition({ gameId: null, active: false });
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
  /**
   * Poziomy AI per miejsce (indeks 0 = miejsce 1). Źródłem są poziomy
   * z panelu startowego (panSeatLevelsRef); bez nich — globalny poziom.
   */
  function panAiLevels(levels?: (Difficulty | undefined)[]): AIDifficulty[] {
    const fallback =
      settings.difficulty === "random" ? "hard" : settings.difficulty;
    const source = levels ?? panSeatLevelsRef.current ?? [];
    return [0, 1, 2].map((seat) => {
      const level = source[seat];
      return level && level !== "random" ? level : fallback;
    });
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

  /** Zamyka okna Wi-Fi po wejściu do stołu (host po „Wpuść", gość po starcie partii). */
  function closeWifiDialogs() {
    setDialog((d) =>
      d === "multiplayer" || d === "panWifi" || d === "wifiJoinConfirm"
        ? null
        : d,
    );
  }

  /** Rozłączenie w trakcie partii: powrót na stronę startową (jak w Tysiącu). */
  function handlePanDisconnect() {    if (panLeavingRef.current) return;
    const notice =
      panDeclineRef.current ?? t("Połączenie utracone — wracasz do menu.");
    panDeclineRef.current = null;
    resetPanLink();
    setGameStarted(false);
    setPanInProgress(false);
    openStartPage();
    // Komunikat na stronie startowej (toast żyje w widoku stołu).
    setStartNotice(notice);
  }

  function panSendAction(action: PanAction) {
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendPanAction(action);
      return;
    }
    panLinkRef.current?.send(action);
  }

  /** Akcje Kierków w saloniku (offline KierkiTable woła lokalny reducer sam). */
  function kierkiSendAction(action: KierkiAction) {
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendKierkiAction(action);
    }
  }

  /** Akcje Memory w saloniku (offline MemoryTable woła lokalny reducer sam). */
  function memorySendAction(action: MemoryAction) {
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendMemoryAction(action);
    }
  }

  /** „Nowa gra" w Memory offline: restart z tymi samymi miejscami i poziomami AI. */
  function restartMemoryGame() {
    if (lobbyRef.current || memoryMode) {
      openStartPage();
      return;
    }
    const source = memoryStateRef.current ?? memoryConfig?.initialState ?? null;
    // SPEC 25: rewanż w Hot Seat zachowuje miejsca ludzkie i imiona graczy.
    const humanSeats = source?.humanSeats ?? [0];
    const next = createMemoryGame(
      Math.random,
      playerName,
      source?.aiDifficulty ?? settings.difficulty,
      source?.playerCount ?? 1,
      source?.aiLevels ?? [],
      {
        humanSeats,
        playerNames: humanSeats.length > 1 ? source?.playerNames : undefined,
      },
    );
    memoryStateRef.current = null;
    setMemoryConfig({ initialState: next, humanSeats });
    setMemoryState(null);
    setMemoryInProgress(false);
    clearSavedMemoryGame();
    setMemoryKey((key) => key + 1);
  }

  /** Akcje Connect w saloniku (offline ConnectTable woła lokalny reducer sam). */
  function connectSendAction(action: ConnectAction) {
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendConnectAction(action);
    }
  }

  /** „Nowa partia" w Connect offline: nowe losowanie pierwszego gracza. */
  function restartConnectGame() {
    if (lobbyRef.current || connectMode) {
      openStartPage();
      return;
    }
    const source = connectStateRef.current ?? connectConfig?.initialState ?? null;
    // SPEC 25: rewanż w Hot Seat zachowuje oba miejsca ludzkie i imiona.
    const humanSeats = source?.humanSeats ?? [0];
    const next = createConnectGame(
      Math.random,
      playerName,
      source?.aiDifficulty ?? settings.difficulty,
      source?.aiLevels ?? [],
      undefined,
      {
        humanSeats,
        playerNames: humanSeats.length > 1 ? source?.playerNames : undefined,
      },
    );
    connectStateRef.current = null;
    setConnectConfig({ initialState: next, humanSeats });
    setConnectState(null);
    setConnectInProgress(false);
    clearSavedConnectGame();
    setConnectKey((key) => key + 1);
  }

  /** Akcje Kółka i Krzyżyka w saloniku (offline KolkoTable woła lokalny reducer sam). */
  function kolkoSendAction(action: KolkoAction) {
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendKolkoAction(action);
    }
  }

  /** „Jeszcze raz" w Kółku i Krzyżyku offline: nowy mecz z tą samą serią i poziomem AI. */
  function restartKolkoGame() {
    if (lobbyRef.current || kolkoMode) {
      openStartPage();
      return;
    }
    const source = kolkoConfig?.initialState ?? kolkoStateRef.current ?? null;
    const level = source ? kolkoAILevel(source, 1) : normalizeKolkoDifficulty(settings.difficulty);
    const targetWins = normalizeKolkoTarget(
      source?.targetWins ?? undefined,
    );
    // SPEC 25: rewanż w Hot Seat zachowuje oba miejsca ludzkie i imiona.
    const humanSeats = source?.humanSeats ?? [0];
    const next = createKolkoGame(Math.random, playerName, level, [level], {
      targetWins,
      humanSeats,
      playerNames: humanSeats.length > 1 ? source?.playerNames : undefined,
    });
    kolkoStateRef.current = null;
    setKolkoConfig({ initialState: next, humanSeats });
    setKolkoState(null);
    setKolkoInProgress(false);
    clearSavedKolkoGame();
    setKolkoKey((key) => key + 1);
  }

  /** Akcje Statków w saloniku (offline StatkiTable woła lokalny reducer sam). */
  function statkiSendAction(action: StatkiAction) {
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendStatkiAction(action);
    }
  }

  /** „Nowa partia” w Statkach offline: ta sama flota, nowe losowanie startu. */
  function restartStatkiGame() {
    if (lobbyRef.current || statkiMode) {
      openStartPage();
      return;
    }
    const source = statkiStateRef.current ?? statkiConfig?.initialState ?? null;
    const next = createStatkiGame(
      Math.random,
      playerName,
      source?.aiDifficulty ?? settings.difficulty,
      source?.aiLevels ?? [],
      { variant: source?.variant ?? "classic" },
    );
    statkiStateRef.current = null;
    setStatkiConfig({ initialState: next, humanSeats: [0] });
    setStatkiState(null);
    setStatkiInProgress(false);
    clearSavedStatkiGame();
    setStatkiKey((key) => key + 1);
  }

  /** Akcje Warcabów w saloniku (offline WarcabyTable woła lokalny reducer sam). */
  function warcabySendAction(action: WarcabyAction) {
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendWarcabyAction(action);
    }
  }

  /**
   * „Zagraj ponownie" w Warcabach offline: rewanż z zamianą kolorów
   * (whiteSeat 0↔1), tymi samymi imionami i poziomem AI; numer partii rośnie.
   */
  function restartWarcabyGame() {
    if (lobbyRef.current || warcabyMode) {
      openStartPage();
      return;
    }
    const source = warcabyConfig?.initialState ?? warcabyStateRef.current ?? null;
    const level = source
      ? normalizeWarcabyDifficulty(warcabyAILevel(source, 1))
      : normalizeWarcabyDifficulty(settings.difficulty);
    // SPEC 25: rewanż w Hot Seat zachowuje oba miejsca ludzkie i imiona.
    const humanSeats = source?.humanSeats ?? [0];
    const nextWhiteSeat: 0 | 1 = source ? ((1 - source.whiteSeat) as 0 | 1) : 0;
    const next = createWarcabyGame(
      Math.random,
      source?.playerNames[0] ?? playerName,
      level,
      [level],
      {
        humanSeats,
        playerNames: source?.playerNames,
        whiteSeat: nextWhiteSeat,
        gameNumber: (source?.gameNumber ?? 1) + 1,
      },
    );
    warcabyStateRef.current = null;
    setWarcabyConfig({
      initialState: next,
      humanSeats: next.humanSeats ?? humanSeats,
    });
    setWarcabyState(null);
    setWarcabyInProgress(false);
    clearSavedWarcabyGame();
    setWarcabyKey((key) => key + 1);
  }

  /** Akcje Wilków i owcy w saloniku (offline WilkiTable woła lokalny reducer sam). */
  function wilkiSendAction(action: WilkiAction) {
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendWilkiAction(action);
    }
  }

  /**
   * „Zagraj ponownie" w Wilkach i owcy offline: rewanż z ponownym losowaniem
   * ról (Hot Seat: gracz 1 znów Owca, gracz 2 Wilki), tymi samymi imionami i
   * poziomem AI; numer partii rośnie.
   */
  function restartWilkiGame() {
    if (lobbyRef.current || wilkiMode) {
      openStartPage();
      return;
    }
    const source = wilkiConfig?.initialState ?? wilkiStateRef.current ?? null;
    const level = source
      ? normalizeWilkiDifficulty(wilkiAILevel(source, 1))
      : normalizeWilkiDifficulty(settings.difficulty);
    const humanSeats = source?.humanSeats ?? [0];
    const hotSeat = humanSeats.length > 1;
    const next = createWilkiGame(
      Math.random,
      source?.playerNames[0] ?? playerName,
      level,
      [level],
      {
        humanSeats,
        playerNames: source?.playerNames,
        roleForSeat0: hotSeat ? "O" : undefined,
        gameNumber: (source?.gameNumber ?? 1) + 1,
      },
    );
    wilkiStateRef.current = null;
    setWilkiConfig({
      initialState: next,
      humanSeats: next.humanSeats ?? humanSeats,
    });
    setWilkiState(null);
    setWilkiInProgress(false);
    clearSavedWilkiGame();
    setWilkiKey((key) => key + 1);
  }

  /** Akcje Kropek w saloniku (offline KropkiTable woła lokalny reducer sam). */
  function kropkiSendAction(action: KropkiAction) {
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendKropkiAction(action);
    }
  }

  /**
   * „Zagraj ponownie" w Kropkach offline: nowa partia na pustej planszy z
   * tymi samymi imionami, planszą, zasięgiem łączenia i poziomem AI;
   * numer partii rośnie.
   */
  function restartKropkiGame() {
    if (lobbyRef.current || kropkiMode) {
      openStartPage();
      return;
    }
    const source = kropkiConfig?.initialState ?? kropkiStateRef.current ?? null;
    const level = source
      ? normalizeKropkiDifficulty(kropkiAILevel(source, 1))
      : normalizeKropkiDifficulty(settings.difficulty);
    const humanSeats = source?.humanSeats ?? [0];
    const next = createKropkiGame(
      Math.random,
      source?.playerNames[0] ?? playerName,
      level,
      [level],
      {
        humanSeats,
        playerNames: source?.playerNames,
        boardSize: source?.boardSize ?? 20,
        linkDistance: source?.linkDistance ?? 1,
        gameNumber: (source?.gameNumber ?? 1) + 1,
      },
    );
    kropkiStateRef.current = null;
    setKropkiConfig({
      initialState: next,
      humanSeats: next.humanSeats ?? humanSeats,
    });
    setKropkiState(null);
    setKropkiInProgress(false);
    clearSavedKropkiGame();
    setKropkiKey((key) => key + 1);
  }

  /** Akcje Chińczyka w saloniku (offline ChinczykTable woła lokalny reducer sam). */
  function chinczykSendAction(action: ChinczykAction) {
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendChinczykAction(action);
    }
  }

  /**
   * „Nowa gra" w Chińczyku offline: nowy wyścig tymi samymi graczami,
   * kolory i ustawienia zostają, numer partii rośnie.
   */
  function restartChinczykGame() {
    if (lobbyRef.current || chinczykMode) {
      openStartPage();
      return;
    }
    const source =
      chinczykConfig?.initialState ?? chinczykStateRef.current ?? null;
    const level = source
      ? normalizeChinczykDifficulty(chinczykAILevel(source, 1))
      : normalizeChinczykDifficulty(settings.difficulty);
    const humanSeats = source?.humanSeats ?? [0];
    const next = createChinczykGame(
      Math.random,
      source?.seats[0]?.name ?? playerName,
      level,
      [level],
      {
        playerCount: source?.playerCount ?? 2,
        humanSeats,
        playerNames: source?.seats.map((seat) => seat.name),
        endMode: source?.endMode ?? "first",
        gameNumber: (source?.gameNumber ?? 1) + 1,
      },
    );
    chinczykStateRef.current = null;
    setChinczykConfig({
      initialState: next,
      humanSeats: next.humanSeats ?? humanSeats,
    });
    setChinczykState(null);
    setChinczykInProgress(false);
    clearSavedChinczykGame();
    setChinczykKey((key) => key + 1);
  }

  /** Akcje Kapitana w saloniku (offline KapitanTable woła lokalny reducer sam). */
  function kapitanSendAction(action: KapitanAction) {
    if (lobbyRef.current && mpViaLobby) {
      lobbyRef.current.sendKapitanAction(action);
    }
  }

  /**
   * „Nowa gra" w Kapitanie offline: rewanż tymi samymi graczami,
   * ustawienia AI zostają, numer partii rośnie.
   */
  function restartKapitanGame() {
    if (lobbyRef.current || kapitanMode) {
      openStartPage();
      return;
    }
    const source =
      kapitanConfig?.initialState ?? kapitanStateRef.current ?? null;
    const level = source
      ? normalizeKapitanDifficulty(kapitanAILevel(source, 1))
      : normalizeKapitanDifficulty(settings.difficulty);
    const humanSeats = source?.humanSeats ?? [0];
    const playerCount = source?.playerCount ?? 2;
    const aiLevels = source
      ? Array.from({ length: Math.max(0, playerCount - 1) }, (_, index) =>
          normalizeKapitanDifficulty(kapitanAILevel(source, index + 1)),
        )
      : [level];
    const next = createKapitanGame(
      Math.random,
      source?.playerNames[0] ?? playerName,
      level,
      aiLevels,
      {
        playerCount,
        humanSeats,
        playerNames: source?.playerNames.slice(0, playerCount),
        gameNumber: (source?.gameNumber ?? 1) + 1,
        totalRounds: normalizeKapitanRounds(source?.totalRounds),
      },
    );
    kapitanStateRef.current = null;
    setKapitanConfig({
      initialState: next,
      humanSeats: next.humanSeats,
    });
    setKapitanState(null);
    setKapitanInProgress(false);
    clearSavedKapitanGame();
    setKapitanKey((key) => key + 1);
  }

  function panHostCreate(name: string) {
    const hostName = name.trim().slice(0, 24) || t("Gospodarz");
    resetPanLink();
    panSeatLevelsRef.current = null;
    savePlayerName(hostName);
    setPlayerName(hostName);
    setCurrentGame("pan");
    setSettings((previous) => ({ ...previous, lastGame: "pan" }));
    setGameStarted(true);
    setStartPageOpen(false);
    const initial = createPanGame(Math.random, hostName, settings.difficulty);
    // Miejsce 2 gra AI: zostaw wylosowane imię z puli (awatar zgodny z imieniem).
    initial.playerNames = [hostName, t("Gość"), initial.playerNames[2]];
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
        const clientName = sanitizeName(name, t("Gość"));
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
      onGuestJoinRequest: (name) => {
        setPendingJoinName(name);
        setDialog("wifiJoinConfirm");
      },
      onRoomReady: (code) => setPanHostCode(code),
      onJoinDeclined: (reason) => {
        panDeclineRef.current = reason;
      },
      onError: (message) => setPanError(message),
    });
    panLinkRef.current = link;
  }

  function panHostCreateManual(name: string) {
    const hostName = name.trim().slice(0, 24) || t("Gospodarz");
    resetPanLink();
    panSeatLevelsRef.current = null;
    savePlayerName(hostName);
    setPlayerName(hostName);
    setCurrentGame("pan");
    setSettings((previous) => ({ ...previous, lastGame: "pan" }));
    setGameStarted(true);
    setStartPageOpen(false);
    const initial = createPanGame(Math.random, hostName, settings.difficulty);
    initial.playerNames = [hostName, t("Gość"), initial.playerNames[2]];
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
        const clientName = sanitizeName(message.playerName, t("Gość"));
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
        // Ręczne kody SDP nie mają osobnego „Wpuść" — stół startuje od razu.
        else closeWifiDialogs();
      },
      getClientName: () => panClientNameRef.current,
      onJoinDeclined: (reason) => {
        panDeclineRef.current = reason;
      },
    });
    panLinkRef.current = link;
    const pendingOffer = link.createOffer?.();
    pendingOffer?.catch((error: unknown) => {
      setPanError(
        t("Nie udało się utworzyć kodu: ") +
          (error instanceof Error ? error.message : t("błąd połączenia")),
      );
    });
  }

  function panJoin(rawName: string, rawCode: string) {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      setPanError(t("Kod pokoju ma 6 znaków (bez 0/O i 1/I)."));
      return;
    }
    const guestName = sanitizeName(rawName, t("Gość"));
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
        closeWifiDialogs();
      },
      onJoinDeclined: (reason) => {
        panDeclineRef.current = reason;
      },
      onError: (message) => setPanError(message),
    });
    panLinkRef.current = link;
  }

  function panJoinManual(name: string, code: string) {
    const guestName = sanitizeName(name, t("Gość"));
    const signal = decompressPanSignal(code);
    if (!signal || signal.type !== "offer") {
      setPanError(t("To nie jest kod pokoju — wklej kod od gospodarza."));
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
        closeWifiDialogs();
      },
      onJoinDeclined: (reason) => {
        panDeclineRef.current = reason;
      },
    });
    panLinkRef.current = link;
    const pending = link.handleOffer?.(signal.sdp);
    pending?.catch((error: unknown) => {
      setPanError(
        t("Nie udało się połączyć: ") +
          (error instanceof Error ? error.message : t("nieprawidłowy kod")),
      );
    });
  }

  function panSignalResponse(answerCode: string) {
    const signal = decompressPanSignal(answerCode);
    if (!signal || signal.type !== "answer") {
      setPanError(t("To nie jest kod odpowiedzi od gracza."));
      return;
    }
    setPanError("");
    if (signal.playerName) {
      const clientName = sanitizeName(signal.playerName, t("Gość"));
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
        t("Nie udało się połączyć: ") +
          (error instanceof Error ? error.message : t("nieprawidłowy kod")),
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

  /** Tysiąc przez kod pokoju (PeerJS): host tworzy stół pod kodem. */
  function handleHostCreatePeer(rawName: string) {
    const name = rawName.trim().slice(0, 24) || t("Gospodarz");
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
        i === 0
          ? name
          : i < humanCount
            ? `${t("Gracz")} ${i}`
            : `AI ${i - 1}`,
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
    setExchangeTargets([]);
    setDialog("multiplayer");
  }

  /** Tysiąc przez kod pokoju: gość wpisuje 6 znaków i łączy się sam. */
  function handleJoinPeer(rawName: string, rawCode: string) {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      setMpPeerError(t("Kod pokoju ma 6 znaków (bez 0/O i 1/I)."));
      return;
    }
    const name = sanitizeName(rawName, t("Gość"));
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
    const name = sanitizeName(playerName, t("Gospodarz"));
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
      i === 0 ? name : (i < humanCount ? `${t("Gracz")} ${i}` : `${t("AI")} ${i - 1}`)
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
    setExchangeTargets([]);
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
        setMpError(t("Nieprawidłowy kod salonika"));
        return;
      }
      offer = {
        sdp: parsed.sdp,
        playerName: sanitizeName(parsed.playerName, t("Gospodarz")),
      };
    } catch {
      setMpError(t("Nieprawidłowy kod salonika"));
      return;
    }

    const name = sanitizeName(playerName, t("Gość"));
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
    setMpPlayerNames([t("Gospodarz"), t("Gość"), t("AI")]);
    setBidValue(110);
    setSelectedCards([]);
    setExchangeTargets([]);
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
        setMpError(t("Nieprawidłowy kod odpowiedzi"));
        return;
      }
      const transport = transportRef.current as any;
      if (transport._signaling?.handleAnswer) {
        const clientName =
          typeof parsed.playerName === "string" && parsed.playerName
            ? sanitizeName(parsed.playerName, t("Gość"))
            : "";
        // Pass playerName from answer so host can use it in player-assign
        const pending = transport._signaling.handleAnswer(parsed.sdp, clientName);
        pending?.catch((error: unknown) => {
          setMpError(
            t("Błąd połączenia: ") +
              (error instanceof Error ? error.message : t("nieprawidłowy kod")),
          );
        });
        // Update game state's playerNames so game-start/state-update have correct name
        if (clientName) {
          gameRef.current.playerNames[1] = clientName;
        }
      }
    } catch {
      setMpError(t("Nieprawidłowy kod odpowiedzi"));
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

  /** Odbiorcy przypisani do aktualnie wybranych kart (równolegle do selectedCards). */
  function resolvedExchangeTargets(cards: string[]): number[] {
    return cards.map(
      (_, index) => exchangeTargets[index] ?? opponentIds[index] ?? opponentIds[0],
    );
  }

  /** Pierwszy przeciwnik (w kolejności opponentIds), który nie ma jeszcze karty. */
  function firstFreeExchangeOpponent(targets: number[]): number | null {
    return (
      opponentIds.find((opponentId) => !targets.includes(opponentId)) ?? null
    );
  }

  /** Ilu kart z zaznaczonych trafi do danego przeciwnika (podgląd licznika). */
  function exchangeIncoming(opponentId: number): number {
    if (!canExchange) return 0;
    return selectedCards.reduce(
      (count, _, index) =>
        count + (exchangeTargets[index] === opponentId ? 1 : 0),
      0,
    );
  }

  /** Klik w plakietkę przeciwnika: ostatnio przydzielona karta trafia do niego
   *  (przeniesienie), o ile ten przeciwnik nie ma już innej karty (limit 1). */
  function selectExchangeRecipient(opponentId: number) {
    if (!canExchange || selectedCards.length === 0) return;
    const lastIndex = selectedCards.length - 1;
    const targets = resolvedExchangeTargets(selectedCards);
    if (targets[lastIndex] === opponentId) return;
    if (
      targets.some(
        (target, index) => index !== lastIndex && target === opponentId,
      )
    ) {
      return;
    }
    playSound();
    const nextTargets = [...targets];
    nextTargets[lastIndex] = opponentId;
    setExchangeTargets(nextTargets);
  }

  /**
   * Karta w fazie wymiany ma cykl: 1. przeciwnik -> 2. przeciwnik -> anuluj
   * (karta wraca do puli, bez przydziału) -> od nowa. Nowa karta trafia od
   * razu do pierwszego wolnego przeciwnika; pełny przeciwnik jest pomijany,
   * a przy dwóch przydzielonych kartach trzecia nie zmienia stanu.
   */
  function onExchangeCardClick(cardId: string) {
    playSound();
    const cards = selectedCards;
    const targets = resolvedExchangeTargets(cards);
    const index = cards.indexOf(cardId);
    if (index === -1) {
      if (cards.length >= 2) return;
      const free = firstFreeExchangeOpponent(targets);
      if (free === null) return;
      setSelectedCards([...cards, cardId]);
      setExchangeTargets([...targets, free]);
      return;
    }
    const current = targets[index];
    const [firstOpponent, secondOpponent] = opponentIds;
    if (current === firstOpponent) {
      // 1 -> 2, chyba że drugi przeciwnik ma już inną kartę (wtedy pomiń do anuluj).
      const secondTaken = targets.some(
        (target, i) => i !== index && target === secondOpponent,
      );
      if (!secondTaken) {
        const nextTargets = [...targets];
        nextTargets[index] = secondOpponent;
        setExchangeTargets(nextTargets);
        return;
      }
    }
    // 2 -> anuluj (albo pominięty pełny drugi przeciwnik): karta wraca do puli.
    setSelectedCards(cards.filter((_, i) => i !== index));
    setExchangeTargets(targets.filter((_, i) => i !== index));
  }

  function onCardClick(cardId: string) {
    if (canExchange) {
      onExchangeCardClick(cardId);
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
  // Przeciwnicy w kolejności wskazówek zegara od gracza na dole:
  // +1 = lewo (następny ruch), +2 = prawo (poprzedni). TableLayout dla
  // dwóch przeciwników przypisuje slot 0 = lewo, slot 1 = prawo.
  const opponentIds = [1, 2].map((step) => (humanPlayerId + step) % 3);

  let actionTitle = t("Licytacja");
  let actionDescription =
    game.phase === "bidding" &&
    humanTurn &&
    game.bid + 10 > maxBid(game.hands[humanPlayerId])
      ? t("Twoje karty pozwalają licytować do {max} pkt. Wybierz pas.", {
          max: maxBid(game.hands[humanPlayerId]),
        })
      : t("Ile punktów zdobędziesz w tym rozdaniu?");
  if (!humanTurn && !roundOver) {
    actionTitle =
      game.phase === "trickEnd"
        ? trickWinnerLabel
        : t("{name} {action}…", {
            name: game.playerNames[game.turn],
            action:
              game.phase === "playing"
                ? t("wybiera kartę")
                : game.phase === "exchange"
                  ? t("przekazuje karty")
                  : t("myśli"),
          });
    actionDescription =
      game.phase === "bidding"
        ? t("Aktualna stawka: {bid} punktów. {waiting}", {
            bid: game.bid,
            waiting: game.passed[humanPlayerId]
              ? t("Czekasz na wynik licytacji.")
              : t("Za chwilę Twoja kolej."),
          })
        : game.phase === "talon"
          ? t("Karty z musika są widoczne dla wszystkich.")
          : t("Rozsiądź się wygodnie. Dobry ruch wymaga chwili.");
  } else if (game.phase === "talon") {
    actionTitle = t("Musik jest Twój");
    actionDescription =
      t("Zabierz trzy karty. Potem podzielisz się z przeciwnikami.");
  } else if (game.phase === "exchange") {
    actionTitle = t("Karty dla towarzystwa");
    actionDescription = t(
      "Klikaj kartę albo plakietkę przeciwnika, aby wskazać odbiorcę: {first} lub {second}. Wybierz 2 karty: każdy przeciwnik dostaje po jednej.",
      {
        first: game.playerNames[opponentIds[0]],
        second: game.playerNames[opponentIds[1]],
      },
    );
  } else if (game.phase === "contract") {
    actionTitle = t("Na ile się umawiamy?");
    actionDescription = t(
      "Możesz podnieść kontrakt lub pozostać przy {bid} punktach.",
      { bid: game.bid },
    );
  } else if (game.phase === "playing") {
    actionTitle = t("Twój ruch");
    actionDescription =
      !game.trick.length && pairSuits.length
        ? t("Zagraj króla lub damę z pary, aby zameldować.")
        : availableCards.length === 1
          ? t("Masz jedną dozwoloną kartę. Zagraj ją na stół.")
          : t("Wybierz kartę. Pamiętaj o kolorze i przebijaniu.");
  } else if (game.phase === "trickEnd") {
    actionTitle = trickWinnerLabel;
    actionDescription = t("Punkty za te karty trafią do zwycięzcy lewy.");
  } else if (roundOver) {
    actionTitle =
      game.phase === "gameOver"
        ? t("To była dobra partia")
        : t("Czas na kolejne rozdanie");
    actionDescription =
      game.phase === "gameOver"
        ? t("{result}. Może mały rewanż?", {
            result:
              game.winner === humanPlayerId
                ? t("Wygrywasz")
                : t("{name} wygrywa", {
                    name: game.playerNames[game.winner!] ?? "",
                  }),
          })
        : t("Nowe karty to zawsze nowe możliwości.");
  }

  const sortedPlayers = [0, 1, 2].sort(
    (a, b) => game.scores[b] - game.scores[a],
  );
  // Puchary 1–3 wg punktów malejąco (competition ranking: równy wynik = ta sama ranga).
  const tysiacRanks = competitionRanks(
    sortedPlayers.map((player) => game.scores[player]),
    "desc",
  );
  const recentEvents = [...game.log]
    .reverse()
    .filter((event) => event.round === game.round)
    .slice(0, 4);
  const canBomb =
    game.bidder === humanPlayerId &&
    ["talon", "exchange", "contract"].includes(game.phase);
  const continueAvailable = startPageOpen
    ? hasSavedGame(settings.lastGame)
    : false;
  // SPEC 25 / FIX QA: aktualne miejsca ludzkie w saloniku — po rozłączeniu
  // gościa jego miejsce znika z listy (tabela pokazuje wtedy AI · poziom).
  const lobbyLinkHumanSeats = (() => {
    const live = (lobby?.players ?? [])
      .filter((p) => p.seat >= 0 && p.connected !== false)
      .map((p) => p.seat)
      .sort((a, b) => a - b);
    return live.length > 0 ? live : mpHumanSeats;
  })();

  return (
    <MotionConfig reducedMotion="user">
      <LanguageProvider language={settings.language}>
      <CardBackStyleContext.Provider value={cardBackStyle}>
      <ModalEyebrowContext.Provider
        value={
          currentGame === "pan"
            ? t("PAN. KTO OSTATNI, TEN ZBIERA LITERY.")
            : currentGame === "kierki"
              ? t("KIERKI. UNIKAJ KIERÓW I DAMY PIK.")
              : currentGame === "memory"
                ? t("MEMORY. ZNAJDŹ WSZYSTKIE PARY.")
                : currentGame === "connect"
                  ? t("CONNECT. UŁÓŻ CZTERY W LINII.")
                  : currentGame === "statki"
                    ? t("STATKI. ZATOP CAŁĄ FLOTĘ.")
                    : currentGame === "kolko"
                      ? t("KÓŁKO I KRZYŻYK. TRZY W LINII.")
                      : currentGame === "warcaby"
                        ? t("WARCABY. BICIE OBOWIĄZKOWE.")
                        : currentGame === "wilki"
                          ? t("WILKI I OWCA. PLANSZÓWKI.")
                          : currentGame === "kropki"
                            ? t("KROPKI. OTACZAJ KROPKI PRZECIWNIKA.")
                            : currentGame === "chinczyk"
                              ? t("CHIŃCZYK. PIERWSZY W DOMU WYGRYWA.")
                              : currentGame === "kapitan"
                                ? t("KAPITAN. ZBIERZ KAPITAN, STATEK I ZAŁOGĘ.")
                                : t(DEFAULT_MODAL_EYEBROW)
        }
      >
      <div className="app-shell">
        <div className="portrait-lock" role="alertdialog" aria-label={t("Obróć telefon")}>
          <Smartphone size={54} strokeWidth={1.2} />
          <strong>{t("Obróć telefon")}</strong>
          <span>{t("Gra działa tylko w pionie")}</span>
        </div>
        {splash && <SplashVideo onDone={() => setSplash(false)} />}
        {transition.active && transition.gameId && (
          <TransitionVideo onDone={onTransitionDone} />
        )}
        {lobby && (
          <MultiWindow
            snapshot={lobby}
            open={multiOpen}
            inGame={!startPageOpen}
            onClose={() => setMultiOpen(false)}
            onSendChat={sendLobbyChat}
            onRename={renameInLobby}
            onLeave={leaveLobby}
            onSelectGame={selectLobbyGame}
            onStartGame={startLobbyGame}
            onReady={readyLobby}
            onCancelCountdown={cancelLobbyCountdown}
            onSetLineup={setLobbyLineup}
          />
        )}
        {startPageOpen ? (
          <StartPage
            playerName={playerName}
            lastGameId={settings.lastGame}
            canContinue={continueAvailable}
            notice={startNotice}
            roundInProgress={roundInProgress}
            switchBlocked={
                          isMultiplayer ||
                          panMode !== null ||
                          kierkiMode !== null ||
                          memoryMode !== null ||
                          connectMode !== null ||
                          kolkoMode !== null ||
                          statkiMode !== null ||
                          warcabyMode !== null ||
                          wilkiMode !== null ||
                          kropkiMode !== null ||
                          chinczykMode !== null ||
                          kapitanMode !== null
                        }
                        difficulty={settings.difficulty}
                        settings={settings}
                        pendingGame={pendingGame}
                        wifiEntry={wifiEntry}
                        onSettings={setSettings}
                        onConfigureGame={pickGameForNewGame}
                        onPickGame={startWithConfig}
                        onConnect={connectFromStart}
                        onOpenManual={(id) => openWifiFromMenu(id, "host")}
                        onOpenAppearance={() => setDialog("appearance")}
                        onStay={() => setStartPageOpen(false)}
                        multi={{
                          snapshot: lobby,
                          unread: multiOpen
                            ? 0
                            : Math.max(
                                0,
                                (lobby?.chat.length ?? 0) - multiSeen,
                              ),
                          pendingJoins,
                          onOpen: openMulti,
                          onSeen: () =>
                            setMultiSeen(
                              lobbyRef.current?.getSnapshot().chat.length ?? 0,
                            ),
                          onLeave: leaveLobby,
                          onSendChat: sendLobbyChat,
                          onResolveJoin: (guestId, admit) =>
                            resolveJoinRequest(admit, guestId),
                          onSelectGame: selectLobbyGame,
                          onSetLineup: setLobbyLineup,
                          onReady: readyLobby,
                          onCancelCountdown: cancelLobbyCountdown,
                        }}
                      />
        ) : (
        <>
                <header className="topbar">
                  <div className="topbar-brand" aria-hidden="true">
                    <span className="brand-emblem">
                      <span />
                      <span />
                      <span />
                      <span />
                    </span>
                     {t("karty")}<span className="brand-period">.</span>
                  </div>
                  <span className="topbar-round">
                     {t("R")}{String(currentGame === "pan" ? panRound : currentGame === "kierki" ? kierkiRound : currentGame === "memory" ? 1 : currentGame === "connect" ? 1 : currentGame === "kolko" ? 1 : currentGame === "warcaby" ? 1 : currentGame === "wilki" || currentGame === "kropki" || currentGame === "chinczyk" || currentGame === "kapitan" ? 1 : game.round).padStart(2, "0")}
                  </span>
                  <div className="topbar-actions">
                    <LobbyStatusButton
                      snapshot={lobby}
                      unread={
                        multiOpen
                          ? 0
                          : Math.max(0, (lobby?.chat.length ?? 0) - multiSeen)
                      }
                      onClick={openMulti}
                      className="icon-button multi-topbar-btn"
                    />
                    <button
                      ref={infoTriggerRef}
                      type="button"
                      className="icon-button"
                      aria-label={t("Panel stolika")}
                      aria-expanded={infoOpen}
                      onClick={() => setInfoOpen(true)}
                    >
                      <Info size={18} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={t("Wyjdź z gry")}
                      onClick={roundInProgress ? openExitConfirm : openStartPage}
                    >
                      <X size={18} />
                    </button>
                  </div>
                </header>
                <aside className="sidebar" aria-hidden="true">
          <button
            className="brand"
            aria-label={t("{name}, Twój stolik", { name: activeGame.name })}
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
          <div className="brand-subtitle">{t("DOBRZE ROZEGRANY CZAS")}</div>
          <nav className="sidebar-nav" aria-label={t("Menu główne")}>
            <button
              className="nav-item active"
              onClick={closeDialog}
              title={t("Twój stolik")}
            >
              <Spade size={19} strokeWidth={1.7} />
              <span>{t("Twój stolik")}</span>
              <span className="nav-active-dot" />
            </button>
            {currentGame === "tysiac" && (
              <>
            <button
              className="nav-item"
              onClick={() => setDialog("stats")}
              title={t("Statystyki")}
            >
              <ChartNoAxesColumnIncreasing size={19} strokeWidth={1.7} />
              <span>{t("Statystyki")}</span>
            </button>
            <button
              className="nav-item local-status"
              onClick={() => setDialog("difficulty")}
              title={t("Gra z komputerem — poziom {level}", {
                level: tr(AI_DIFFICULTY_LABELS[settings.difficulty]),
              })}
              aria-label={t("Gra z komputerem, poziom {level}. Zmień poziom", {
                level: tr(AI_DIFFICULTY_LABELS[settings.difficulty]),
              })}
            >
              <span className="local-ai" aria-hidden="true">
                <Bot size={19} strokeWidth={1.7} />
                <span className="difficulty-stars">
                  {aiDifficultyStars(settings.difficulty)}
                </span>
              </span>
              <span>{t("Gra z komputerem")}</span>
            </button>
            {isMultiplayer && (
              <div
                className={`nav-item nav-status ${mpConnected ? "mp-active" : ""}`}
                aria-live="polite"
              >
                {mpConnected ? (
                  <Wifi size={19} strokeWidth={1.7} />
                ) : (
                  <Loader2 size={19} strokeWidth={1.7} className="spin" />
                )}
                <span>{mpConnected ? t("Połączono przez Wi-Fi") : t("Łączenie…")}</span>
                {mpConnected && <span className="nav-active-dot" />}
              </div>
            )}
            <button
              className="nav-item"
              onClick={() => setDialog("rules")}
              title={t("Zasady gry")}
            >
              <BookOpen size={19} strokeWidth={1.7} />
              <span>{t("Zasady gry")}</span>
            </button>
              </>
            )}
            <button
              className="nav-item"
              onClick={() => setDialog("gameSelect")}
              title={t("Wybierz grę")}
            >
              <Layers size={19} strokeWidth={1.7} />
              <span>{t("Gry")}</span>
            </button>
            <div className="nav-divider" />
            <button
              className="nav-item new-game-nav"
              onClick={roundInProgress ? openExitConfirm : openStartPage}
              title={t("Wyjdź z gry")}
              aria-label={t("Wyjdź z gry")}
            >
               {t("X")} </button>
          </nav>
          <div className="sidebar-tagline">
            <div className="tagline-suits">
              <SuitIcon suit="spades" size={14} />
              <SuitIcon suit="hearts" size={14} />
              <SuitIcon suit="clubs" size={14} />
              <SuitIcon suit="diamonds" size={14} />
            </div>
            <p>
               {t("Dobra gra.")} <br />{t("W dobrym towarzystwie.")} </p>
            <span>{t("Mała przerwa. Wielka klasyka.")}</span>
          </div>
          <button
            className="sidebar-profile"
            onClick={() => setDialog("settings")}
            title={t("Ustawienia Twojego profilu")}
          >
            <Avatar player={0} small />
            <span>
              <strong>{t("Twój profil")}</strong>
              <small>{t("Gracz lokalny")}</small>
            </span>
            <Settings2 size={17} />
          </button>
        </aside>

        <main className="main-content game-stage">
          <header className="page-header">
            <div>
              <div className="eyebrow">{t(activeGame.eyebrow as MessageKey)}</div>
              <h1>{t(activeGame.headline as MessageKey)}</h1>
            </div>
            {currentGame === "tysiac" && roundOver && (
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
              <span className="table-eyebrow">{t("GRA PRZEZ WI-FI")}</span>
              <h2>{t("Czekam na gospodarza…")}</h2>
              <p>{t("Stolik pojawi się, gdy gospodarz wklei Twój kod odpowiedzi.")}</p>
            </div>
          ) : currentGame === "pan" ? (
            <PanTable
              key={panKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={openStartPage}
                            onProgressChange={setPanInProgress}
                            initialState={panConfig?.initialState}
                            initialHumanSeats={panConfig?.humanSeats}
                            link={
                              panMode && panState
                                ? {
                                    state: panState,
                                    localSeat: panMode.localSeat,
                                    humanSeats: mpViaLobby ? lobbyLinkHumanSeats : panHumanSeats,
                                    connected: panMode.connected,
                                    send: panSendAction,
                                  }
                                : undefined
                            }
                            onSnapshot={setPanSnapshot}
                            onRoundChange={setPanRound}
                          />
          ) : currentGame === "connect" ? (
            <ConnectTable
              key={connectKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={connectMode ? openStartPage : restartConnectGame}
              onMenu={openStartPage}
              onProgressChange={setConnectInProgress}
              initialState={connectConfig?.initialState}
              initialHumanSeats={connectConfig?.humanSeats}
              link={
                connectMode && connectState
                  ? {
                      state: connectState,
                      localSeat: connectMode.localSeat,
                      humanSeats: lobbyLinkHumanSeats,
                      connected: connectMode.connected,
                      send: connectSendAction,
                    }
                  : undefined
              }
              onSnapshot={setConnectSnapshot}
            />
          ) : currentGame === "kolko" ? (
            <KolkoTable
              key={kolkoKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={kolkoMode ? openStartPage : restartKolkoGame}
              onMenu={openStartPage}
              onProgressChange={setKolkoInProgress}
              initialState={kolkoConfig?.initialState}
              initialHumanSeats={kolkoConfig?.humanSeats}
              link={
                kolkoMode && kolkoState
                  ? {
                      state: kolkoState,
                      localSeat: kolkoMode.localSeat,
                      humanSeats: lobbyLinkHumanSeats,
                      connected: kolkoMode.connected,
                      send: kolkoSendAction,
                    }
                  : undefined
              }
              onSnapshot={setKolkoSnapshot}
            />
          ) : currentGame === "warcaby" ? (
            <WarcabyTable
              key={warcabyKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={warcabyMode ? openStartPage : restartWarcabyGame}
              onMenu={openStartPage}
              onProgressChange={setWarcabyInProgress}
              initialState={warcabyConfig?.initialState}
              initialHumanSeats={warcabyConfig?.humanSeats}
              link={
                warcabyMode && warcabyState
                  ? {
                      state: warcabyState,
                      localSeat: warcabyMode.localSeat,
                      humanSeats: lobbyLinkHumanSeats,
                      connected: warcabyMode.connected,
                      send: warcabySendAction,
                    }
                  : undefined
              }
              onSnapshot={setWarcabySnapshot}
            />
          ) : currentGame === "wilki" ? (
            <WilkiTable
              key={wilkiKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={wilkiMode ? openStartPage : restartWilkiGame}
              onMenu={openStartPage}
              onProgressChange={setWilkiInProgress}
              initialState={wilkiConfig?.initialState}
              initialHumanSeats={wilkiConfig?.humanSeats}
              link={
                wilkiMode && wilkiState
                  ? {
                      state: wilkiState,
                      localSeat: wilkiMode.localSeat,
                      humanSeats: lobbyLinkHumanSeats,
                      connected: wilkiMode.connected,
                      send: wilkiSendAction,
                    }
                  : undefined
              }
              onSnapshot={setWilkiSnapshot}
            />
          ) : currentGame === "kropki" ? (
            <KropkiTable
              key={kropkiKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={kropkiMode ? openStartPage : restartKropkiGame}
              onMenu={openStartPage}
              onProgressChange={setKropkiInProgress}
              initialState={kropkiConfig?.initialState}
              initialHumanSeats={kropkiConfig?.humanSeats}
              link={
                kropkiMode && kropkiState
                  ? {
                      state: kropkiState,
                      localSeat: kropkiMode.localSeat,
                      humanSeats: lobbyLinkHumanSeats,
                      connected: kropkiMode.connected,
                      send: kropkiSendAction,
                    }
                  : undefined
              }
              onSnapshot={setKropkiSnapshot}
            />
          ) : currentGame === "chinczyk" ? (
            <ChinczykTable
              key={chinczykKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={chinczykMode ? openStartPage : restartChinczykGame}
              onMenu={openStartPage}
              onProgressChange={setChinczykInProgress}
              initialState={chinczykConfig?.initialState}
              initialHumanSeats={chinczykConfig?.humanSeats}
              link={
                chinczykMode && chinczykState
                  ? {
                      state: chinczykState,
                      localSeat: chinczykMode.localSeat,
                      humanSeats: lobbyLinkHumanSeats,
                      connected: chinczykMode.connected,
                      role: chinczykMode.role,
                      send: chinczykSendAction,
                    }
                  : undefined
              }
              onSnapshot={setChinczykSnapshot}
            />
          ) : currentGame === "kapitan" ? (
            <KapitanTable
              key={kapitanKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={kapitanMode ? openStartPage : restartKapitanGame}
              onMenu={openStartPage}
              onProgressChange={setKapitanInProgress}
              initialState={kapitanConfig?.initialState}
              initialHumanSeats={kapitanConfig?.humanSeats}
              link={
                kapitanMode && kapitanState
                  ? {
                      state: kapitanState,
                      localSeat: kapitanMode.localSeat,
                      humanSeats: lobbyLinkHumanSeats,
                      connected: kapitanMode.connected,
                      role: kapitanMode.role,
                      send: kapitanSendAction,
                    }
                  : undefined
              }
              onSnapshot={setKapitanSnapshot}
            />
          ) : currentGame === "statki" ? (
            <StatkiTable
              key={statkiKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={statkiMode ? openStartPage : restartStatkiGame}
              onMenu={openStartPage}
              onProgressChange={setStatkiInProgress}
              initialState={statkiConfig?.initialState}
              initialHumanSeats={statkiConfig?.humanSeats}
              link={
                statkiMode && statkiState
                  ? {
                      state: statkiState,
                      localSeat: statkiMode.localSeat,
                      humanSeats: mpHumanSeats,
                      connected: statkiMode.connected,
                      send: statkiSendAction,
                    }
                  : undefined
              }
              onSnapshot={setStatkiSnapshot}
            />
          ) : currentGame === "memory" ? (
            <MemoryTable
              key={memoryKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={memoryMode ? openStartPage : restartMemoryGame}
              onMenu={openStartPage}
              onProgressChange={setMemoryInProgress}
              initialState={memoryConfig?.initialState}
              initialHumanSeats={memoryConfig?.humanSeats}
              link={
                memoryMode && memoryState
                  ? {
                      state: memoryState,
                      localSeat: memoryMode.localSeat,
                      humanSeats: lobbyLinkHumanSeats,
                      connected: memoryMode.connected,
                      send: memorySendAction,
                    }
                  : undefined
              }
              onSnapshot={setMemorySnapshot}
            />
          ) : currentGame === "kierki" ? (
            <KierkiTable
              key={kierkiKey}
              playerName={playerName}
              difficulty={settings.difficulty}
              speed={settings.speed}
              onNewGame={openStartPage}
              onProgressChange={setKierkiInProgress}
              initialState={kierkiConfig?.initialState}
              initialHumanSeats={kierkiConfig?.humanSeats}
              link={
                kierkiMode && kierkiState
                  ? {
                      state: kierkiState,
                      localSeat: kierkiMode.localSeat,
                      humanSeats: lobbyLinkHumanSeats,
                      connected: kierkiMode.connected,
                      send: kierkiSendAction,
                    }
                  : undefined
              }
              onSnapshot={setKierkiSnapshot}
              onRoundChange={setKierkiRound}
            />
          ) : (
            <>
          <div className="game-layout">
            <section className="play-column" aria-label={t("Stół do gry w tysiąca")}>
              <div className="section-heading">
                <h2>
                   {t("Twój stolik")}<span className="table-mode">{t("Klasyczny")}</span>
                </h2>
                <span className="round-number">
                   {t("Rozdanie")} {String(game.round).padStart(2, "0")}
                </span>
              </div>

              <TableLayout
                playerCount={3}
                humanSeat={humanPlayerId}
                opponents={[
                  {
                    seat: opponentIds[0] as 1 | 2 | 3,
                    name: game.playerNames[opponentIds[0]],
                    cards:
                      game.hands[opponentIds[0]].length +
                      exchangeIncoming(opponentIds[0]),
                    recipient:
                      canExchange && exchangeIncoming(opponentIds[0]) > 0,
                    recipientArrow: "right" as const,
                    onSelect:
                      canExchange && selectedCards.length > 0
                        ? () => selectExchangeRecipient(opponentIds[0])
                        : undefined,
                    type: lobbyLinkHumanSeats.includes(opponentIds[0]) ? "remote" : ("ai" as const),
                    difficulty:
                      game.aiLevels?.[opponentIds[0]] ??
                      (settings.difficulty === "random" ? "hard" : settings.difficulty),
                    active:
                      game.turn === opponentIds[0] &&
                      !["roundEnd", "gameOver", "trickEnd"].includes(game.phase),
                    status:
                      game.phase === "bidding"
                        ? game.passed[opponentIds[0]]
                          ? "pass"
                          : game.bidder === opponentIds[0]
                          ? "bid"
                          : game.turn === opponentIds[0]
                          ? "playing"
                          : null
                        : game.turn === opponentIds[0] && game.phase === "playing"
                        ? "thinking"
                        : null,
                    avatar: getAvatarForPlayer(game.playerNames[opponentIds[0]]),
                    extra: null,
                    variant: "standard" as const,
                  },
                  {
                    seat: opponentIds[1] as 1 | 2 | 3,
                    name: game.playerNames[opponentIds[1]],
                    cards:
                      game.hands[opponentIds[1]].length +
                      exchangeIncoming(opponentIds[1]),
                    recipient:
                      canExchange && exchangeIncoming(opponentIds[1]) > 0,
                    recipientArrow: "left" as const,
                    onSelect:
                      canExchange && selectedCards.length > 0
                        ? () => selectExchangeRecipient(opponentIds[1])
                        : undefined,
                    type: lobbyLinkHumanSeats.includes(opponentIds[1]) ? "remote" : ("ai" as const),
                    difficulty:
                      game.aiLevels?.[opponentIds[1]] ??
                      (settings.difficulty === "random" ? "hard" : settings.difficulty),
                    active:
                      game.turn === opponentIds[1] &&
                      !["roundEnd", "gameOver", "trickEnd"].includes(game.phase),
                    status:
                      game.phase === "bidding"
                        ? game.passed[opponentIds[1]]
                          ? "pass"
                          : game.bidder === opponentIds[1]
                          ? "bid"
                          : game.turn === opponentIds[1]
                          ? "playing"
                          : null
                        : game.turn === opponentIds[1] && game.phase === "playing"
                        ? "thinking"
                        : null,
                    avatar: getAvatarForPlayer(game.playerNames[opponentIds[1]]),
                    extra: null,
                    variant: "standard" as const,
                  },
                ]}
                status={
                  <>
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
                          <strong>{MELD_POINTS[game.trump]}</strong>
                        </span>
                      ) : (
                        <span>{t("Brak atu")}</span>
                      )}
                    </div>
                    {(game.phase === "contract" ||
                      game.phase === "playing" ||
                      game.phase === "trickEnd") && (
                      <div className="table-round-target" aria-live="polite">
                        <span className="table-target-label">{t("Do ugrania:")}</span>{" "}
                        <strong>{game.bid}</strong>
                      </div>
                    )}
                  </>
                }
                center={
                  <>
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
                              ? t("CZAS NA LICYTACJĘ")
                              : t("OTO KARTY Z MUSIKA")}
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
                             {t("Musik")} <i />  {t("3 karty")} </span>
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
                                ? t("Podziel się kartami.")
                                : t("Mała wymiana kart.")
                              : t("Słowo przy stoliku.")}
                          </h3>
                          <p>
                            {game.phase === "exchange"
                              ? humanTurn
                                ? t("Wybrano {selected} z 2 kart ({hint})", {
            selected: selectedCards.length,
            hint:
              selectedCards.length === 2
                ? t("po jednej dla każdego przeciwnika")
                : t("wybierz drugą kartę"),
          })
                                : t("{name} wybiera karty dla Was.", {
                                    name: game.playerNames[game.bidder],
                                  })
                              : t("Kontrakt: co najmniej {bid} punktów", { bid: game.bid })}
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
                                    ? t("Twój ruch otwiera lewę")
                                    : t("{name} rozpoczyna lewę", {
            name: game.playerNames[game.turn],
          })}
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
                              : t("{who} za {bid}", {
                                  who:
                                    game.bidder === 0
                                      ? t("Grasz")
                                      : t("{name} gra", {
                                          name: game.playerNames[game.bidder],
                                        }),
                                  bid: game.bid,
                                })}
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
                              ? t("Dobra partia.")
                              : t("Dobre rozdanie.")}
                          </h3>
                          <button onClick={() => setDialog("round")}>
                             {t("Zobacz wyniki")} <ArrowRight size={14} />
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </>
                }
                hand={
                  <div
                    className={`human-hand ${game.hands[humanPlayerId].length > 8 ? "hand-large" : ""}`}
                    aria-label={t("Twoje karty")}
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
                            game.phase === "exchange" && selected
                              ? (() => {
                                  const selectedIndex = selectedCards.indexOf(
                                    card.id,
                                  );
                                  const target =
                                    selectedIndex >= 0
                                      ? exchangeTargets[selectedIndex]
                                      : undefined;
                                  if (target === undefined) {
                                    return selectedCardId === card.id
                                      ? game.playerNames[selectedCards.indexOf(card.id) + 1]
                                      : t("wybrano kartę");
                                  }
                                  return game.playerNames[target];
                                })()
                              : undefined
                          }
                          onClick={() => onCardClick(card.id)}
                        />
                      );
                    })}
                  </div>
                }
                humanSeatNode={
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
                      <span className="human-dealer" title={t("Rozdający")}>
                         {t("R")} </span>
                    )}
                    <span className="human-seat-divider" />
                    <span className="human-status">
                      {humanTurn && !roundOver && game.phase !== "trickEnd"
                        ? t("Twój ruch")
                        : roundOver
                        ? t("{points} pkt w rozdaniu", {
                            points: game.roundPoints[humanPlayerId],
                          })
                        : game.passed[humanPlayerId] && game.phase === "bidding"
                        ? t("Pas")
                        : game.bidder === humanPlayerId && game.phase !== "bidding"
                        ? t("Grasz za {bid}", { bid: game.bid })
                        : t("Dobrego rozdania")}
                    </span>
                    <span className="seat-score" title={t("Wynik ogólny")}>
                      {game.scores[humanPlayerId]}
                    </span>
                    {game.roundPoints[humanPlayerId] > 0 && (
                      <span
                        className="seat-round-points"
                        title={t("Punkty w tym rozdaniu")}
                      >
                        +{game.roundPoints[humanPlayerId]}
                      </span>
                    )}
                  </div>
                }
                tableClassName="tysiac-table"
                            >
                                <div className="action-buttons">
                  {canBomb && (
                    <button
                      className="button button-outline bomb-button"
                      title={t("Zrezygnuj z rozdania przed pierwszym ruchem")}
                      aria-label={t("Bomba")}
                      onClick={() => setDialog("bomb")}
                    >
                      <Bomb size={17} aria-hidden="true" />
                      <span className="bomb-button-label">{t("Bomba")}</span>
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
                         {t("Pas")} </button>
                      <button
                        className="button button-gold bid-button"
                        disabled={bidValue > maxBid(game.hands[0])}
                        onClick={() =>
                          act({ type: "BID", player: 0, amount: bidValue })
                        }
                      >
                         {t("Licytuj")} {bidValue}
                        <ArrowRight size={16} />
                      </button>
                    </>
                  )}
                  {humanTurn && game.phase === "talon" && (
                    <button
                      className="button button-gold"
                      onClick={() => act({ type: "TAKE_TALON", player: 0 })}
                    >
                       {t("Zabierz musik")} <ArrowRight size={16} />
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
                        disabled={
                          selectedCards.length !== 2 ||
                          new Set(resolvedExchangeTargets(selectedCards))
                            .size !== 2
                        }
                        onClick={() =>
                          act({
                            type: "EXCHANGE",
                            player: humanPlayerId,
                            cards: selectedCards,
                            recipients: resolvedExchangeTargets(selectedCards),
                          })
                        }
                      >
                         {t("Przekaż karty")} <ArrowRight size={16} />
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
                         {t("Gram za")} {bidValue}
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
                      <span>{t("Ostatnia lewa")}</span>
                    </button>
                  )}
                  {!humanTurn &&
                    !roundOver &&
                    !["playing", "trickEnd"].includes(game.phase) && (
                      <span
                        className="thinking-dots"
                        aria-label={t("Przeciwnik myśli")}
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
                        ? t("Zagraj ponownie")
                        : t("Następne rozdanie")}
                      <ArrowRight size={16} />
                    </button>
                  )}
                </div>
                              </TableLayout>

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
                    ? t("Twój stolik zapisuje się automatycznie")
                    : t("Zapis niedostępny w tej przeglądarce")}
                </span>
                <span>{t("Bez pośpiechu. Po prostu dobra gra.")}</span>
              </footer>
            </section>

            <aside className="game-aside" aria-label={t("Wyniki i przebieg gry")}>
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
                  {sortedPlayers.map((player, index) => {
                    const trophy = trophyRank(tysiacRanks[index]);
                    return (
                    <div
                      className={`score-row ${player === 0 ? "your-score" : ""}`}
                      key={player}
                    >
                      <span
                        className={`score-position ${trophy !== null ? "trophy-slot" : ""}`}
                      >
                        {trophy !== null ? (
                          <TrophyIcon rank={trophy} />
                        ) : (
                          String(index + 1).padStart(2, "0")
                        )}
                      </span>
                      <Avatar
                        player={player}
                        small
                        avatar={player === 0 ? undefined : getAvatarForPlayer(game.playerNames[player])}
                      />
                      <div className="score-name">
                        <strong>
                          {game.playerNames[player]}
                          {player === (isHost ? 0 : mpPlayerId) && <span>  {t("to Ty")}</span>}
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
                    );
                  })}
                </div>
                <div className="score-goal">
                  <Flag size={13} />
                  <span>
                     {t("Pierwszy do")} <strong>1000</strong>  {t("wygrywa.")} </span>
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
                       {t("Przebieg gry")} <ChevronDown size={13} className="activity-chevron" />
                    </button>
                  </h2>
                  <button
                    className="bare-icon"
                    onClick={() => setDialog("history")}
                    title={t("Pełna historia gry")}
                    aria-label={t("Pełna historia gry")}
                  >
                    <History size={16} />
                  </button>
                </div>
                {activityOpen && (
                  <>
                <div className="activity-label">
                  <span />
                   {t("ROZDANIE")} {String(game.round).padStart(2, "0")}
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
                        <p>{tr(event.text)}</p>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
                <button
                  className="text-link history-link"
                  onClick={() => setDialog("history")}
                >
                   {t("Cała historia")} <ChevronRight size={13} />
                </button>
                  </>
                )}
              </section>

              <section className="table-tip">
                <div className="tip-illustration" aria-hidden="true">
                  <span>
                    <b>{t("K")}</b>
                    <SuitIcon suit="hearts" size={16} />
                  </span>
                  <span>
                    <b>{t("Q")}</b>
                    <SuitIcon suit="hearts" size={16} />
                  </span>
                  <i>+100</i>
                </div>
                <span className="eyebrow">{t("MAŁA PODPOWIEDŹ")}</span>
                <h3>{t("Zgrana para ma moc.")}</h3>
                <p>
                   {t("Król i dama w jednym kolorze to meldunek. Ten w kierach jest wart aż 100 punktów.")} </p>
                <button
                  className="text-link"
                  onClick={() => setDialog("rules")}
                >
                   {t("Poznaj meldunki")} <ArrowUpRight size={13} />
                </button>
              </section>
            </aside>
          </div>
          <div className="mobile-settings">
            <span>
              <UsersRound size={13} />
              {game.playerNames.join(", ")}{t(". Dobry skład.")} </span>
            <button onClick={() => setDialog("settings")}>
              <Settings2 size={15} />
               {t("Ustawienia")} </button>
          </div>
            </>
          )}
        </main>
                {infoOpen && (
                  <InfoSheet
                    open={infoOpen}
                    onClose={() => setInfoOpen(false)}
                    triggerRef={infoTriggerRef}
                    summary={t(activeGame.rulesSummary as MessageKey)}
                    players={
                      currentGame === "pan" && panSnapshot
                        ? panSnapshot.players.map((player) => ({
                            name: player.name,
                            detail: t("{count} {noun}", {
                              count: player.cards,
                              noun:
                                player.cards === 1
                                  ? t("karta")
                                  : t("kart"),
                            }),
                            value:
                              player.letters > 0
                                ? panLettersLabel(player.letters)
                                : "—",
                            isHuman: player.isHuman,
                          }))
                        : currentGame === "kierki" && kierkiSnapshot
                          ? kierkiSnapshot.players.map((player) => ({
                              name: player.name,
                              detail: t("{count} {noun} · +{points} w rozdaniu", {
                                count: player.cards,
                                noun:
                                  player.cards === 1
                                    ? t("karta")
                                    : t("kart"),
                                points: player.roundPoints,
                              }),
                              value: t("{score} pkt", { score: player.score }),
                              isHuman: player.isHuman,
                            }))
                        : currentGame === "connect" && connectSnapshot
                          ? connectSnapshot.players.map((player) => ({
                              name: player.name,
                              detail:
                                player.color === "yellow"
                                  ? t("żółte żetony")
                                  : t("czerwone żetony"),
                              value: `${player.tokens}`,
                              isHuman: player.isHuman,
                            }))
                        : currentGame === "kolko" && kolkoSnapshot
                          ? kolkoSnapshot.players.map((player) => ({
                              name: player.name,
                              detail: t("znak {mark} · {wins} {word}", {
                                mark: player.mark,
                                wins: player.wins,
                                word:
                                  player.wins === 1
                                    ? t("wygrana")
                                    : t("wygranych"),
                              }),
                              value: `${player.wins}`,
                              isHuman: player.isHuman,
                            }))
                        : currentGame === "warcaby" && warcabySnapshot
                          ? warcabySnapshot.players.map((player) => ({
                              name: player.name,
                              detail: t(
                                "{color} · {pieces} bierek · {kings} {kingWord}",
                                {
                                  color:
                                    player.color === "white"
                                      ? t("białe")
                                      : t("czarne"),
                                  pieces: player.pieces,
                                  kings: player.kings,
                                  kingWord:
                                    player.kings === 1
                                      ? t("damka")
                                      : t("damek"),
                                },
                              ),
                              value: `${player.pieces}`,
                              isHuman: player.isHuman,
                            }))
                        : currentGame === "wilki" && wilkiSnapshot
                          ? wilkiSnapshot.players.map((player) => ({
                              name: player.name,
                              detail: t("{role} · {pieces} {pieceWord}", {
                                role: tr(wilkiRoleLabel(player.role)),
                                pieces: player.pieces,
                                pieceWord:
                                  player.pieces === 1
                                    ? t("bierka")
                                    : t("bierek"),
                              }),
                              value: `${player.pieces}`,
                              isHuman: player.isHuman,
                            }))
                        : currentGame === "kropki" && kropkiSnapshot
                          ? kropkiSnapshot.players.map((player) => ({
                              name: player.name,
                              detail: t("{color} · {count} {dotWord}", {
                                color: tr(kropkiColorLabel(player.color)),
                                count: player.captured,
                                dotWord:
                                  player.captured === 1
                                    ? t("otoczona kropka")
                                    : t("otoczonych kropek"),
                              }),
                              value: `${player.captured}`,
                              isHuman: player.isHuman,
                            }))
                        : currentGame === "chinczyk" && chinczykSnapshot
                          ? chinczykSnapshot.players.map((player) => ({
                              name: player.name,
                              detail: `${tr(chinczykColorLabel(player.color))} · ${t("Dom")} ${player.home}/4${
                                player.active ? "" : t(" · poddany")
                              }`,
                              value: `${player.home}`,
                              isHuman: player.isHuman,
                            }))
                        : currentGame === "kapitan" && kapitanSnapshot
                          ? kapitanSnapshot.players.map((player) => ({
                              name: player.name,
                              detail: t("Ładunek: {points} pkt", {
                                points: player.total,
                              }),
                              value: `${player.total}`,
                              isHuman: player.isHuman,
                            }))
                        : currentGame === "statki" && statkiSnapshot
                          ? statkiSnapshot.players.map((player) => ({
                              name: player.name,
                              detail: t("{ships} statków · {hits} trafień", {
                                ships: player.shipsLeft,
                                hits: player.hits,
                              }),
                              value: `${player.hits}`,
                              isHuman: player.isHuman,
                            }))
                        : currentGame === "memory" && memorySnapshot
                          ? memorySnapshot.players.map((player) => ({
                              name: player.name,
                              detail:
                                memorySnapshot.players.length === 1
                                  ? t("Próby: {attempts}", {
                                      attempts: player.attempts,
                                    })
                                  : player.pairs === 1
                                    ? t("1 para")
                                    : t("{pairs} par", { pairs: player.pairs }),
                              value: `${player.pairs}`,
                              isHuman: player.isHuman,
                            }))
                        : sortedPlayers.map((player) => ({
                            name: game.playerNames[player],
                            detail: t("{score} pkt", { score: game.scores[player] }),
                            value: `${game.scores[player]}`,
                            isHuman: player === humanPlayerId,
                          }))
                    }
                    events={
                      currentGame === "pan" && panSnapshot
                        ? panSnapshot.events
                        : currentGame === "kierki" && kierkiSnapshot
                          ? kierkiSnapshot.events
                          : currentGame === "memory" && memorySnapshot
                            ? memorySnapshot.events
                            : currentGame === "connect" && connectSnapshot
                              ? connectSnapshot.events
                              : currentGame === "kolko" && kolkoSnapshot
                                ? kolkoSnapshot.events
                                : currentGame === "warcaby" && warcabySnapshot
                                  ? warcabySnapshot.events
                                  : currentGame === "wilki" && wilkiSnapshot
                                    ? wilkiSnapshot.events
                                  : currentGame === "kropki" && kropkiSnapshot
                                    ? kropkiSnapshot.events
                                  : currentGame === "chinczyk" && chinczykSnapshot
                                    ? chinczykSnapshot.events
                                  : currentGame === "kapitan" && kapitanSnapshot
                                    ? kapitanSnapshot.events
                                  : currentGame === "statki" && statkiSnapshot
                                    ? statkiSnapshot.events
                                    : recentEvents.map((event) => ({ text: event.text }))
                    }
                    onRules={() => {
                      setInfoOpen(false);
                      setDialog("rules");
                    }}
                    onSettings={() => {
                      setInfoOpen(false);
                      setDialog("settings");
                    }}
                    onNewGame={() => {
                      setInfoOpen(false);
                      if (roundInProgress) openExitConfirm();
                      else openStartPage();
                    }}
                    onExit={() => {
                      setInfoOpen(false);
                      exitToLobby();
                    }}
                  />
                )}
                </>
                )}

        <AnimatePresence>
          <Dialogs
            key={dialog ?? "closed"}
            kind={
                          currentGame === "pan" &&
                          dialog !== null &&
                          ["gameSelect"].includes(dialog)
                            ? null
                            : dialog
                        }
            game={game}
            stats={stats}
            settings={settings}
            onClose={closeDialog}
            onSettings={setSettings}
            onRequestNewGame={openStartPage}
            onExitGame={exitToLobby}
            mpRoomCode={mpRoomCode}
            mpPeerError={mpPeerError}
            onHostCreatePeer={handleHostCreatePeer}
            onJoinPeer={handleJoinPeer}
            onCopyRoomCode={(code) => {
              void navigator.clipboard?.writeText(code).catch(() => undefined);
            }}
            panLinkKind={panMode?.kind ?? "peer"}
            onPanHostCreateManual={panHostCreateManual}
            onPanJoinManual={panJoinManual}
            panRole={panMode?.role ?? null}
            panConnected={panMode?.connected ?? false}
            panError={panError}
            panHostCode={panHostCode}
            panGuestAnswer={panGuestAnswer}
            panPlayerNames={panState?.playerNames ?? []}
            panJoinPrefill={panJoinPrefill}
            onPanHostCreate={panHostCreate}
            onPanJoin={panJoin}
            onPanSignalResponse={panSignalResponse}
            onPanLeave={panLeave}
            onPanCopy={panCopy}
                        onNextRound={nextRound}
            onBomb={bomb}
            gameDifficulty={game.aiDifficulty ?? "hard"}
            gameLevels={game.aiLevels}
            currentGameId={currentGame}
            onSelectGame={chooseGame}
            gameInProgress={roundInProgress}
            switchBlocked={
              isMultiplayer ||
              panMode !== null ||
              kierkiMode !== null ||
              memoryMode !== null ||
              connectMode !== null ||
              kolkoMode !== null ||
              warcabyMode !== null ||
              wilkiMode !== null ||
              kropkiMode !== null ||
              chinczykMode !== null ||
              kapitanMode !== null
            }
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
            mpJoinPrefill={joinCodePrefill}
            wifiRole={wifiRole}
            wifiJoinName={pendingJoinName}
            onWifiJoinConfirm={() => {
              if (lobbyRef.current) {
                resolveJoinRequest(true);
              } else if (currentGame === "pan") {
                panLinkRef.current?.confirmGuestJoin?.();
              } else {
                transportRef.current?.confirmGuestJoin?.();
              }
              // Host wpuścił gościa — okno Wi-Fi znika, odsłania stół.
              closeWifiDialogs();
              if (pendingJoinQueueRef.current.length > 0) presentJoinRequest();
            }}
            onWifiJoinReject={() => {
              if (lobbyRef.current) {
                resolveJoinRequest(false);
              } else if (currentGame === "pan") {
                panLinkRef.current?.rejectGuestJoin?.();
              } else {
                transportRef.current?.rejectGuestJoin?.();
              }
              if (pendingJoinQueueRef.current.length > 0) {
                presentJoinRequest();
                return;
              }
              setPendingJoinName(null);
              setDialog((d) =>
                d === "wifiJoinConfirm"
                  ? currentGame === "pan"
                    ? "panWifi"
                    : "multiplayer"
                  : d,
              );
            }}
          />
        </AnimatePresence>
      </div>
      </ModalEyebrowContext.Provider>
      </CardBackStyleContext.Provider>
      </LanguageProvider>
    </MotionConfig>
  );
}





