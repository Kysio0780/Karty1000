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
import { isValidRoomCode, normalizeRoomCode } from "../network/roomCode";
import Modal from "./Modal";
import SuitIcon from "./SuitIcon";
import { PlayingCard } from "./Cards";
import AppearancePicker from "./AppearancePicker";
import { PanRulesBody } from "../pan/PanRules";
import { KierkiRulesBody } from "../kierki/KierkiRules";
import { MemoryRulesBody } from "../memory/MemoryRules";
import { ConnectRulesBody } from "../connect/ConnectRules";
import { StatkiRulesBody } from "../statki/StatkiRules";
import { KolkoRulesBody } from "../kolko/KolkoRules";
import { WarcabyRulesBody } from "../warcaby/WarcabyRules";
import { WilkiRulesBody } from "../wilki/WilkiRules";
import { KropkiRulesBody } from "../kropki/KropkiRules";
import { ChinczykRulesBody } from "../chinczyk/ChinczykRules";
import { TrophyIcon } from "./TrophyIcon";
import { competitionRanks, trophyRank } from "../utils/trophies";
import { t, type MessageKey } from "../i18n";


export type DialogKind =
  | "rules"
  | "stats"
  | "settings"
  | "difficulty"
  | "gameSelect"
  | "history"
  | "round"
  | "lastTrick"
  | "bomb"
  | "multiplayer"
  | "panWifi"
  | "wifiJoinConfirm"
  | "appearance"
  | "exitConfirm"
  | null;

export default function Dialogs({
  kind,
  game,
  stats,
  settings,
  onClose,
  onSettings,
  onRequestNewGame,
  onExitGame,
  onNextRound,
  onBomb,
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
  mpRoomCode = "",
  mpPeerError = "",
  onHostCreatePeer,
  onJoinPeer,
  onCopyRoomCode,
  mpJoinPrefill = "",
  wifiRole = null,
  wifiJoinName = null,
  onWifiJoinConfirm,
  onWifiJoinReject,
  panLinkKind = "peer",
  onPanHostCreateManual,
  onPanJoinManual,
  panRole = null,
  panConnected = false,
  panError = "",
  panHostCode = "",
  panGuestAnswer = "",
  panPlayerNames = [],
  panJoinPrefill = "",
  onPanHostCreate,
  onPanJoin,
  onPanSignalResponse,
  onPanLeave,
  onPanCopy,
  }: {
  kind: DialogKind;
  game: GameState;
  stats: Stats;
  settings: Settings;
  onClose: () => void;
  onSettings: (settings: Settings) => void;
  onRequestNewGame: () => void;
  /** Potwierdzone wyjście z partii: koniec partii + powrót na stronę startową. */
  onExitGame: () => void;
  onNextRound: () => void;
  onBomb: () => void;
  gameDifficulty?: Difficulty;
  gameLevels?: AIDifficulty[];
  // Wybór gry (menu startowe)
  currentGameId?: GameId;
  onSelectGame?: (id: GameId) => void;
  gameInProgress?: boolean;
  switchBlocked?: boolean;
  // Tysiąc przez kod pokoju (PeerJS)
  mpRoomCode?: string;
  mpPeerError?: string;
  onHostCreatePeer?: (playerName: string) => void;
  onJoinPeer?: (playerName: string, code: string) => void;
  onCopyRoomCode?: (code: string) => void;
  mpJoinPrefill?: string;
  /** Rola wybrana w menu (Gra przez Wi-Fi): ustawia początkowy krok dialogu. */
  wifiRole?: "host" | "join" | null;
  wifiJoinName?: string | null;
  onWifiJoinConfirm?: () => void;
  onWifiJoinReject?: () => void;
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
  /** Kod pokoju z ?pokoj= (Pan) wstawiony do pola „Dołącz kodem". */
  panJoinPrefill?: string;
  onPanHostCreate?: (playerName: string) => void;
  onPanJoin?: (playerName: string, code: string) => void;
  onPanSignalResponse?: (answerCode: string) => void;
  onPanLeave?: () => void;
  onPanCopy?: (text: string) => void;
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
  // Wybór gry: kafelek czeka na potwierdzenie porzucenia rozdania.
  const [pendingGame, setPendingGame] = useState<GameId | null>(null);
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
  const [panMode, setPanMode] = useState<"host" | "join">(
    wifiRole === "join" ? "join" : "host",
  );
  const [panNameInput, setPanNameInput] = useState("");
  const [panJoinInput, setPanJoinInput] = useState(panJoinPrefill);
  const [panAnswerInput, setPanAnswerInput] = useState("");
  // Multiplayer hooks (must be unconditional per React hooks rules)
  const [mpMode, setMpMode] = useState<"host" | "join" | "connected">(
    isMultiplayer
      ? "connected"
      : wifiRole === "join" || mpJoinPrefill
        ? "join"
        : "host"
  );
  const [mpPlayerName, setMpPlayerName] = useState("");
  const [mpJoinCode, setMpJoinCode] = useState(mpJoinPrefill);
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

  if (kind === "exitConfirm") {
    return (
      <Modal
        title={t("Wyjdź z gry")}
        subtitle={t("Czy na pewno chcesz opuścić partię?")}
        onClose={onClose}
        wide
      >
        <p>
           {t("Jeśli opuścisz grę, nie będziesz mógł/a jej kontynuować później.")} </p>
        <div className="modal-actions">
          <button
            type="button"
            className="button button-outline"
            onClick={onClose}
          >
             {t("Anuluj")} </button>
          <button
            type="button"
            className="button button-green"
            onClick={onExitGame}
          >
             {t("Wyjdź")} </button>
        </div>
      </Modal>
    );
  }
  if (kind === "wifiJoinConfirm") {
    return (
      <Modal
        title={t("Dołącz do stołu")}
        subtitle={t("Gospodarz prosi o potwierdzenie wejścia gościa.")}
        onClose={onClose}
      >
        <div className="mp-section">
          <p>
             {t("Gość podał imię:")} <strong>{wifiJoinName ?? t("gościa")}</strong>
          </p>
          <div className="modal-actions">
            <button
              type="button"
              className="button button-green"
              onClick={onWifiJoinConfirm}
            >
               {t("Wpuść")} </button>
            <button
              type="button"
              className="button button-outline"
              onClick={onWifiJoinReject}
            >
               {t("Odrzuć")} </button>
          </div>
          <p className="mp-hint">
             {t("Odrzucenie = gość nie trafia do stołu i widzi komunikat o odmowie.")} </p>
        </div>
      </Modal>
    );
  }
  if (!kind) return null;
  if (kind === "appearance")
    return (
      <Modal
        title={t("Wygląd")}
        subtitle={t("Zapis zostaje na tym urządzeniu. Stół zobaczysz w grze.")}
        onClose={onClose}
      >
        <AppearancePicker settings={settings} onSettings={onSettings} />
        <button
          type="button"
          className="button button-green modal-primary"
          onClick={onClose}
        >
           {t("Gotowe")} <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "rules" && currentGameId === "pan")
    return (
      <Modal
        title={t("Pan: kto ostatni, ten zbiera litery.")}
        subtitle={t("Pozbądź się kart szybciej niż rywale. Kto zostanie z kartami, dostaje literę.")}
        onClose={onClose}
        wide
      >
        <PanRulesBody onClose={onClose} />
      </Modal>
    );
  if (kind === "rules" && currentGameId === "kierki")
    return (
      <Modal
        title={t("Kierki: unikaj kierów i damy pik.")}
        subtitle={t("Cztery osoby, 52 karty i 26 punktów w każdym rozdaniu. Kto zbierze najmniej, ten wygrywa.")}
        onClose={onClose}
        wide
      >
        <KierkiRulesBody onClose={onClose} />
      </Modal>
    );
  if (kind === "rules" && currentGameId === "memory")
    return (
      <Modal
        title={t("Memory: szukaj pary.")}
        subtitle={t("Odkryj dwie karty tej samej rangi i koloru.")}
        onClose={onClose}
        wide
      >
        <MemoryRulesBody onClose={onClose} />
      </Modal>
    );
  if (kind === "rules" && currentGameId === "connect")
    return (
      <Modal
        title={t("Connect: ułóż cztery w linii.")}
        subtitle={t("Wrzucaj żetony do kolumn planszy 7×6. Kto pierwszy ułoży cztery w linii, wygrywa.")}
        onClose={onClose}
        wide
      >
        <ConnectRulesBody onClose={onClose} />
      </Modal>
    );
  if (kind === "rules" && currentGameId === "statki")
    return (
      <Modal
        title={t("Statki: zatop całą flotę.")}
        subtitle={t("Plansza 10×10, flota 17 pól i jeden strzał na turę. Wygrywa ten, kto pierwszy zatopi wszystkie statki.")}
        onClose={onClose}
        wide
      >
        <StatkiRulesBody onClose={onClose} />
      </Modal>
    );
  if (kind === "rules" && currentGameId === "kolko")
    return (
      <Modal
        title={t("Kółko i Krzyżyk: trzy w linii.")}
        subtitle={t("Plansza 3×3, dwa znaki i seria do pięciu wygranych rund. Ustaw trzy swoje znaki w rzędzie, kolumnie albo po przekątnej.")}
        onClose={onClose}
        wide
      >
        <KolkoRulesBody onClose={onClose} />
      </Modal>
    );
  if (kind === "rules" && currentGameId === "warcaby")
    return (
      <Modal
        title={t("Warcaby: bicie obowiązkowe i lotne damki.")}
        subtitle={t("Klasyczne warcaby na planszy 8×8. Zbij wszystkie bierki przeciwnika albo zablokuj mu ruchy.")}
        onClose={onClose}
        wide
      >
        <WarcabyRulesBody onClose={onClose} />
      </Modal>
    );
  if (kind === "rules" && currentGameId === "wilki")
    return (
      <Modal
        title={t("Wilki i owca: 4 Wilki kontra 1 Owca.")}
        subtitle={t("Ciemne pola szachownicy 8×8. Owca ucieka za linię Wilków, Wilki zamykają jej drogę.")}
        onClose={onClose}
        wide
      >
        <WilkiRulesBody onClose={onClose} />
      </Modal>
    );
  if (kind === "rules" && currentGameId === "kropki")
    return (
      <Modal
        title={t("Kropki: otocz kropki przeciwnika pętlą.")}
        subtitle={t("Siatka skrzyżowań 20×20 (albo 15×15). Stawiaj kropki na zmianę i zamykaj własne w zamknięte pętle wokół kropek przeciwnika.")}
        onClose={onClose}
        wide
      >
        <KropkiRulesBody onClose={onClose} />
      </Modal>
    );
  if (kind === "rules" && currentGameId === "chinczyk")
    return (
      <Modal
        title={t("Chińczyk: pierwszy z pionkami w domu wygrywa.")}
        subtitle={t("Tor 52 pola, 4 pionki i jedna kostka. Wyjście z bazy po szóstce, bicie na torze i cztery osobne miejsca domu.")}
        onClose={onClose}
        wide
      >
        <ChinczykRulesBody onClose={onClose} />
      </Modal>
    );
  if (kind === "rules")
    return (
      <Modal
        title={t("Dobrze znać zasady.")}
        subtitle={t("Trzech graczy, 24 karty i jeden cel: tysiąc punktów.")}
        onClose={onClose}
        wide
      >
        <div className="dialog-tabs">
          <button
            className={rulesTab === "game" ? "active" : ""}
            onClick={() => setRulesTab("game")}
          >
             {t("Jak grać")} </button>
          <button
            className={rulesTab === "points" ? "active" : ""}
            onClick={() => setRulesTab("points")}
          >
             {t("Karty i punktacja")} </button>
        </div>
        {rulesTab === "game" ? (
          <div className="rules-list">
            <section>
              <span>01</span>
              <div>
                <h3>{t("Zacznij od licytacji")}</h3>
                <p>
                   {t("Każdy dostaje 7 kart, a 3 trafiają do musika. Pierwszy gracz obowiązkowo licytuje 100. Podbijaj o wielokrotność 10 lub pasuj. Po pasie nie wracasz do licytacji. Powyżej 120 możesz licytować tylko z meldunkiem, do 120 plus wartość swoich par (maks. 360).")} </p>
              </div>
            </section>
            <section>
              <span>02</span>
              <div>
                <h3>{t("Weź musik i ustal kontrakt")}</h3>
                <p>
                   {t("Zwycięzca bierze 3 odkryte karty z musika, oddaje po jednej karcie przeciwnikom i deklaruje ostateczną stawkę, nie niższą od wylicytowanej. Wszyscy mają po 8 kart.")} </p>
              </div>
            </section>
            <section>
              <span>03</span>
              <div>
                <h3>{t("Zbieraj lewy i melduj")}</h3>
                <p>
                   {t("Grający rozpoczyna. Musisz dołożyć do koloru i przebić, jeśli możesz. Bez koloru zagraj atu, jeśli je masz; przebij wyższym atutem, jeśli to możliwe. W pozostałych sytuacjach wybierz dowolną kartę. Zwycięzca lewy wychodzi do następnej.")} </p>
                <p>
                   {t("Król i dama w tym samym kolorze to meldunek. Gdy rozpoczynasz lewę jedną z tych kart, gra automatycznie dolicza meldunek i ustawia nowy kolor atutowy.")} </p>
              </div>
            </section>
            <section>
              <span>04</span>
              <div>
                <h3>{t("Dotrzymaj słowa")}</h3>
                <p>
                   {t("Zdobędziesz tyle punktów, ile zadeklarujesz? Kontrakt dodajemy do wyniku. Jeśli nie, odejmujemy go. Pozostali dostają zdobyte punkty zaokrąglone do dziesiątek (5 w górę). Od 800 punktów zdobywasz kolejne tylko jako grający. Wygrywa pierwszy gracz z co najmniej 1000 punktów.")} </p>
              </div>
            </section>
            <p className="rules-footnote">
               {t("Grający może rzucić bombę przed pierwszym ruchem: pierwsza bomba w partii jest bez konsekwencji, każda kolejna kosztuje go zadeklarowaną stawkę. Bez ponownego rozdawania. Przy jednoczesnym przekroczeniu 1000 pierwszeństwo ma grający, a następnie najwyższy wynik.")} </p>
            <p className="rules-footnote">
               {t("Gra przez Wi-Fi łączy graczy bezpośrednio, więc druga osoba widzi publiczny adres IP Twojego urządzenia. Karty nie przechodzą przez nasz serwer.")} </p>
          </div>
        ) : (
          <div className="points-guide">
            <h3>{t("Siła kart, od najwyższej")}</h3>
            <div className="rank-values">
              {(["A", "10", "K", "Q", "J", "9"] as Rank[]).map((rank) => (
                <div key={rank}>
                  <strong>{rank}</strong>
                  <span>{RANK_NAMES[rank]}</span>
                  <b>{CARD_POINTS[rank]}  {t("pkt")}</b>
                </div>
              ))}
            </div>
            <h3>{t("Meldunki")}</h3>
            <p className="muted-text">
               {t("Król + dama. Jeden kolor. Dodatkowe punkty.")} </p>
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
                      {MELD_POINTS[suit]} <small>{t("pkt")}</small>
                    </strong>
                  </div>
                ),
              )}
            </div>
            <p className="rules-footnote">
               {t("Wszystkie karty w talii są warte łącznie 120 punktów. Nowy meldunek zastępuje poprzedni atut.")} </p>
          </div>
        )}
        <button className="button button-green modal-primary" onClick={onClose}>
           {t("Wszystko jasne. Do gry")} <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "difficulty") {
    const options = (
      [
        [
          "easy",
          t("Częste pomyłki: szum w licytacji, co trzecia karta w ciemno, bomba prawie nigdy."),
        ],
        [
          "medium",
          t("Ta sama heurystyka z lekkim szumem decyzji. Bez pamięci kart."),
        ],
        ["hard", t("Wzorcowa gra stolika — bez taryfy ulgowej.")],
        [
          "master",
          t("Ostrzejsza licytacja, pamięć rozegranych kart, chłodna decyzja o bombie."),
        ],
        [
          "random",
          t("Każdy przeciwnik dostaje poziom wylosowany przy nowej grze."),
        ],
      ] as const
    );
    const pending =
      (gameDifficulty ?? "hard") !== settings.difficulty;
    return (
      <Modal
        title={t("Jak mocno grają przeciwnicy?")}
        subtitle={t("Poziom obowiązuje od nowej gry. Bieżące rozdanie dogrywasz po staremu.")}
        onClose={onClose}
      >
        <div
          className="difficulty-options"
          role="radiogroup"
          aria-label={t("Poziom przeciwników")}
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
              <strong>{t("Zmiana zadziała od nowej gry.")}</strong>{" "}
              {gameLevels && gameDifficulty === "random"
                ? `Teraz stolik gra: ${gameLevels
                    .slice(1)
                    .map((level) => AI_DIFFICULTY_LABELS[level])
                    .join(", ")}.`
                : null}
            </>
          ) : (
            t("Poziom zapisujemy w tej przeglądarce razem z pozostałymi ustawieniami.")
          )}
        </p>
        <button className="button button-green modal-primary" onClick={onClose}>
           {t("Wracam do stolika")} <ArrowRight size={16} />
        </button>
      </Modal>
    );
  }
  if (kind === "settings")
    return (
      <Modal
        title={t("Graj po swojemu.")}
        subtitle={t("Drobne ustawienia, większa przyjemność z gry.")}
        onClose={onClose}
      >
        <div className="setting-row">
          <div className="setting-label">
            <Volume2 size={20} />
            <div>
              <h3>{t("Dźwięki gry")}</h3>
              <p>{t("Subtelny dźwięk przy Twoich ruchach")}</p>
            </div>
          </div>
          <button
            className={`toggle ${settings.sound ? "on" : ""}`}
            role="switch"
            aria-checked={settings.sound}
            aria-label={t("Dźwięki gry")}
            onClick={() => onSettings({ ...settings, sound: !settings.sound })}
          >
            <span />
          </button>
        </div>
        <div className="setting-row vertical">
          <div className="setting-label">
            <Zap size={20} />
            <div>
              <h3>{t("Tempo przeciwników")}</h3>
              <p>{t("Dopasuj czas na zastanowienie")}</p>
            </div>
          </div>
          <div className="speed-options">
            {(
              [
                ["slow", t("Spokojne")],
                ["normal", t("Klasyczne")],
                ["fast", t("Szybkie")],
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
              <h3>{t("Wielkość kart")}</h3>
              <p>{t("Rozmiar Twoich kart na stole")}</p>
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
            aria-label={t("Wielkość kart")}
            onChange={(event) =>
              onSettings({
                ...settings,
                cardScale: Number(event.target.value),
              })
            }
          />
        </div>
        <p className="settings-note">
           {t("Ustawienia i stan stolika zapisujemy tylko w Twojej przeglądarce. Otwarte okno wstrzymuje ruchy przeciwników.")} </p>
        <button className="button button-green modal-primary" onClick={onClose}>
           {t("Wracam do stolika")} <ArrowRight size={16} />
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
        title={t("Wybierz grę.")}
        subtitle={t("Nowa partia albo powrót do stolika, przy którym przerwałeś.")}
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
                    {soon ? t("wkrótce") : active ? t("tu jesteś") : "gotowa"}
                  </span>
                </span>
                <p>{t(entry.tagline as MessageKey)}</p>
              </button>
            );
          })}
        </div>
        {switchBlocked && (
          <p className="settings-note" role="status">
             {t("Trwa sesja gry przez WiFi — wybór gry wróci po zakończeniu połączenia.")} </p>
        )}
        {pendingGame && (
          <div className="game-select-confirm" role="alert">
            <p>
               {t("Trwa nierozstrzygnięte rozdanie. Nowa gra otworzy stolik na nowo.")} </p>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={() => setPendingGame(null)}
              >
                 {t("Zostaję przy stole")} </button>
              <button
                type="button"
                className="button button-green"
                onClick={() => {
                  const id = pendingGame;
                  setPendingGame(null);
                  onSelectGame?.(id);
                }}
              >
                 {t("Przełącz grę")} <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}
      </Modal>
    );
  }
  if (kind === "panWifi") {
    const joined = panRole !== null;
    const manual = panAdvanced;
    return (
      <Modal
        title={t("Gra przez Wi-Fi")}
        subtitle={
          panConnected
            ? t("Połączono — stolik gry Pan: gospodarz, gość i AI.")
            : t("Krótki kod pokoju łączy Was automatycznie. Bez konta i bez serwera gier.")
        }
        onClose={onClose}
      >
        <div className="multiplayer-dialog">
          {panError && <div className="mp-error">{panError}</div>}

          {!joined && !manual && panMode === "host" && (
            <div className="mp-section">
              <label htmlFor="pan-host-name" className="mp-label">
                 {t("Twoje imię (gospodarz)")} </label>
              <input
                id="pan-host-name"
                type="text"
                maxLength={24}
                className="mp-input"
                value={panNameInput}
                onChange={(event) => setPanNameInput(event.target.value)}
                placeholder={t("np. Jan")}
              />
              <button
                type="button"
                className="button button-gold mp-button"
                disabled={!panNameInput.trim()}
                onClick={() => onPanHostCreate?.(panNameInput)}
              >
                <Server size={16} />
                <span>{t("Utwórz stół")}</span>
              </button>
              <p className="mp-hint">
                 {t("Dostaniesz 6-znakowy kod pokoju. Wolne miejsce przy stole zajmie AI.")} </p>
            </div>
          )}

          {!joined && !manual && panMode === "join" && (
            <div className="mp-section">
              <label htmlFor="pan-join-name" className="mp-label">
                 {t("Twoje imię")} </label>
              <input
                id="pan-join-name"
                type="text"
                maxLength={24}
                className="mp-input"
                value={panNameInput}
                onChange={(event) => setPanNameInput(event.target.value)}
                placeholder={t("np. Anna")}
              />
              <label htmlFor="pan-room-code" className="mp-label">
                 {t("Kod pokoju")} </label>
              <input
                id="pan-room-code"
                type="text"
                maxLength={6}
                className="mp-input mp-room-input"
                value={panJoinInput}
                onChange={(event) =>
                  setPanJoinInput(normalizeRoomCode(event.target.value))
                }
                placeholder={t("np. K7QW3P")}
                autoCapitalize="characters"
                spellCheck={false}
              />
              <button
                type="button"
                className="mp-scan-link"
                onClick={() => peerQrInputRef.current?.click()}
              >
                 {t("Zeskanuj QR z kodem")} </button>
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
                <span>{t("Dołącz")}</span>
              </button>
            </div>
          )}

          {!joined && manual && panMode === "host" && (
            <div className="mp-section">
              <label htmlFor="pan-host-name-manual" className="mp-label">
                 {t("Twoje imię (gospodarz)")} </label>
              <input
                id="pan-host-name-manual"
                type="text"
                maxLength={24}
                className="mp-input"
                value={panNameInput}
                onChange={(event) => setPanNameInput(event.target.value)}
                placeholder={t("np. Jan")}
              />
              <button
                type="button"
                className="button button-gold mp-button"
                disabled={!panNameInput.trim()}
                onClick={() => onPanHostCreateManual?.(panNameInput)}
              >
                <Server size={16} />
                <span>{t("Utwórz stół (kod ręczny)")}</span>
              </button>
            </div>
          )}

          {!joined && manual && panMode === "join" && (
            <div className="mp-section">
              <label htmlFor="pan-join-name-manual" className="mp-label">
                 {t("Twoje imię")} </label>
              <input
                id="pan-join-name-manual"
                type="text"
                maxLength={24}
                className="mp-input"
                value={panNameInput}
                onChange={(event) => setPanNameInput(event.target.value)}
                placeholder={t("np. Anna")}
              />
              <label htmlFor="pan-join-code-manual" className="mp-label">
                 {t("Kod stołu od gospodarza")} </label>
              <textarea
                id="pan-join-code-manual"
                className="mp-code-input"
                rows={3}
                value={panJoinInput}
                onChange={(event) => setPanJoinInput(event.target.value)}
                placeholder={t("WKLEJ KOD STOŁU")}
              />
              <button
                type="button"
                className="button button-gold mp-button"
                disabled={!panNameInput.trim() || !panJoinInput.trim()}
                onClick={() => onPanJoinManual?.(panNameInput, panJoinInput)}
              >
                <UserPlus size={16} />
                <span>{t("Dołącz (kod ręczny)")}</span>
              </button>
            </div>
          )}

          {panRole === "host" && panLinkKind === "peer" && (
            <div className="mp-section">
              <div className="mp-code-display">
                <strong>{t("Kod pokoju — podaj go drugiemu graczowi:")}</strong>
                {panRoomQr && (
                  <div className="mp-qr-container">
                    <img
                      src={panRoomQr}
                      alt={t("QR z kodem pokoju")}
                      className="mp-qr-image"
                    />
                    <p className="mp-qr-hint">
                       {t("Drugi gracz może zeskanować ten kod")} </p>
                  </div>
                )}
                <div className="mp-room-code" aria-label={t("Kod pokoju")}>
                  {panHostCode || "••••••"}
                </div>
                <button
                  type="button"
                  className="button button-outline mp-button"
                  onClick={() => onPanCopy?.(panHostCode)}
                  disabled={!panHostCode}
                >
                  <Copy size={16} />
                  <span>{t("Kopiuj kod")}</span>
                </button>
                {!panConnected && (
                  <p className="mp-hint">
                     {t("Czekam, aż drugi gracz wpisze ten kod. Połączenie nawiąże się samo.")} </p>
                )}
              </div>
            </div>
          )}

          {panRole === "host" && panLinkKind === "manual" && (
            <div className="mp-section">
              <div className="mp-code-display">
                <strong>{t("Kod pokoju (wyślij drugiemu graczowi):")}</strong>
                <div className="mp-code-row">
                  <textarea
                    className="mp-code-textarea"
                    readOnly
                    rows={4}
                    value={panHostCode}
                    aria-label={t("Kod pokoju")}
                    placeholder={t("Tworzę pokój…")}
                  />
                  <button
                    type="button"
                    className="icon-button mp-copy-btn"
                    onClick={() => onPanCopy?.(panHostCode)}
                    disabled={!panHostCode}
                    aria-label={t("Kopiuj kod pokoju")}
                  >
                    <Copy size={16} />
                  </button>
                </div>
              </div>
              {!panConnected && (
                <div className="mp-code-display">
                  <strong>{t("Kod odpowiedzi od gracza (wklej tutaj):")}</strong>
                  <textarea
                    className="mp-code-input"
                    rows={3}
                    value={panAnswerInput}
                    onChange={(event) => setPanAnswerInput(event.target.value)}
                    placeholder={t("WKLEJ KOD ODPOWIEDZI")}
                  />
                  <button
                    type="button"
                    className="button button-gold mp-button"
                    disabled={!panAnswerInput.trim()}
                    onClick={() => onPanSignalResponse?.(panAnswerInput)}
                  >
                     {t("Połącz")} </button>
                </div>
              )}
            </div>
          )}

          {panRole === "guest" && panLinkKind === "manual" && !panConnected && (
            <div className="mp-section">
              {panGuestAnswer ? (
                <div className="mp-code-display">
                  <strong>{t("Twój kod odpowiedzi (wyślij gospodarzowi):")}</strong>
                  <div className="mp-code-row">
                    <textarea
                      className="mp-code-textarea"
                      readOnly
                      rows={4}
                      value={panGuestAnswer}
                      aria-label={t("Kod odpowiedzi")}
                    />
                    <button
                      type="button"
                      className="icon-button mp-copy-btn"
                      onClick={() => onPanCopy?.(panGuestAnswer)}
                      aria-label={t("Kopiuj kod odpowiedzi")}
                    >
                      <Copy size={16} />
                    </button>
                  </div>
                  <p className="mp-hint">
                     {t("Gdy gospodarz wklei ten kod, stół ruszy automatycznie.")} </p>
                </div>
              ) : (
                <div className="mp-status connecting">
                  <Loader2 size={24} className="spin" />
                  <span>{t("Przygotowuję kod odpowiedzi…")}</span>
                </div>
              )}
            </div>
          )}

          {panRole === "guest" && panLinkKind === "peer" && !panConnected && (
            <div className="mp-status connecting">
              <Loader2 size={24} className="spin" />
              <span>{t("Łączę z pokojem")} {panHostCode || ""}…</span>
            </div>
          )}

          {panRole !== null && !panConnected && !panError && connectTimeout && (
            <p className="mp-hint">
               {t("Łączenie trwa dłużej niż minutę — sprawdź kod pokoju albo użyj ręcznego połączenia.")} </p>
          )}

          {panConnected && (
            <div className="mp-section">
              <div className="mp-status connected">
                <Check size={20} />
                <span>{t("Połączono")}</span>
              </div>
              {panPlayerNames.length > 0 && (
                <div className="mp-players">
                  <strong>{t("Przy stoliku:")}</strong>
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
                  ? t("Mam kod — dołączam")
                  : t("Nie mam kodu — tworzę stół")}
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
                ? t("Wróć do kodu pokoju")
                : t("Ręczne połączenie (zaawansowane)")}
            </button>
          )}

          <div className="modal-actions">
            <button
              type="button"
              className="button button-outline"
              onClick={panConnected ? (onPanLeave ?? onClose) : onClose}
            >
              {panConnected ? t("Zakończ grę") : t("Wróć")}
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  if (kind === "stats")
    return (
      <Modal
        title={t("Każde rozdanie się liczy.")}
        subtitle={t("Twoja historia przy tym stoliku, zapisana lokalnie.")}
        onClose={onClose}
      >
        <div className="stats-overview">
          <div>
            <Trophy size={24} />
            <strong>{stats.wins}</strong>
            <span>{t("Wygrane gry")}</span>
          </div>
          <div>
            <Crown size={24} />
            <strong>{stats.best}</strong>
            <span>{t("Najlepszy wynik")}</span>
          </div>
        </div>
        <div className="stat-line">
          <span>{t("Ukończone gry")}</span>
          <strong>{stats.games}</strong>
        </div>
        <div className="stat-line">
          <span>{t("Rozegrane rozdania")}</span>
          <strong>{stats.rounds}</strong>
        </div>
        <div className="stat-line">
          <span>{t("Skuteczność")}</span>
          <strong>
            {stats.games ? Math.round((stats.wins / stats.games) * 100) : 0}%
          </strong>
        </div>
        {!stats.rounds && (
          <p className="settings-note">
             {t("Pierwsze rozdanie przed Tobą. Spokojnie, każdy mistrz od czegoś zaczyna.")} </p>
        )}
        <button className="button button-green modal-primary" onClick={onClose}>
           {t("Gramy dalej")} <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "history")
    return (
      <Modal
        title={t("Tak to się rozegrało.")}
        subtitle={t("Ostatnie 100 wydarzeń z Twojej gry. Najnowsze na górze.")}
        onClose={onClose}
      >
        <div className="full-history">
          {[...game.log].reverse().map((event) => (
            <div key={event.id} className={`history-item event-${event.kind}`}>
              <span className="history-bullet" />
              <div>
                <small>{t("ROZDANIE")} {event.round}</small>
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
        title={t("Rzucić bombę?")}
        subtitle={t("Zrezygnujesz z rozdania, zanim zagrasz pierwszą kartę.")}
        onClose={onClose}
      >
        <p className="settings-note">
          {game.bombsUsed === 0
            ? t("To pierwsza bomba w tej partii: rozdanie kończy się bez punktów dla nikogo.")
            : t("To kolejna bomba w tej partii: kara -{bid} pkt dla Ciebie. Przeciwnicy dostają 0 pkt.", {
                bid: game.bid,
              })}
        </p>
        <div className="modal-actions">
          <button
            type="button"
            className="button button-outline"
            onClick={onClose}
          >
             {t("Zostaję przy kontrakcie")} </button>
          <button type="button" className="button button-gold" onClick={onBomb}>
             {t("Rzucam bombę")} <Bomb size={16} />
          </button>
        </div>
      </Modal>
    );
  if (kind === "lastTrick")
    return (
      <Modal
        title={t("Ostatnia lewa.")}
        subtitle={t("Takie karty pojawiły się na stole w poprzedniej lewie.")}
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
           {t("Wracam do gry")} <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "round" && game.result) {
    const over = game.phase === "gameOver";
    // Puchary 1-3 tylko w modalu konca partii, rangi wg punktow malejaco (1224).
    const roundRanks = over
      ? competitionRanks(
          game.playerNames.map((_, player) => game.scores[player]),
          "desc",
        )
      : null;
    const bombed = game.result.bombed === true;
    const bombPenalty = bombed ? game.result.changes[game.bidder] : 0;
    return (
      <Modal
        title={
          over
            ? game.winner === 0
              ? t("Ten tysiąc należy do Ciebie.")
              : t("{name} wygrywa tę partię.", {
                  name: game.playerNames[game.winner!] ?? "",
                })
            : bombed
              ? t("Rozdanie przerwane bombą.")
              : game.result.fulfilled
                ? t("Słowo się rzekło. I udało!")
                : t("Nie każde rozdanie jest nasze.")
        }
        subtitle={
          over
            ? t("Dziękujemy za dobrą grę. Masz ochotę na rewanż?")
            : bombed
              ? bombPenalty < 0
                ? t("Rozdanie {round} zakończone bombą: {name} kara {penalty} pkt, przeciwnicy 0 pkt.", {
                    round: game.round,
                    name: game.playerNames[game.bidder],
                    penalty: bombPenalty,
                  })
                : t("Rozdanie {round} zakończone bombą: bez punktów dla nikogo.", {
                    round: game.round,
                  })
              : t("Rozdanie {round} zakończone. {name}: {points} z zadeklarowanych {bid} punktów.", {
                  round: game.round,
                  name: game.playerNames[game.bidder],
                  points: game.result.points[game.bidder],
                  bid: game.bid,
                })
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
            <span>{t("Gracz")}</span>
            <span>{t("W rozdaniu")}</span>
            <span>{t("Zmiana")}</span>
            <span>{t("Wynik")}</span>
          </div>
          {game.playerNames.map((name, player) => (
            <div
              className={`round-table-row ${player === 0 ? "your-result" : ""}`}
              key={name}
            >
              <span className="trophy-row-lead">
                {roundRanks && (
                  <span
                    className={`trophy-slot ${trophyRank(roundRanks[player]) !== null ? "has-trophy" : ""}`}
                  >
                    {trophyRank(roundRanks[player]) !== null ? (
                      <TrophyIcon rank={roundRanks[player]} />
                    ) : (
                      <span className="trophy-rank">
                        {String(roundRanks[player]).padStart(2, "0")}
                      </span>
                    )}
                  </span>
                )}
                <strong className="trophy-row-name">
                  {name}
                  {player === game.bidder && (
                    <span className="bidder-marker" title={t("Grający")}>
                      <Crown size={12} />
                    </span>
                  )}
                </strong>
              </span>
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
          {over ? t("Zagrajmy jeszcze raz") : t("Następne rozdanie")}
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
          title={t("Gra przez Wi-Fi")}
          subtitle={t("Podaj kod pokoju — bez konta i bez wklejania długich kodów.")}
          onClose={onClose}
        >
          <div className="multiplayer-dialog">
            {mpPeerError && <div className="mp-error">{mpPeerError}</div>}
            {mpMode === "host" && (
              <div className="mp-section">
                <label htmlFor="mp-peer-name" className="mp-label">
                   {t("Twoje imię (gospodarz)")} </label>
                <input
                  id="mp-peer-name"
                  type="text"
                  maxLength={24}
                  className="mp-input"
                  value={mpPlayerName}
                  onChange={(event) => setMpPlayerName(event.target.value)}
                  placeholder={t("np. Jan")}
                />
                <button
                  type="button"
                  className="button button-gold mp-button"
                  disabled={!mpPlayerName.trim()}
                  onClick={() => onHostCreatePeer?.(mpPlayerName)}
                >
                  <Server size={16} />
                  <span>{t("Utwórz pokój")}</span>
                </button>
                <p className="mp-hint">
                   {t("Dostaniesz 6-znakowy kod. Wystarczy, że podasz go drugiemu graczowi.")} </p>
              </div>
            )}
            {mpMode === "join" && (
              <div className="mp-section">
                <label htmlFor="mp-peer-join-name" className="mp-label">
                   {t("Twoje imię")} </label>
                <input
                  id="mp-peer-join-name"
                  type="text"
                  maxLength={24}
                  className="mp-input"
                  value={mpPlayerName}
                  onChange={(event) => setMpPlayerName(event.target.value)}
                  placeholder={t("np. Anna")}
                />
                <label htmlFor="mp-peer-code" className="mp-label">
                   {t("Kod pokoju")} </label>
                <input
                  id="mp-peer-code"
                  type="text"
                  maxLength={6}
                  className="mp-input mp-room-input"
                  value={mpJoinCode}
                  onChange={(event) =>
                    setMpJoinCode(normalizeRoomCode(event.target.value))
                  }
                  placeholder={t("np. K7QW3P")}
                  autoCapitalize="characters"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="mp-scan-link"
                  onClick={() => peerQrInputRef.current?.click()}
                >
                   {t("Zeskanuj QR z kodem")} </button>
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
                  <span>{t("Dołącz")}</span>
                </button>
                <p className="mp-hint">
                   {t("6 znaków wielkimi literami. Litery 0/O i 1/I nie występują.")} </p>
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
                  ? t("Mam kod — dołączam")
                  : t("Nie mam kodu — tworzę pokój")}
              </button>
            </div>
            <button
              type="button"
              className="mp-advanced-toggle"
              onClick={() => setMpAdvanced(true)}
            >
               {t("Ręczne połączenie (zaawansowane)")} </button>
          </div>
        </Modal>
      );
    }
    // When already connected, show connected view. Closing this modal only
    // hides it — ending the session is an explicit "Opuść salonik" action.
    if (isMultiplayer && mpConnected) {
      return (
        <Modal
          title={t("Gra przez WiFi")}
          subtitle={t("Jesteś połączony z salonikiem.")}
          onClose={onClose}
        >
          <div className="multiplayer-dialog">
            <div className="mp-section mp-connected">
              <div className="mp-status connected">
                <Wifi size={24} />
                <span>{t("Połączono — gra w toku")}</span>
              </div>
              <div className="mp-players">
                <strong>{t("Przy stoliku:")}</strong>
                <ul>
                  {mpPlayerNames.map((name, idx) => (
                    <li key={idx}>
                      {name} {idx === 0 && t("(Gospodarz)")}
                      {idx === (isHost ? 0 : (mpPlayerId ?? 1)) && t(" (Ty)")}
                    </li>
                  ))}
                </ul>
              </div>
              <p className="mp-hint">
                {isHost
                  ? t("Jesteś gospodarzem. Gra się rozpocznie, gdy dołączą pozostali.")
                  : t("Oczekujesz na start gry od gospodarza.")}
              </p>
              <button
                className="button button-outline mp-button"
                onClick={onLeaveMultiplayer ?? onClose}
              >
                <RotateCcw size={16} />
                <span>{t("Opuść salonik")}</span>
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
        ? t("Oczekiwanie na dołączenie gracza...")
        : t("Łączenie z salonikiem...");
      const connectingStatus = mpError
        ? t("Błąd połączenia")
        : isHost
        ? t("Oczekiwanie na gracza...")
        : t("Łączenie...");
      // Human count selector for host only
      const humanOptions = [
        { value: 1, label: t("1 człowiek (2 AI)") },
        { value: 2, label: t("2 ludzie (1 AI)") },
        // { value: 3, label: "3 ludzie (0 AI)" }, // wymaga Fazy 5: własny serwer sygnalizacji WebRTC
      ];
      return (
        <Modal
          title={t("Gra przez WiFi")}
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
                   {t("Łączenie trwa dłużej niż minutę — sprawdź kod pokoju albo użyj ręcznego połączenia.")} </p>
              )}
              {/* Stan połączenia */}
              {isHost && (
                <div className="mp-connection-hint">
                  <strong>{t("Stan:")}</strong> {mpConnected ? t("Połączono") : t("Łączono...")}
                  {mpPendingSignal && !mpConnected && (
                    <>
                      <br />
                      <small>{t("Oczekujesz na kod odpowiedzi")}</small>
                    </>
                  )}
                </div>
              )}
              {/* Human count selector (host only) */}
              {isHost && (
                <div className="mp-human-count">
                  <strong>{t("Liczba graczy:")}</strong>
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
                    <span className="mp-human-note">{t("⚠ Tryb 3 ludzie wymaga Fazy 5 (prywatny serwer sygnalizacji)")}</span>
                  </select>
                  <span className="mp-human-hint">{t("⚠ Tryb 3 ludzie wymaga Fazy 5 (serwer sygnalizacji)")}</span>
                </div>
              )}
              {mpRoomCode && (
                <div className="mp-code-display">
                  <strong>{t("Kod pokoju — podaj go drugiemu graczowi:")}</strong>
                  {mpRoomQr && (
                    <div className="mp-qr-container">
                      <img
                        src={mpRoomQr}
                        alt={t("QR z kodem pokoju")}
                        className="mp-qr-image"
                      />
                      <p className="mp-qr-hint">
                         {t("Drugi gracz może zeskanować ten kod")} </p>
                    </div>
                  )}
                  <div className="mp-room-code" aria-label={t("Kod pokoju")}>
                    {mpRoomCode}
                  </div>
                  <button
                    type="button"
                    className="button button-outline mp-button"
                    onClick={() => onCopyRoomCode?.(mpRoomCode)}
                  >
                    <Copy size={16} />
                    <span>{t("Kopiuj kod")}</span>
                  </button>
                  <p className="mp-hint">
                     {t("Drugi gracz: „Gra przez Wi-Fi\" → „Dołącz\" i wpisuje ten kod.")} </p>
                </div>
              )}
              {isHost && mpPendingSignal && (
                <div className="mp-code-display">
                  <strong>{t("Twój kod salonika (kopiuj lub zeskanuj QR):")}</strong>
                  {mpOfferQr && (
                    <div className="mp-qr-container">
                      <img src={mpOfferQr} alt={t("QR kod zaproszenia")} className="mp-qr-image" />
                      <p className="mp-qr-hint">{t("Zeskanuj telefonem drugiego gracza")}</p>
                    </div>
                  )}
                  {mpOfferQr && !mpConnected && (
                    <p className="mp-qr-status">{t("Kod ważny do połączenia się z drugim graczem")}</p>
                  )}
                  <div className="mp-code-row">
                    <textarea
                      className="mp-code-textarea"
                      readOnly
                      value={JSON.stringify(mpPendingSignal)}
                      rows={4}
                      aria-label={t("Kod salonika do skopiowania")}
                    />
                    <button
                      className="icon-button mp-copy-btn"
                      onClick={onCopyOffer}
                      aria-label={t("Kopiuj kod")}
                    >
                      <Copy size={16} />
                    </button>
                  </div>
                  <p className="mp-hint">
                     {t("Prześlij ten kod drugiemu graczowi. On wklei go u siebie i wyśle kod odpowiedzi.")} </p>
                </div>
              )}
              {isHost && mpPendingSignal && !mpConnected && (
                <div className="mp-code-display">
                  <strong>{t("Kod odpowiedzi od gracza (wklej tutaj):")}</strong>
                  <textarea
                    className="mp-code-input"
                    value={mpAnswerCode}
                    onChange={(e) => setMpAnswerCode(e.target.value)}
                    placeholder={t("WKLEJ KOD ODPOWIEDZI TUTAJ")}
                    rows={3}
                    style={{ width: "100%", fontFamily: "monospace", fontSize: "12px" }}
                  />
                  <button
                    className="button button-gold mp-button"
                    onClick={() => onSignalResponse?.(mpAnswerCode)}
                    disabled={!mpAnswerCode.trim()}
                    style={{ marginTop: "8px" }}
                  >
                     {t("Przetwórz odpowiedź")} </button>
                </div>
              )}
              {!isHost && mpPendingSignal?.type === "answer" && !mpConnected && (
                <div className="mp-code-display">
                  <strong>{t("Twój kod odpowiedzi (kopiuj lub zeskanuj QR):")}</strong>
                  {mpAnswerQr && (
                    <div className="mp-qr-container">
                      <img src={mpAnswerQr} alt={t("QR kod odpowiedzi")} className="mp-qr-image" />
                      <p className="mp-qr-hint">{t("Zeskanuj telefonem gospodarza")}</p>
                    </div>
                  )}
                  <div className="mp-code-row">
                    <textarea
                      className="mp-code-textarea"
                      readOnly
                      value={JSON.stringify(mpPendingSignal)}
                      rows={4}
                      aria-label={t("Kod odpowiedzi do skopiowania")}
                    />
                    <button
                      className="icon-button mp-copy-btn"
                      onClick={onCopyAnswer}
                      aria-label={t("Kopiuj kod odpowiedzi")}
                    >
                      <Copy size={16} />
                    </button>
                  </div>
                  <p className="mp-hint">
                     {t("Prześlij ten kod gospodarzu salonika. Po wklejeniu u niego połączenie zostanie nawiązane.")} </p>
                </div>
              )}
              <button
                className="mp-advanced-toggle"
                type="button"
                onClick={() => setMpAdvanced(!mpAdvanced)}
              >
                {mpAdvanced
                  ? t("Wróć do kodu pokoju")
                  : t("Ręczne połączenie (zaawansowane)")}
              </button>
              <button
                className="button button-outline mp-button"
                onClick={onLeaveMultiplayer ?? onClose}
              >
                <RotateCcw size={16} />
                <span>{t("Anuluj")}</span>
              </button>
            </div>
          </div>
        </Modal>
      );
    }

    // Initial mode selection (host/join)
    return (
      <Modal
        title={t("Gra przez WiFi")}
        subtitle={t("Połącz się z innym graczem w tej samej sieci lub przez internet.")}
        onClose={onClose}
      >
        <div className="multiplayer-dialog">
          {mpMode === "host" && (
            <div className="mp-section">
              <label htmlFor="mp-host-name" className="mp-label">
                 {t("Twoje imię (jako gospodarz)")} </label>
              <input
                id="mp-host-name"
                type="text"
                maxLength={24}
                value={mpPlayerName}
                onChange={(e) => setMpPlayerName(e.target.value)}
                className="mp-input"
                placeholder={t("np. Jan")}
                autoFocus
              />
              <button
                className="button button-gold mp-button"
                onClick={() => onHostCreate?.(mpPlayerName)}
                disabled={!mpPlayerName.trim()}
              >
                <Server size={16} />
                <span>{t("Utwórz salonik")}</span>
              </button>
              <p className="mp-hint">
                 {t("Po utworzeniu otrzymasz kod do podzielenia się z graczem.")} </p>
            </div>
          )}

          {mpMode === "join" && (
            <div className="mp-section">
              <label htmlFor="mp-join-name" className="mp-label">
                 {t("Twoje imię")} </label>
              <input
                id="mp-join-name"
                type="text"
                maxLength={24}
                value={mpPlayerName}
                onChange={(e) => setMpPlayerName(e.target.value)}
                className="mp-input"
                placeholder={t("np. Anna")}
                autoFocus
              />
              <label htmlFor="mp-join-code" className="mp-label">
                 {t("Kod salonika")} </label>
              <div className="mp-join-code-row">
                <input
                  id="mp-join-code"
                  type="text"
                  value={mpJoinCode}
                  onChange={(e) => setMpJoinCode(e.target.value)}
                  className="mp-input mp-code-input"
                  placeholder={t("WKLEJ KOD TUTAJ")}
                  maxLength={4000}
                />
                <button
                  type="button"
                  className="icon-button mp-qr-scan-btn"
                  onClick={() => qrFileInputRef.current?.click()}
                  aria-label={t("Zeskanuj QR z pliku")}
                  title={t("Zeskanuj QR z obrazka")}
                >
                  <Scan size={16} />
                </button>
                <button
                  type="button"
                  className="icon-button mp-qr-scan-btn"
                  onClick={handleCameraScan}
                  aria-label={t("Zeskanuj QR kamerą")}
                  title={t("Zeskanuj QR kamerą")}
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
                <span>{t("Dołącz do salonika")}</span>
              </button>
              <p className="mp-hint">
                 {t("Wklej kod otrzymany od gospodarza lub zeskanuj QR.")} </p>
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
                 {t("Chcę stworzyć salonik")} </button>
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
                 {t("Chcę dołączyć do salonika")} </button>
            )}
          </div>
        </div>
      </Modal>
    );
  }
  return null;
}
