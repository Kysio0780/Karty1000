import { useState, useEffect, useRef } from "react";
import QRCode from "qrcode";
import { compressSignal, decompressSignal } from "../network/transport";
import {
  ArrowRight,
  ArrowUpRight,
  Bomb,
  Check,
  Crown,
  RotateCcw,
  Ruler,
  Volume2,
  Zap,
  Trophy,
  Wifi,
  Copy,
  UserPlus,
  Server,
  Loader2,
  Camera,
  Scan,
} from "lucide-react";
import {
  AI_DIFFICULTY_LABELS,
  AI_DIFFICULTY_LEVELS,
  aiDifficultyStars,
  CARD_POINTS,
  MELD_POINTS,
  RANK_NAMES,
  SUIT_NAMES,
  type AIDifficulty,
  type Difficulty,
  type GameState,
  type Rank,
  type Suit,
} from "../game";
import type { Settings, Stats } from "../storage";
import {
  GAMES,
  type GameId,
} from "../games/registry";
import { type NewGameMode } from "../games/boot";
import { isValidRoomCode, normalizeRoomCode } from "../network/roomCode";
import Modal from "./Modal";
import SuitIcon from "./SuitIcon";
import { PlayingCard } from "./Cards";

// Opisy stopni AI w dialogu nowej gry — osobne dla Pana (heurystyka inna niŜ w Tysiącu).
const TYSIAC_LEVEL_COPY: Record<AIDifficulty, string> = {
  easy: "Częste pomyłki: szum w licytacji, karta w ciemno, bomba prawie nigdy.",
  medium: "Ta sama heurystyka z lekkim szumem decyzji. Bez pamięci kart.",
  hard: "Wzorcowa gra stolika — bez taryfy ulgowej.",
  master: "Ostrzejsza licytacja, pamięć kart, chłodna decyzja o bombie.",
};
const MAKAO_LEVEL_COPY: Record<AIDifficulty, string> = {
  easy: "Losowe legalne zagranie — czasem zapomni o karze doboru.",
  medium: "Preferuje karty funkcyjne, ale bez planu na kilka ruchów.",
  hard: "Najpierw kary i czwórki, potem dopasowanie koloru i rangi.",
  master: "Ostra gra: kumuluje kary, żąda rangi i szybko wychodzi z kart.",
};
const PAN_LEVEL_COPY: Record<AIDifficulty, string> = {
  easy: "Losowe legalne wyłożenia — rywale często zostają z kartami.",
  medium: "Najniższa legalna karta z lekkim szumem decyzji.",
  hard: "Czwórki i trzy 9, świadome branie, gdy wierzch to K lub A.",
  master: "Najostrzejsza gra: wychodzi z kart bez litery.",
};

export type DialogKind =
  | "rules"
  | "stats"
  | "settings"
  | "difficulty"
  | "gameSelect"
  | "newGame"
  | "history"
  | "round"
  | "lastTrick"
  | "bomb"
  | "multiplayer"
  | "panWifi"
  | "exitConfirm"
  | null;

export default function Dialogs({
  kind,
  game,
  stats,
  settings,
  onClose,
  onSettings,
  onNewGame,
  onRequestNewGame,
  onExitGame,
  onNextRound,
  onBomb,
  playerName = "",
  gameDifficulty,
  gameLevels,
  // Multiplayer
  isMultiplayer = false,
  isHost = false,
  mpConnected = false,
  mpError = "",
  mpPendingSignal = null,
  mpPlayerNames = [],
  mpPlayerId = 1,
  mpHumanCount = 2,
  setMpHumanCount,
  onHostCreate,
  onJoin,
  onCopyOffer,
  onCopyAnswer,
  onSignalResponse,
  onLeaveMultiplayer,
  currentGameId = "tysiac",
  onSelectGame,
  gameInProgress = false,
  switchBlocked = false,
  gameName,
  onRequestMultiplayer,
  mpRoomCode = "",
  mpPeerError = "",
  onHostCreatePeer,
  onJoinPeer,
  onCopyRoomCode,
  panLinkKind = "peer",
  onPanHostCreateManual,
  onPanJoinManual,
  panRole = null,
  panConnected = false,
  panError = "",
  panHostCode = "",
  panGuestAnswer = "",
  panPlayerNames = [],
  onPanHostCreate,
  onPanJoin,
  onPanSignalResponse,
  onPanLeave,
  onPanCopy,
  wifiGame = "pan",
  makaoPlayerCount = 3,
  onMakaoPlayerCount,
  makaoSeatTypes = [],
  onMakaoSeatType,
  makaoSeatLevels = [],
  onMakaoSeatLevel,
}: {
  kind: DialogKind;
  game: GameState;
  stats: Stats;
  settings: Settings;
  onClose: () => void;
  onSettings: (settings: Settings) => void;
  onNewGame: (playerName?: string) => void;
  onRequestNewGame: () => void;
  /** Potwierdzone wyjście z partii: koniec partii + powrót na stronę startową. */
  onExitGame: () => void;
  onNextRound: () => void;
  onBomb: () => void;
  playerName?: string;
  gameDifficulty?: Difficulty;
  gameLevels?: AIDifficulty[];
  // Wybór gry (menu startowe)
  currentGameId?: GameId;
  onSelectGame?: (id: GameId) => void;
  gameInProgress?: boolean;
  switchBlocked?: boolean;
  gameName?: string;
  // Nowa gra: tryb AI / Przez Wi-Fi
  onRequestMultiplayer?: () => void;
  // Tysiąc przez kod pokoju (PeerJS)
  mpRoomCode?: string;
  mpPeerError?: string;
  onHostCreatePeer?: (playerName: string) => void;
  onJoinPeer?: (playerName: string, code: string) => void;
  onCopyRoomCode?: (code: string) => void;
  // Pan: kod pokoju albo ręczne kody SDP
  panLinkKind?: "peer" | "manual";
  onPanHostCreateManual?: (playerName: string) => void;
  onPanJoinManual?: (playerName: string, code: string) => void;
  // „Przez Wi-Fi” w Panie (codeshare: kod stołu + kod odpowiedzi)
  panRole?: "host" | "guest" | null;
  panConnected?: boolean;
  panError?: string;
  panHostCode?: string;
  panGuestAnswer?: string;
  panPlayerNames?: string[];
  onPanHostCreate?: (playerName: string) => void;
  onPanJoin?: (playerName: string, code: string) => void;
  onPanSignalResponse?: (answerCode: string) => void;
  onPanLeave?: () => void;
  onPanCopy?: (text: string) => void;
  /** Która gra korzysta z dialogu „Przez Wi-Fi" (etykiety). */
  wifiGame?: "pan" | "makao";
  // Makao: liczba miejsc i typ każdego przeciwnika (AI / Wi-Fi).
  makaoPlayerCount?: number;
  onMakaoPlayerCount?: (count: number) => void;
  makaoSeatTypes?: ("ai" | "remote")[];
  onMakaoSeatType?: (seatIndex: number, type: "ai" | "remote") => void;
  makaoSeatLevels?: (AIDifficulty | null)[];
  onMakaoSeatLevel?: (seatIndex: number, level: AIDifficulty) => void;
  // Multiplayer
  isMultiplayer?: boolean;
  isHost?: boolean;
  mpConnected?: boolean;
  mpError?: string;
  mpPendingSignal?: {
    type: "offer" | "answer";
    sdp: string;
    playerName: string;
  } | null;
  mpPlayerNames?: string[];
  mpPlayerId?: 0 | 1 | 2;
  onHostCreate?: (playerName: string) => void;
  onJoin?: (playerName: string, offerCode: string) => void;
  onCopyOffer?: () => void;
  onCopyAnswer?: () => void;
  onSignalResponse?: (answerCode: string) => void;
  onLeaveMultiplayer?: () => void;
  mpHumanCount?: number;
  setMpHumanCount?: (count: number) => void;
}) {
  const [rulesTab, setRulesTab] = useState<"game" | "points">("game");
  const [nameInput, setNameInput] = useState(playerName);
  const [nameError, setNameError] = useState(false);
  // Wybór gry: kafelek czeka na potwierdzenie porzucenia rozdania.
  const [pendingGame, setPendingGame] = useState<GameId | null>(null);
  // Tryb nowej gry: AI (stopnie) albo „Przez Wi-Fi” (salonik kodami).
  const [newGameMode, setNewGameMode] = useState<NewGameMode>("ai");
  // „Ręczne połączenie (zaawansowane)" — fallback na kody SDP.
  const [mpAdvanced, setMpAdvanced] = useState(false);
  const [panAdvanced, setPanAdvanced] = useState(false);
  // QR z kodem pokoju (Tysiąc i Pan) + limit czasu łączenia.
  const [mpRoomQr, setMpRoomQr] = useState<string | null>(null);
  const [panRoomQr, setPanRoomQr] = useState<string | null>(null);
  const [connectTimeout, setConnectTimeout] = useState(false);
  const peerQrInputRef = useRef<HTMLInputElement>(null);

  // Kod pokoju → QR do zeskanowania przez drugiego gracza.
  useEffect(() => {
    if (!mpRoomCode) {
      setMpRoomQr(null);
      return;
    }
    QRCode.toDataURL(mpRoomCode, { width: 180, margin: 2 })
      .then(setMpRoomQr)
      .catch(() => setMpRoomQr(null));
  }, [mpRoomCode]);

  useEffect(() => {
    const code = panLinkKind === "peer" && panRole === "host" ? panHostCode : "";
    if (!code) {
      setPanRoomQr(null);
      return;
    }
    QRCode.toDataURL(code, { width: 180, margin: 2 })
      .then(setPanRoomQr)
      .catch(() => setPanRoomQr(null));
  }, [panHostCode, panLinkKind, panRole]);

  // Łączenie dłuższe niż 60 s: podpowiedź, że kod może być zły.
  useEffect(() => {
    const waiting =
      (isMultiplayer && !mpConnected) || (panRole !== null && !panConnected);
    if (!waiting) {
      setConnectTimeout(false);
      return;
    }
    const timer = window.setTimeout(() => setConnectTimeout(true), 60000);
    return () => window.clearTimeout(timer);
  }, [isMultiplayer, mpConnected, panRole, panConnected]);

  // Skan QR z pliku → kod pokoju (6 znaków).
  const handlePeerQrFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const image = new Image();
        image.src = reader.result as string;
        await image.decode();
        const detector = new (window as any).BarcodeDetector({
          formats: ["qr_code"],
        });
        const codes = await detector.detect(image);
        if (codes.length > 0) {
          setMpJoinCode(normalizeRoomCode(codes[0].rawValue));
          setPanJoinInput(normalizeRoomCode(codes[0].rawValue));
        }
      } catch {
        /* brak BarcodeDetector — kod można wpisać ręcznie */
      }
    };
    reader.readAsDataURL(file);
  };
  // Pan „Przez Wi-Fi”: wybór rola host/gość + wklejany kod.
  const [panMode, setPanMode] = useState<"host" | "join">("host");
  const [panNameInput, setPanNameInput] = useState("");
  const [panJoinInput, setPanJoinInput] = useState("");
  const [panAnswerInput, setPanAnswerInput] = useState("");
  // Multiplayer hooks (must be unconditional per React hooks rules)
  const [mpMode, setMpMode] = useState<"host" | "join" | "connected">(
    isMultiplayer ? "connected" : "host"
  );
  const [mpPlayerName, setMpPlayerName] = useState("");
  const [mpJoinCode, setMpJoinCode] = useState("");
  const [mpAnswerCode, setMpAnswerCode] = useState("");
  // QR codes for offer/answer
  const [mpOfferQr, setMpOfferQr] = useState<string | null>(null);
  const [mpAnswerQr, setMpAnswerQr] = useState<string | null>(null);
  // QR scanner ref
  const qrFileInputRef = useRef<HTMLInputElement>(null);

  // Handle QR code from file input
  const handleQrFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const image = new Image();
        image.src = reader.result as string;
        await image.decode();
        const barcodeDetector = new (window as any).BarcodeDetector({ formats: ["qr_code"] });
        const barcodes = await barcodeDetector.detect(image);
        if (barcodes.length > 0) {
          const payload = barcodes[0].rawValue;
          const decompressed = decompressSignal(payload);
          if (decompressed) {
            setMpJoinCode(JSON.stringify(decompressed));
          } else {
            // Fallback: assume it's raw JSON
            setMpJoinCode(payload);
          }
        }
      } catch {
        // Silently fail, user can still paste manually
      }
    };
    reader.readAsDataURL(file);
  };

  // Handle QR code from camera
  const handleCameraScan = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      const video = document.createElement("video");
      video.srcObject = stream;
      video.setAttribute("playsinline", "true");
      await video.play();

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      const barcodeDetector = new (window as any).BarcodeDetector({ formats: ["qr_code"] });

      const scanFrame = async (): Promise<string | null> => {
        if (video.readyState !== video.HAVE_ENOUGH_DATA) {
          return new Promise((resolve) => requestAnimationFrame(() => resolve(scanFrame())));
        }
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx!.drawImage(video, 0, 0);
        const barcodes = await barcodeDetector.detect(canvas);
        if (barcodes.length > 0) {
          stream.getTracks().forEach((t) => t.stop());
          return barcodes[0].rawValue;
        }
        return new Promise((resolve) => requestAnimationFrame(() => resolve(scanFrame())));
      };

      const payload = await scanFrame();
      if (payload) {
        const decompressed = decompressSignal(payload);
        if (decompressed) {
          setMpJoinCode(JSON.stringify(decompressed));
        } else {
          setMpJoinCode(payload);
        }
      }
    } catch {
      // Camera not available or permission denied, user can use file upload
    }
  };

  // Generate QR codes when pending signal changes
  useEffect(() => {
    if (isHost && mpPendingSignal?.type === "offer") {
      QRCode.toDataURL(compressSignal(mpPendingSignal), { width: 200, margin: 2 })
        .then(setMpOfferQr)
        .catch(() => setMpOfferQr(null));
    } else if (isHost) {
      setMpOfferQr(null);
    }
    return () => setMpOfferQr(null);
  }, [isHost, mpPendingSignal]);

  useEffect(() => {
    if (!isHost && mpPendingSignal?.type === "answer") {
      QRCode.toDataURL(compressSignal(mpPendingSignal), { width: 200, margin: 2 })
        .then(setMpAnswerQr)
        .catch(() => setMpAnswerQr(null));
    } else if (!isHost) {
      setMpAnswerQr(null);
    }
    return () => setMpAnswerQr(null);
  }, [isHost, mpPendingSignal]);

  function startNewGame() {
    const name = nameInput.trim();
    if (!name) {
      setNameError(true);
      return;
    }
    onNewGame(name);
  }

  if (kind === "exitConfirm") {
    return (
      <Modal
        title="Wyjdź z gry"
        subtitle="Czy na pewno chcesz opuścić partię?"
        onClose={onClose}
        wide
      >
        <p>
          Jeśli opuścisz grę, nie będziesz mógł/a jej kontynuować później.
        </p>
        <div className="modal-actions">
          <button
            type="button"
            className="button button-outline"
            onClick={onClose}
          >
            Anuluj
          </button>
          <button
            type="button"
            className="button button-green"
            onClick={onExitGame}
          >
            Wyjdź
          </button>
        </div>
      </Modal>
    );
  }
  if (!kind) return null;
  if (kind === "rules")
    return (
      <Modal
        title="Dobrze znać zasady."
        subtitle="Trzech graczy, 24 karty i jeden cel: tysiąc punktów."
        onClose={onClose}
        wide
      >
        <div className="dialog-tabs">
          <button
            className={rulesTab === "game" ? "active" : ""}
            onClick={() => setRulesTab("game")}
          >
            Jak grać
          </button>
          <button
            className={rulesTab === "points" ? "active" : ""}
            onClick={() => setRulesTab("points")}
          >
            Karty i punktacja
          </button>
        </div>
        {rulesTab === "game" ? (
          <div className="rules-list">
            <section>
              <span>01</span>
              <div>
                <h3>Zacznij od licytacji</h3>
                <p>
                  Każdy dostaje 7 kart, a 3 trafiają do musika. Pierwszy gracz
                  obowiązkowo licytuje 100. Podbijaj o wielokrotność 10 lub
                  pasuj. Po pasie nie wracasz do licytacji. Powyżej 120 możesz
                  licytować tylko z meldunkiem, do 120 plus wartość swoich par
                  (maks. 360).
                </p>
              </div>
            </section>
            <section>
              <span>02</span>
              <div>
                <h3>Weź musik i ustal kontrakt</h3>
                <p>
                  Zwycięzca bierze 3 odkryte karty z musika, oddaje po jednej
                  karcie przeciwnikom i deklaruje ostateczną stawkę, nie niższą
                  od wylicytowanej. Wszyscy mają po 8 kart.
                </p>
              </div>
            </section>
            <section>
              <span>03</span>
              <div>
                <h3>Zbieraj lewy i melduj</h3>
                <p>
                  Grający rozpoczyna. Musisz dołożyć do koloru i przebić, jeśli
                  możesz. Bez koloru zagraj atu, jeśli je masz; przebij wyższym
                  atutem, jeśli to możliwe. W pozostałych sytuacjach wybierz
                  dowolną kartę. Zwycięzca lewy wychodzi do następnej.
                </p>
                <p>
                  Król i dama w tym samym kolorze to meldunek. Gdy rozpoczynasz
                  lewę jedną z tych kart, gra automatycznie dolicza meldunek i
                  ustawia nowy kolor atutowy.
                </p>
              </div>
            </section>
            <section>
              <span>04</span>
              <div>
                <h3>Dotrzymaj słowa</h3>
                <p>
                  Zdobędziesz tyle punktów, ile zadeklarujesz? Kontrakt dodajemy
                  do wyniku. Jeśli nie, odejmujemy go. Pozostali dostają zdobyte
                  punkty zaokrąglone do dziesiątek (5 w górę). Od 800 punktów
                  zdobywasz kolejne tylko jako grający. Wygrywa pierwszy gracz z
                  co najmniej 1000 punktów.
                </p>
              </div>
            </section>
            <p className="rules-footnote">
              Grający może rzucić bombę przed pierwszym ruchem: pierwsza
              bomba w partii jest bez konsekwencji, każda kolejna kosztuje
              go zadeklarowaną stawkę. Bez ponownego rozdawania. Przy
              jednoczesnym przekroczeniu 1000 pierwszeństwo ma grający, a
              następnie najwyższy wynik.
            </p>
            <p className="rules-footnote">
              Gra przez Wi-Fi łączy graczy bezpośrednio, więc druga osoba widzi
              publiczny adres IP Twojego urządzenia. Karty nie przechodzą przez
              nasz serwer.
            </p>
          </div>
        ) : (
          <div className="points-guide">
            <h3>Siła kart, od najwyższej</h3>
            <div className="rank-values">
              {(["A", "10", "K", "Q", "J", "9"] as Rank[]).map((rank) => (
                <div key={rank}>
                  <strong>{rank}</strong>
                  <span>{RANK_NAMES[rank]}</span>
                  <b>{CARD_POINTS[rank]} pkt</b>
                </div>
              ))}
            </div>
            <h3>Meldunki</h3>
            <p className="muted-text">
              Król + dama. Jeden kolor. Dodatkowe punkty.
            </p>
            <div className="meld-values">
              {(["hearts", "diamonds", "clubs", "spades"] as Suit[]).map(
                (suit) => (
                  <div key={suit}>
                    <SuitIcon
                      suit={suit}
                      size={28}
                      className={
                        suit === "hearts" || suit === "diamonds"
                          ? "red-suit"
                          : ""
                      }
                    />
                    <span>{SUIT_NAMES[suit]}</span>
                    <strong>
                      {MELD_POINTS[suit]} <small>pkt</small>
                    </strong>
                  </div>
                ),
              )}
            </div>
            <p className="rules-footnote">
              Wszystkie karty w talii są warte łącznie 120 punktów. Nowy
              meldunek zastępuje poprzedni atut.
            </p>
          </div>
        )}
        <button className="button button-green modal-primary" onClick={onClose}>
          Wszystko jasne. Do gry <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "difficulty") {
    const options = (
      [
        [
          "easy",
          "Częste pomyłki: szum w licytacji, co trzecia karta w ciemno, bomba prawie nigdy.",
        ],
        [
          "medium",
          "Ta sama heurystyka z lekkim szumem decyzji. Bez pamięci kart.",
        ],
        ["hard", "Wzorcowa gra stolika — bez taryfy ulgowej."],
        [
          "master",
          "Ostrzejsza licytacja, pamięć rozegranych kart, chłodna decyzja o bombie.",
        ],
        [
          "random",
          "Każdy przeciwnik dostaje poziom wylosowany przy nowej grze.",
        ],
      ] as const
    );
    const pending =
      (gameDifficulty ?? "hard") !== settings.difficulty;
    return (
      <Modal
        title="Jak mocno grają przeciwnicy?"
        subtitle="Poziom obowiązuje od nowej gry. Bieżące rozdanie dogrywasz po staremu."
        onClose={onClose}
      >
        <div
          className="difficulty-options"
          role="radiogroup"
          aria-label="Poziom przeciwników"
        >
          {options.map(([value, description]) => (
            <button
              key={value}
              role="radio"
              aria-checked={settings.difficulty === value}
              className={`difficulty-option ${
                settings.difficulty === value ? "selected" : ""
              }`}
              onClick={() => onSettings({ ...settings, difficulty: value })}
            >
              <span className="difficulty-option-stars" aria-hidden="true">
                {aiDifficultyStars(value)}
              </span>
              <span className="difficulty-option-copy">
                <strong>{AI_DIFFICULTY_LABELS[value]}</strong>
                <small>{description}</small>
              </span>
              {settings.difficulty === value && <Check size={16} />}
            </button>
          ))}
        </div>
        <p className="settings-note">
          {pending ? (
            <>
              <strong>Zmiana zadziała od nowej gry.</strong>{" "}
              {gameLevels && gameDifficulty === "random"
                ? `Teraz stolik gra: ${gameLevels
                    .slice(1)
                    .map((level) => AI_DIFFICULTY_LABELS[level])
                    .join(", ")}.`
                : null}
            </>
          ) : (
            "Poziom zapisujemy w tej przeglądarce razem z pozostałymi ustawieniami."
          )}
        </p>
        <button className="button button-green modal-primary" onClick={onClose}>
          Wracam do stolika <ArrowRight size={16} />
        </button>
      </Modal>
    );
  }
  if (kind === "settings")
    return (
      <Modal
        title="Graj po swojemu."
        subtitle="Drobne ustawienia, większa przyjemność z gry."
        onClose={onClose}
      >
        <div className="setting-row">
          <div className="setting-label">
            <Volume2 size={20} />
            <div>
              <h3>Dźwięki gry</h3>
              <p>Subtelny dźwięk przy Twoich ruchach</p>
            </div>
          </div>
          <button
            className={`toggle ${settings.sound ? "on" : ""}`}
            role="switch"
            aria-checked={settings.sound}
            aria-label="Dźwięki gry"
            onClick={() => onSettings({ ...settings, sound: !settings.sound })}
          >
            <span />
          </button>
        </div>
        <div className="setting-row vertical">
          <div className="setting-label">
            <Zap size={20} />
            <div>
              <h3>Tempo przeciwników</h3>
              <p>Dopasuj czas na zastanowienie</p>
            </div>
          </div>
          <div className="speed-options">
            {(
              [
                ["slow", "Spokojne"],
                ["normal", "Klasyczne"],
                ["fast", "Szybkie"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                onClick={() => onSettings({ ...settings, speed: value })}
                className={settings.speed === value ? "selected" : ""}
              >
                {label}
                {settings.speed === value && <Check size={14} />}
              </button>
            ))}
          </div>
        </div>
        <div className="setting-row vertical">
          <div className="setting-label">
            <Ruler size={20} />
            <div>
              <h3>Wielkość kart</h3>
              <p>Rozmiar Twoich kart na stole</p>
            </div>
            <span className="slider-value">
              {Math.round(settings.cardScale * 100)}%
            </span>
          </div>
          <input
            type="range"
            className="card-scale-slider"
            min={0.8}
            max={1.2}
            step={0.05}
            value={settings.cardScale}
            aria-label="Wielkość kart"
            onChange={(event) =>
              onSettings({
                ...settings,
                cardScale: Number(event.target.value),
              })
            }
          />
        </div>
        <p className="settings-note">
          Ustawienia i stan stolika zapisujemy tylko w Twojej przeglądarce.
          Otwarte okno wstrzymuje ruchy przeciwników.
        </p>
        <button className="button button-green modal-primary" onClick={onClose}>
          Wracam do stolika <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "gameSelect") {
    const selectGame = (id: GameId) => {
      if (id === currentGameId) {
        onClose();
        return;
      }
      if (gameInProgress) {
        setPendingGame(id);
        return;
      }
      onSelectGame?.(id);
    };
    return (
      <Modal
        title="Wybierz grę."
        subtitle="Nowa partia albo powrót do stolika, przy którym przerwałeś."
        onClose={onClose}
        wide
      >
        <div className="game-select-grid">
          {GAMES.map((entry) => {
            const soon = entry.status === "wkrotce";
            const active = entry.id === currentGameId;
            return (
              <button
                key={entry.id}
                type="button"
                className={`game-tile ${active ? "is-active" : ""} ${soon ? "is-soon" : ""}`}
                disabled={soon || switchBlocked}
                aria-current={active ? "true" : undefined}
                onClick={() => selectGame(entry.id)}
              >
                <span className="game-tile-top">
                  <strong>{entry.name}</strong>
                  <span
                    className={`game-tile-status ${soon ? "is-soon" : "is-ready"}`}
                  >
                    {soon ? "wkrótce" : active ? "tu jesteś" : "gotowa"}
                  </span>
                </span>
                <p>{entry.tagline}</p>
              </button>
            );
          })}
        </div>
        {switchBlocked && (
          <p className="settings-note" role="status">
            Trwa sesja gry przez WiFi — wybór gry wróci po zakończeniu
            połączenia.
          </p>
        )}
        {pendingGame && (
          <div className="game-select-confirm" role="alert">
            <p>
              Trwa nierozstrzygnięte rozdanie. Nowa gra otworzy stolik na nowo.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={() => setPendingGame(null)}
              >
                Zostaję przy stole
              </button>
              <button
                type="button"
                className="button button-green"
                onClick={() => {
                  const id = pendingGame;
                  setPendingGame(null);
                  onSelectGame?.(id);
                }}
              >
                Przełącz grę <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}
      </Modal>
    );
  }
  if (kind === "newGame")
    return (
      <Modal
        title="Nowe karty, nowa historia."
        subtitle="Rozpocząć nową grę? Bieżący stolik i wyniki zostaną wyzerowane. Twoje statystyki pozostaną zapisane."
        onClose={onClose}
      >
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (newGameMode === "wifi") {
              onRequestMultiplayer?.();
              return;
            }
            startNewGame();
          }}
        >
          <div className="new-game-art">
            <SuitIcon suit="spades" size={34} />
            <SuitIcon suit="hearts" size={34} />
            <SuitIcon suit="clubs" size={34} />
            <SuitIcon suit="diamonds" size={34} />
          </div>
          {gameName && (
            <p className="settings-note">
              Gra: <strong>{gameName}</strong>
            </p>
          )}
          {currentGameId === "makao" && (
            <div className="new-game-levels">
              <span className="name-input-label" id="makao-seats-label">
                Miejsca przy stole
              </span>
              <div
                className="difficulty-options"
                role="radiogroup"
                aria-labelledby="makao-seats-label"
              >
                {[2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    role="radio"
                    aria-checked={makaoPlayerCount === count}
                    className={`difficulty-option ${
                      makaoPlayerCount === count ? "selected" : ""
                    }`}
                    onClick={() => onMakaoPlayerCount?.(count)}
                  >
                    <span className="difficulty-option-copy">
                      <strong>{count} miejsca</strong>
                      <small>
                        {count === 2
                          ? "Ty i jeden przeciwnik"
                          : count === 3
                            ? "Ty i dwóch przeciwników"
                            : "Ty i trzech przeciwników"}
                      </small>
                    </span>
                    {makaoPlayerCount === count && <Check size={16} />}
                  </button>
                ))}
              </div>
              <span className="name-input-label">Przeciwnicy</span>
              <div className="makao-seat-config">
                {Array.from(
                  { length: Math.max(1, makaoPlayerCount - 1) },
                  (_, index) => makaoSeatTypes[index] ?? "ai",
                ).map((type, index) => (
                  <div className="makao-seat-row" key={index}>
                    <span>Miejsce {index + 2}</span>
                    {type === "ai" && (
                      <select
                        className="makao-level-select"
                        aria-label={`Poziom AI na miejscu ${index + 2}`}
                        value={
                          makaoSeatLevels[index] ??
                          (settings.difficulty === "random"
                            ? "hard"
                            : settings.difficulty)
                        }
                        onChange={(event) =>
                          onMakaoSeatLevel?.(
                            index,
                            event.target.value as AIDifficulty,
                          )
                        }
                      >
                        {AI_DIFFICULTY_LEVELS.map((level) => (
                          <option key={level} value={level}>
                            {AI_DIFFICULTY_LABELS[level]}
                          </option>
                        ))}
                      </select>
                    )}
                    <div
                      className="makao-seat-toggle-group"
                      role="radiogroup"
                      aria-label={`Typ gracza na miejscu ${index + 2}`}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={type === "ai"}
                        className={`makao-seat-toggle ${
                          type === "ai" ? "selected" : ""
                        }`}
                        onClick={() => onMakaoSeatType?.(index, "ai")}
                      >
                        AI
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={type === "remote"}
                        className={`makao-seat-toggle ${
                          type === "remote" ? "selected" : ""
                        }`}
                        onClick={() => onMakaoSeatType?.(index, "remote")}
                      >
                        <Wifi size={13} /> Wi-Fi
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <p className="settings-note">
                Dokładnie jedno miejsce zajmujesz Ty; reszta to AI albo gracz
                Wi-Fi (jeden pokój). Poziom AI wybierasz poniżej.
              </p>
            </div>
          )}
          <div className="new-game-levels" hidden={newGameMode === "wifi"}>
            <span className="name-input-label" id="new-game-levels-label">
              Poziom przeciwników
            </span>
            <div
              className="difficulty-options"
              role="radiogroup"
              aria-labelledby="new-game-levels-label"
            >
              {AI_DIFFICULTY_LEVELS.map((level) => {
                const copy =
                  currentGameId === "makao"
                    ? MAKAO_LEVEL_COPY
                    : currentGameId === "pan"
                      ? PAN_LEVEL_COPY
                      : TYSIAC_LEVEL_COPY;
                const selected = settings.difficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`difficulty-option ${selected ? "selected" : ""}`}
                    onClick={() =>
                      onSettings({ ...settings, difficulty: level })
                    }
                  >
                    <span
                      className="difficulty-option-stars"
                      aria-hidden="true"
                    >
                      {aiDifficultyStars(level)}
                    </span>
                    <span className="difficulty-option-copy">
                      <strong>{AI_DIFFICULTY_LABELS[level]}</strong>
                      <small>{copy[level]}</small>
                    </span>
                    {selected && <Check size={16} />}
                  </button>
                );
              })}
            </div>
            {settings.difficulty === "random" && (
              <p className="settings-note">
                Teraz grasz z losowym poziomem — wybierz stopień powyżej, aby
                nowa partia miała stały poziom.
              </p>
            )}
          </div>
          {currentGameId !== "makao" && (
            <div className="new-game-mode-compact">
              <span className="name-input-label" id="new-game-mode-label">
                Przeciwnicy
              </span>
              <div
                className="mode-toggle-group"
                role="radiogroup"
                aria-labelledby="new-game-mode-label"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={newGameMode === "ai"}
                  className={`mode-toggle ${newGameMode === "ai" ? "selected" : ""}`}
                  onClick={() => setNewGameMode("ai")}
                >
                  AI
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={newGameMode === "wifi"}
                  className={`mode-toggle ${newGameMode === "wifi" ? "selected" : ""}`}
                  onClick={() => setNewGameMode("wifi")}
                >
                  <Wifi size={13} /> Przez Wi-Fi
                </button>
              </div>
              {newGameMode === "wifi" && (
                <p className="settings-note new-game-mode-note">
                  {currentGameId === "pan"
                    ? "Utworzysz stół albo dołączysz kodem pokoju. Drugie miejsce zajmie AI."
                    : "Utworzysz stół albo dołączysz kodem pokoju. Drugie miejsce zajmie gracz z połączenia."}
                </p>
              )}
            </div>
          )}
          <div className="name-input-row">
            <label htmlFor="player-name" className="name-input-label">
              Twoje imię
            </label>
            <input
              id="player-name"
              type="text"
              maxLength={24}
              value={nameInput}
              onChange={(event) => {
                setNameInput(event.target.value);
                setNameError(false);
              }}
              className="name-input"
              placeholder="np. Jan"
              required
              aria-invalid={nameError}
              aria-describedby={nameError ? "player-name-error" : undefined}
            />
            {nameError && (
              <p id="player-name-error" className="name-input-error" role="alert">
                Wpisz swoje imię, aby rozpocząć grę.
              </p>
            )}
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="button button-outline"
              onClick={onClose}
            >
              Wróć do Lobby
            </button>
            <button type="submit" className="button button-green">
              {newGameMode === "wifi" ? (
                <>
                  Przejdź do Wi-Fi <Wifi size={16} />
                </>
              ) : (
                <>
                  Nowa gra <RotateCcw size={16} />
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>
    );
  if (kind === "panWifi") {
    const joined = panRole !== null;
    const manual = panAdvanced;
    return (
      <Modal
        title="Gra przez Wi-Fi"
        subtitle={
          panConnected
            ? `Połączono — stolik gry ${
                wifiGame === "makao" ? "Makao" : "Pan"
              }: gospodarz, gość i AI.`
            : "Krótki kod pokoju łączy Was automatycznie. Bez konta i bez serwera gier."
        }
        onClose={onClose}
      >
        <div className="multiplayer-dialog">
          {panError && <div className="mp-error">{panError}</div>}

          {!joined && !manual && panMode === "host" && (
            <div className="mp-section">
              <label htmlFor="pan-host-name" className="mp-label">
                Twoje imię (gospodarz)
              </label>
              <input
                id="pan-host-name"
                type="text"
                maxLength={24}
                className="mp-input"
                value={panNameInput}
                onChange={(event) => setPanNameInput(event.target.value)}
                placeholder="np. Jan"
              />
              <button
                type="button"
                className="button button-gold mp-button"
                disabled={!panNameInput.trim()}
                onClick={() => onPanHostCreate?.(panNameInput)}
              >
                <Server size={16} />
                <span>Utwórz stół</span>
              </button>
              <p className="mp-hint">
                Dostaniesz 6-znakowy kod pokoju. Wolne miejsce przy stole
                zajmie AI.
              </p>
            </div>
          )}

          {!joined && !manual && panMode === "join" && (
            <div className="mp-section">
              <label htmlFor="pan-join-name" className="mp-label">
                Twoje imię
              </label>
              <input
                id="pan-join-name"
                type="text"
                maxLength={24}
                className="mp-input"
                value={panNameInput}
                onChange={(event) => setPanNameInput(event.target.value)}
                placeholder="np. Anna"
              />
              <label htmlFor="pan-room-code" className="mp-label">
                Kod pokoju
              </label>
              <input
                id="pan-room-code"
                type="text"
                maxLength={6}
                className="mp-input mp-room-input"
                value={panJoinInput}
                onChange={(event) =>
                  setPanJoinInput(normalizeRoomCode(event.target.value))
                }
                placeholder="np. K7QW3P"
                autoCapitalize="characters"
                spellCheck={false}
              />
              <button
                type="button"
                className="mp-scan-link"
                onClick={() => peerQrInputRef.current?.click()}
              >
                Zeskanuj QR z kodem
              </button>
              <input
                ref={peerQrInputRef}
                type="file"
                accept="image/*"
                onChange={handlePeerQrFile}
                style={{ display: "none" }}
              />
              <button
                type="button"
                className="button button-gold mp-button"
                disabled={!panNameInput.trim() || !isValidRoomCode(panJoinInput)}
                onClick={() => onPanJoin?.(panNameInput, panJoinInput)}
              >
                <UserPlus size={16} />
                <span>Dołącz</span>
              </button>
            </div>
          )}

          {!joined && manual && panMode === "host" && (
            <div className="mp-section">
              <label htmlFor="pan-host-name-manual" className="mp-label">
                Twoje imię (gospodarz)
              </label>
              <input
                id="pan-host-name-manual"
                type="text"
                maxLength={24}
                className="mp-input"
                value={panNameInput}
                onChange={(event) => setPanNameInput(event.target.value)}
                placeholder="np. Jan"
              />
              <button
                type="button"
                className="button button-gold mp-button"
                disabled={!panNameInput.trim()}
                onClick={() => onPanHostCreateManual?.(panNameInput)}
              >
                <Server size={16} />
                <span>Utwórz stół (kod ręczny)</span>
              </button>
            </div>
          )}

          {!joined && manual && panMode === "join" && (
            <div className="mp-section">
              <label htmlFor="pan-join-name-manual" className="mp-label">
                Twoje imię
              </label>
              <input
                id="pan-join-name-manual"
                type="text"
                maxLength={24}
                className="mp-input"
                value={panNameInput}
                onChange={(event) => setPanNameInput(event.target.value)}
                placeholder="np. Anna"
              />
              <label htmlFor="pan-join-code-manual" className="mp-label">
                Kod stołu od gospodarza
              </label>
              <textarea
                id="pan-join-code-manual"
                className="mp-code-input"
                rows={3}
                value={panJoinInput}
                onChange={(event) => setPanJoinInput(event.target.value)}
                placeholder="WKLEJ KOD STOŁU"
              />
              <button
                type="button"
                className="button button-gold mp-button"
                disabled={!panNameInput.trim() || !panJoinInput.trim()}
                onClick={() => onPanJoinManual?.(panNameInput, panJoinInput)}
              >
                <UserPlus size={16} />
                <span>Dołącz (kod ręczny)</span>
              </button>
            </div>
          )}

          {panRole === "host" && panLinkKind === "peer" && (
            <div className="mp-section">
              <div className="mp-code-display">
                <strong>Kod pokoju — podaj go drugiemu graczowi:</strong>
                {panRoomQr && (
                  <div className="mp-qr-container">
                    <img
                      src={panRoomQr}
                      alt="QR z kodem pokoju"
                      className="mp-qr-image"
                    />
                    <p className="mp-qr-hint">
                      Drugi gracz może zeskanować ten kod
                    </p>
                  </div>
                )}
                <div className="mp-room-code" aria-label="Kod pokoju">
                  {panHostCode || "••••••"}
                </div>
                <button
                  type="button"
                  className="button button-outline mp-button"
                  onClick={() => onPanCopy?.(panHostCode)}
                  disabled={!panHostCode}
                >
                  <Copy size={16} />
                  <span>Kopiuj kod</span>
                </button>
                {!panConnected && (
                  <p className="mp-hint">
                    Czekam, aż drugi gracz wpisze ten kod. Połączenie nawiąże
                    się samo.
                  </p>
                )}
              </div>
            </div>
          )}

          {panRole === "host" && panLinkKind === "manual" && (
            <div className="mp-section">
              <div className="mp-code-display">
                <strong>Kod pokoju (wyślij drugiemu graczowi):</strong>
                <div className="mp-code-row">
                  <textarea
                    className="mp-code-textarea"
                    readOnly
                    rows={4}
                    value={panHostCode}
                    aria-label="Kod pokoju"
                    placeholder="Tworzę pokój…"
                  />
                  <button
                    type="button"
                    className="icon-button mp-copy-btn"
                    onClick={() => onPanCopy?.(panHostCode)}
                    disabled={!panHostCode}
                    aria-label="Kopiuj kod pokoju"
                  >
                    <Copy size={16} />
                  </button>
                </div>
              </div>
              {!panConnected && (
                <div className="mp-code-display">
                  <strong>Kod odpowiedzi od gracza (wklej tutaj):</strong>
                  <textarea
                    className="mp-code-input"
                    rows={3}
                    value={panAnswerInput}
                    onChange={(event) => setPanAnswerInput(event.target.value)}
                    placeholder="WKLEJ KOD ODPOWIEDZI"
                  />
                  <button
                    type="button"
                    className="button button-gold mp-button"
                    disabled={!panAnswerInput.trim()}
                    onClick={() => onPanSignalResponse?.(panAnswerInput)}
                  >
                    Połącz
                  </button>
                </div>
              )}
            </div>
          )}

          {panRole === "guest" && panLinkKind === "manual" && !panConnected && (
            <div className="mp-section">
              {panGuestAnswer ? (
                <div className="mp-code-display">
                  <strong>Twój kod odpowiedzi (wyślij gospodarzowi):</strong>
                  <div className="mp-code-row">
                    <textarea
                      className="mp-code-textarea"
                      readOnly
                      rows={4}
                      value={panGuestAnswer}
                      aria-label="Kod odpowiedzi"
                    />
                    <button
                      type="button"
                      className="icon-button mp-copy-btn"
                      onClick={() => onPanCopy?.(panGuestAnswer)}
                      aria-label="Kopiuj kod odpowiedzi"
                    >
                      <Copy size={16} />
                    </button>
                  </div>
                  <p className="mp-hint">
                    Gdy gospodarz wklei ten kod, stół ruszy automatycznie.
                  </p>
                </div>
              ) : (
                <div className="mp-status connecting">
                  <Loader2 size={24} className="spin" />
                  <span>Przygotowuję kod odpowiedzi…</span>
                </div>
              )}
            </div>
          )}

          {panRole === "guest" && panLinkKind === "peer" && !panConnected && (
            <div className="mp-status connecting">
              <Loader2 size={24} className="spin" />
              <span>Łączę z pokojem {panHostCode || ""}…</span>
            </div>
          )}

          {panRole !== null && !panConnected && !panError && connectTimeout && (
            <p className="mp-hint">
              Łączenie trwa dłużej niż minutę — sprawdź kod pokoju albo użyj
              ręcznego połączenia.
            </p>
          )}

          {panConnected && (
            <div className="mp-section">
              <div className="mp-status connected">
                <Check size={20} />
                <span>Połączono</span>
              </div>
              {panPlayerNames.length > 0 && (
                <div className="mp-players">
                  <strong>Przy stoliku:</strong>
                  <ul>
                    {panPlayerNames.map((name, index) => (
                      <li key={index}>{name}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {!joined && (
            <div className="mp-mode-switch">
              <button
                type="button"
                className="mp-mode-btn"
                onClick={() => {
                  setPanMode(panMode === "host" ? "join" : "host");
                  setPanJoinInput("");
                }}
              >
                {panMode === "host"
                  ? "Mam kod — dołączam"
                  : "Nie mam kodu — tworzę stół"}
              </button>
            </div>
          )}

          {!joined && (
            <button
              type="button"
              className="mp-advanced-toggle"
              onClick={() => setPanAdvanced(!panAdvanced)}
            >
              {manual
                ? "Wróć do kodu pokoju"
                : "Ręczne połączenie (zaawansowane)"}
            </button>
          )}

          <div className="modal-actions">
            <button
              type="button"
              className="button button-outline"
              onClick={panConnected ? (onPanLeave ?? onClose) : onClose}
            >
              {panConnected ? "Zakończ grę" : "Wróć"}
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  if (kind === "stats")
    return (
      <Modal
        title="Każde rozdanie się liczy."
        subtitle="Twoja historia przy tym stoliku, zapisana lokalnie."
        onClose={onClose}
      >
        <div className="stats-overview">
          <div>
            <Trophy size={24} />
            <strong>{stats.wins}</strong>
            <span>Wygrane gry</span>
          </div>
          <div>
            <Crown size={24} />
            <strong>{stats.best}</strong>
            <span>Najlepszy wynik</span>
          </div>
        </div>
        <div className="stat-line">
          <span>Ukończone gry</span>
          <strong>{stats.games}</strong>
        </div>
        <div className="stat-line">
          <span>Rozegrane rozdania</span>
          <strong>{stats.rounds}</strong>
        </div>
        <div className="stat-line">
          <span>Skuteczność</span>
          <strong>
            {stats.games ? Math.round((stats.wins / stats.games) * 100) : 0}%
          </strong>
        </div>
        {!stats.rounds && (
          <p className="settings-note">
            Pierwsze rozdanie przed Tobą. Spokojnie, każdy mistrz od czegoś
            zaczyna.
          </p>
        )}
        <button className="button button-green modal-primary" onClick={onClose}>
          Gramy dalej <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "history")
    return (
      <Modal
        title="Tak to się rozegrało."
        subtitle="Ostatnie 100 wydarzeń z Twojej gry. Najnowsze na górze."
        onClose={onClose}
      >
        <div className="full-history">
          {[...game.log].reverse().map((event) => (
            <div key={event.id} className={`history-item event-${event.kind}`}>
              <span className="history-bullet" />
              <div>
                <small>ROZDANIE {event.round}</small>
                <p>{event.text}</p>
              </div>
            </div>
          ))}
        </div>
      </Modal>
    );
  if (kind === "bomb")
    return (
      <Modal
        title="Rzucić bombę?"
        subtitle="Zrezygnujesz z rozdania, zanim zagrasz pierwszą kartę."
        onClose={onClose}
      >
        <p className="settings-note">
          {game.bombsUsed === 0
            ? "To pierwsza bomba w tej partii: rozdanie kończy się bez punktów dla nikogo."
            : `To kolejna bomba w tej partii: kara -${game.bid} pkt dla Ciebie. Przeciwnicy dostają 0 pkt.`}
        </p>
        <div className="modal-actions">
          <button
            type="button"
            className="button button-outline"
            onClick={onClose}
          >
            Zostaję przy kontrakcie
          </button>
          <button type="button" className="button button-gold" onClick={onBomb}>
            Rzucam bombę <Bomb size={16} />
          </button>
        </div>
      </Modal>
    );
  if (kind === "lastTrick")
    return (
      <Modal
        title="Ostatnia lewa."
        subtitle="Takie karty pojawiły się na stole w poprzedniej lewie."
        onClose={onClose}
      >
        <div className="last-trick-cards">
          {game.lastTrick.map((play) => (
            <div key={play.card.id}>
              <PlayingCard card={play.card} />
              <span>{game.playerNames[play.player]}</span>
            </div>
          ))}
        </div>
        <button className="button button-green modal-primary" onClick={onClose}>
          Wracam do gry <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "round" && game.result) {
    const over = game.phase === "gameOver";
    const bombed = game.result.bombed === true;
    const bombPenalty = bombed ? game.result.changes[game.bidder] : 0;
    return (
      <Modal
        title={
          over
            ? game.winner === 0
              ? "Ten tysiąc należy do Ciebie."
              : `${game.playerNames[game.winner!]} wygrywa tę partię.`
            : bombed
              ? "Rozdanie przerwane bombą."
              : game.result.fulfilled
                ? "Słowo się rzekło. I udało!"
                : "Nie każde rozdanie jest nasze."
        }
        subtitle={
          over
            ? "Dziękujemy za dobrą grę. Masz ochotę na rewanż?"
            : bombed
              ? bombPenalty < 0
                ? `Rozdanie ${game.round} zakończone bombą: ${game.playerNames[game.bidder]} kara ${bombPenalty} pkt, przeciwnicy 0 pkt.`
                : `Rozdanie ${game.round} zakończone bombą: bez punktów dla nikogo.`
              : `Rozdanie ${game.round} zakończone. ${game.playerNames[game.bidder]}: ${game.result.points[game.bidder]} z zadeklarowanych ${game.bid} punktów.`
        }
        onClose={onClose}
      >
        <div
          className={`round-result-icon ${game.result.fulfilled ? "" : "unsuccessful"}`}
        >
          {over ? (
            <Crown size={30} />
          ) : game.result.fulfilled ? (
            <Check size={30} />
          ) : (
            <RotateCcw size={30} />
          )}
        </div>
        <div className="round-table">
          <div className="round-table-head">
            <span>Gracz</span>
            <span>W rozdaniu</span>
            <span>Zmiana</span>
            <span>Wynik</span>
          </div>
          {game.playerNames.map((name, player) => (
            <div
              className={`round-table-row ${player === 0 ? "your-result" : ""}`}
              key={name}
            >
              <strong>
                {name}
                {player === game.bidder && (
                  <span className="bidder-marker" title="Grający">
                    <Crown size={12} />
                  </span>
                )}
              </strong>
              <span>{game.result!.points[player]}</span>
              <span
                className={
                  game.result!.changes[player] < 0 ? "negative" : "positive"
                }
              >
                {game.result!.changes[player] > 0 ? "+" : ""}
                {game.result!.changes[player]}
              </span>
              <strong>{game.scores[player]}</strong>
            </div>
          ))}
        </div>
        <button
          className="button button-green modal-primary"
          onClick={over ? onRequestNewGame : onNextRound}
        >
          {over ? "Zagrajmy jeszcze raz" : "Następne rozdanie"}
          <ArrowUpRight size={17} />
        </button>
      </Modal>
    );
  }
  if (kind === "multiplayer") {
    // Domyślnie: kod pokoju (PeerJS). Ręczne kody SDP tylko po rozwinięciu
    // „Ręczne połączenie (zaawansowane)", gdy serwer kodów nie działa.
    if (!mpAdvanced && !isMultiplayer) {
      return (
        <Modal
          title="Gra przez Wi-Fi"
          subtitle="Podaj kod pokoju — bez konta i bez wklejania długich kodów."
          onClose={onClose}
        >
          <div className="multiplayer-dialog">
            {mpPeerError && <div className="mp-error">{mpPeerError}</div>}
            {mpMode === "host" && (
              <div className="mp-section">
                <label htmlFor="mp-peer-name" className="mp-label">
                  Twoje imię (gospodarz)
                </label>
                <input
                  id="mp-peer-name"
                  type="text"
                  maxLength={24}
                  className="mp-input"
                  value={mpPlayerName}
                  onChange={(event) => setMpPlayerName(event.target.value)}
                  placeholder="np. Jan"
                />
                <button
                  type="button"
                  className="button button-gold mp-button"
                  disabled={!mpPlayerName.trim()}
                  onClick={() => onHostCreatePeer?.(mpPlayerName)}
                >
                  <Server size={16} />
                  <span>Utwórz pokój</span>
                </button>
                <p className="mp-hint">
                  Dostaniesz 6-znakowy kod. Wystarczy, że podasz go drugiemu
                  graczowi.
                </p>
              </div>
            )}
            {mpMode === "join" && (
              <div className="mp-section">
                <label htmlFor="mp-peer-join-name" className="mp-label">
                  Twoje imię
                </label>
                <input
                  id="mp-peer-join-name"
                  type="text"
                  maxLength={24}
                  className="mp-input"
                  value={mpPlayerName}
                  onChange={(event) => setMpPlayerName(event.target.value)}
                  placeholder="np. Anna"
                />
                <label htmlFor="mp-peer-code" className="mp-label">
                  Kod pokoju
                </label>
                <input
                  id="mp-peer-code"
                  type="text"
                  maxLength={6}
                  className="mp-input mp-room-input"
                  value={mpJoinCode}
                  onChange={(event) =>
                    setMpJoinCode(normalizeRoomCode(event.target.value))
                  }
                  placeholder="np. K7QW3P"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="mp-scan-link"
                  onClick={() => peerQrInputRef.current?.click()}
                >
                  Zeskanuj QR z kodem
                </button>
                <input
                  ref={peerQrInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePeerQrFile}
                  style={{ display: "none" }}
                />
                <button
                  type="button"
                  className="button button-gold mp-button"
                  disabled={!mpPlayerName.trim() || !isValidRoomCode(mpJoinCode)}
                  onClick={() => onJoinPeer?.(mpPlayerName, mpJoinCode)}
                >
                  <UserPlus size={16} />
                  <span>Dołącz</span>
                </button>
                <p className="mp-hint">
                  6 znaków wielkimi literami. Litery 0/O i 1/I nie występują.
                </p>
              </div>
            )}
            <div className="mp-mode-switch">
              <button
                type="button"
                className="mp-mode-btn"
                onClick={() => {
                  setMpMode(mpMode === "host" ? "join" : "host");
                  setMpJoinCode("");
                }}
              >
                {mpMode === "host"
                  ? "Mam kod — dołączam"
                  : "Nie mam kodu — tworzę pokój"}
              </button>
            </div>
            <button
              type="button"
              className="mp-advanced-toggle"
              onClick={() => setMpAdvanced(true)}
            >
              Ręczne połączenie (zaawansowane)
            </button>
          </div>
        </Modal>
      );
    }
    // When already connected, show connected view. Closing this modal only
    // hides it — ending the session is an explicit "Opuść salonik" action.
    if (isMultiplayer && mpConnected) {
      return (
        <Modal
          title="Gra przez WiFi"
          subtitle="Jesteś połączony z salonikiem."
          onClose={onClose}
        >
          <div className="multiplayer-dialog">
            <div className="mp-section mp-connected">
              <div className="mp-status connected">
                <Wifi size={24} />
                <span>Połączono — gra w toku</span>
              </div>
              <div className="mp-players">
                <strong>Przy stoliku:</strong>
                <ul>
                  {mpPlayerNames.map((name, idx) => (
                    <li key={idx}>
                      {name} {idx === 0 && "(Gospodarz)"}
                      {idx === (isHost ? 0 : (mpPlayerId ?? 1)) && " (Ty)"}
                    </li>
                  ))}
                </ul>
              </div>
              <p className="mp-hint">
                {isHost
                  ? "Jesteś gospodarzem. Gra się rozpocznie, gdy dołączą pozostali."
                  : "Oczekujesz na start gry od gospodarza."}
              </p>
              <button
                className="button button-outline mp-button"
                onClick={onLeaveMultiplayer ?? onClose}
              >
                <RotateCcw size={16} />
                <span>Opuść salonik</span>
              </button>
            </div>
          </div>
        </Modal>
      );
    }

    // When connecting (waiting for connection)
    if (isMultiplayer && !mpConnected) {
      const connectingSubtitle = mpError
        ? mpError
        : isHost
        ? "Oczekiwanie na dołączenie gracza..."
        : "Łączenie z salonikiem...";
      const connectingStatus = mpError
        ? "Błąd połączenia"
        : isHost
        ? "Oczekiwanie na gracza..."
        : "Łączenie...";
      // Human count selector for host only
      const humanOptions = [
        { value: 1, label: "1 człowiek (2 AI)" },
        { value: 2, label: "2 ludzie (1 AI)" },
        // { value: 3, label: "3 ludzie (0 AI)" }, // wymaga Fazy 5: własny serwer sygnalizacji WebRTC
      ];
      return (
        <Modal
          title="Gra przez WiFi"
          subtitle={connectingSubtitle}
          onClose={onLeaveMultiplayer ?? onClose}
        >
          <div className="multiplayer-dialog">
            <div className="mp-section mp-connected">
              <div className="mp-status connecting">
                <Loader2 size={24} className="spin" />
                <span>{connectingStatus}</span>
              </div>
              {mpError && (
                <div className="mp-error">{mpError}</div>
              )}
              {connectTimeout && !mpError && (
                <p className="mp-hint">
                  Łączenie trwa dłużej niż minutę — sprawdź kod pokoju albo
                  użyj ręcznego połączenia.
                </p>
              )}
              {/* Stan połączenia */}
              {isHost && (
                <div className="mp-connection-hint">
                  <strong>Stan:</strong> {mpConnected ? "Połączono" : "Łączono..."}
                  {mpPendingSignal && !mpConnected && `<br/><small>Oczekujesz na kod odpowiedzi</small>`}
                </div>
              )}
              {/* Human count selector (host only) */}
              {isHost && (
                <div className="mp-human-count">
                  <strong>Liczba graczy:</strong>
                  <select
                    value={mpHumanCount}
                    onChange={(e) => setMpHumanCount?.(Number(e.target.value))}
                    className="mp-human-select"
                  >
                    {humanOptions.map((opt) => (
                      <option key={opt.value} value={opt.value} disabled={opt.value === 3 && !isHost}>
                        {opt.label}
                      </option>
                    ))}
                    <span className="mp-human-note">⚠ Tryb 3 ludzie wymaga Fazy 5 (prywatny serwer sygnalizacji)</span>
                  </select>
                  <span className="mp-human-hint">⚠ Tryb 3 ludzie wymaga Fazy 5 (serwer sygnalizacji)</span>
                </div>
              )}
              {mpRoomCode && (
                <div className="mp-code-display">
                  <strong>Kod pokoju — podaj go drugiemu graczowi:</strong>
                  {mpRoomQr && (
                    <div className="mp-qr-container">
                      <img
                        src={mpRoomQr}
                        alt="QR z kodem pokoju"
                        className="mp-qr-image"
                      />
                      <p className="mp-qr-hint">
                        Drugi gracz może zeskanować ten kod
                      </p>
                    </div>
                  )}
                  <div className="mp-room-code" aria-label="Kod pokoju">
                    {mpRoomCode}
                  </div>
                  <button
                    type="button"
                    className="button button-outline mp-button"
                    onClick={() => onCopyRoomCode?.(mpRoomCode)}
                  >
                    <Copy size={16} />
                    <span>Kopiuj kod</span>
                  </button>
                  <p className="mp-hint">
                    Drugi gracz: „Gra przez Wi-Fi" → „Dołącz" i wpisuje ten kod.
                  </p>
                </div>
              )}
              {isHost && mpPendingSignal && (
                <div className="mp-code-display">
                  <strong>Twój kod salonika (kopiuj lub zeskanuj QR):</strong>
                  {mpOfferQr && (
                    <div className="mp-qr-container">
                      <img src={mpOfferQr} alt="QR kod zaproszenia" className="mp-qr-image" />
                      <p className="mp-qr-hint">Zeskanuj telefonem drugiego gracza</p>
                    </div>
                  )}
                  {mpOfferQr && !mpConnected && (
                    <p className="mp-qr-status">Kod ważny do połączenia się z drugim graczem</p>
                  )}
                  <div className="mp-code-row">
                    <textarea
                      className="mp-code-textarea"
                      readOnly
                      value={JSON.stringify(mpPendingSignal)}
                      rows={4}
                      aria-label="Kod salonika do skopiowania"
                    />
                    <button
                      className="icon-button mp-copy-btn"
                      onClick={onCopyOffer}
                      aria-label="Kopiuj kod"
                    >
                      <Copy size={16} />
                    </button>
                  </div>
                  <p className="mp-hint">
                    Prześlij ten kod drugiemu graczowi. On wklei go u siebie i wyśle kod odpowiedzi.
                  </p>
                </div>
              )}
              {isHost && mpPendingSignal && !mpConnected && (
                <div className="mp-code-display">
                  <strong>Kod odpowiedzi od gracza (wklej tutaj):</strong>
                  <textarea
                    className="mp-code-input"
                    value={mpAnswerCode}
                    onChange={(e) => setMpAnswerCode(e.target.value)}
                    placeholder="WKLEJ KOD ODPOWIEDZI TUTAJ"
                    rows={3}
                    style={{ width: "100%", fontFamily: "monospace", fontSize: "12px" }}
                  />
                  <button
                    className="button button-gold mp-button"
                    onClick={() => onSignalResponse?.(mpAnswerCode)}
                    disabled={!mpAnswerCode.trim()}
                    style={{ marginTop: "8px" }}
                  >
                    Przetwórz odpowiedź
                  </button>
                </div>
              )}
              {!isHost && mpPendingSignal?.type === "answer" && !mpConnected && (
                <div className="mp-code-display">
                  <strong>Twój kod odpowiedzi (kopiuj lub zeskanuj QR):</strong>
                  {mpAnswerQr && (
                    <div className="mp-qr-container">
                      <img src={mpAnswerQr} alt="QR kod odpowiedzi" className="mp-qr-image" />
                      <p className="mp-qr-hint">Zeskanuj telefonem gospodarza</p>
                    </div>
                  )}
                  <div className="mp-code-row">
                    <textarea
                      className="mp-code-textarea"
                      readOnly
                      value={JSON.stringify(mpPendingSignal)}
                      rows={4}
                      aria-label="Kod odpowiedzi do skopiowania"
                    />
                    <button
                      className="icon-button mp-copy-btn"
                      onClick={onCopyAnswer}
                      aria-label="Kopiuj kod odpowiedzi"
                    >
                      <Copy size={16} />
                    </button>
                  </div>
                  <p className="mp-hint">
                    Prześlij ten kod gospodarzu salonika. Po wklejeniu u niego połączenie zostanie nawiązane.
                  </p>
                </div>
              )}
              <button
                className="mp-advanced-toggle"
                type="button"
                onClick={() => setMpAdvanced(!mpAdvanced)}
              >
                {mpAdvanced
                  ? "Wróć do kodu pokoju"
                  : "Ręczne połączenie (zaawansowane)"}
              </button>
              <button
                className="button button-outline mp-button"
                onClick={onLeaveMultiplayer ?? onClose}
              >
                <RotateCcw size={16} />
                <span>Anuluj</span>
              </button>
            </div>
          </div>
        </Modal>
      );
    }

    // Initial mode selection (host/join)
    return (
      <Modal
        title="Gra przez WiFi"
        subtitle="Połącz się z innym graczem w tej samej sieci lub przez internet."
        onClose={onClose}
      >
        <div className="multiplayer-dialog">
          {mpMode === "host" && (
            <div className="mp-section">
              <label htmlFor="mp-host-name" className="mp-label">
                Twoje imię (jako gospodarz)
              </label>
              <input
                id="mp-host-name"
                type="text"
                maxLength={24}
                value={mpPlayerName}
                onChange={(e) => setMpPlayerName(e.target.value)}
                className="mp-input"
                placeholder="np. Jan"
                autoFocus
              />
              <button
                className="button button-gold mp-button"
                onClick={() => onHostCreate?.(mpPlayerName)}
                disabled={!mpPlayerName.trim()}
              >
                <Server size={16} />
                <span>Utwórz salonik</span>
              </button>
              <p className="mp-hint">
                Po utworzeniu otrzymasz kod do podzielenia się z graczem.
              </p>
            </div>
          )}

          {mpMode === "join" && (
            <div className="mp-section">
              <label htmlFor="mp-join-name" className="mp-label">
                Twoje imię
              </label>
              <input
                id="mp-join-name"
                type="text"
                maxLength={24}
                value={mpPlayerName}
                onChange={(e) => setMpPlayerName(e.target.value)}
                className="mp-input"
                placeholder="np. Anna"
                autoFocus
              />
              <label htmlFor="mp-join-code" className="mp-label">
                Kod salonika
              </label>
              <div className="mp-join-code-row">
                <input
                  id="mp-join-code"
                  type="text"
                  value={mpJoinCode}
                  onChange={(e) => setMpJoinCode(e.target.value)}
                  className="mp-input mp-code-input"
                  placeholder="WKLEJ KOD TUTAJ"
                  maxLength={4000}
                />
                <button
                  type="button"
                  className="icon-button mp-qr-scan-btn"
                  onClick={() => qrFileInputRef.current?.click()}
                  aria-label="Zeskanuj QR z pliku"
                  title="Zeskanuj QR z obrazka"
                >
                  <Scan size={16} />
                </button>
                <button
                  type="button"
                  className="icon-button mp-qr-scan-btn"
                  onClick={handleCameraScan}
                  aria-label="Zeskanuj QR kamerą"
                  title="Zeskanuj QR kamerą"
                >
                  <Camera size={16} />
                </button>
                <input
                  ref={qrFileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleQrFile}
                  style={{ display: "none" }}
                />
              </div>
              <button
                className="button button-gold mp-button"
                onClick={() => onJoin?.(mpPlayerName, mpJoinCode)}
                disabled={!mpPlayerName.trim() || !mpJoinCode.trim()}
              >
                <UserPlus size={16} />
                <span>Dołącz do salonika</span>
              </button>
              <p className="mp-hint">
                Wklej kod otrzymany od gospodarza lub zeskanuj QR.
              </p>
            </div>
          )}

          <div className="mp-mode-switch">
            {mpMode !== "host" && (
              <button
                className="mp-mode-btn"
                onClick={() => {
                  setMpMode("host");
                  setMpPlayerName("");
                  setMpJoinCode("");
                }}
              >
                <Server size={16} />
                Chcę stworzyć salonik
              </button>
            )}
            {mpMode !== "join" && (
              <button
                className="mp-mode-btn"
                onClick={() => {
                  setMpMode("join");
                  setMpPlayerName("");
                }}
              >
                <UserPlus size={16} />
                Chcę dołączyć do salonika
              </button>
            )}
          </div>
        </div>
      </Modal>
    );
  }
  return null;
}
