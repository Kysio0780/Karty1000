import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowRight,
  Check,
  Crosshair,
  Hand,
  RotateCcw,
  Ship,
  UsersRound,
  X,
} from "lucide-react";
import { type AIDifficulty, type Difficulty } from "../game";
import Modal from "../components/Modal";
import { TrophyIcon } from "../components/TrophyIcon";
import {
  chooseStatkiAIAction,
  createRandomFleet,
  STATKI_CELLS,
  STATKI_SIZE,
  statkiCanAddCell,
  statkiCanPlace,
  statkiFleet,
  statkiFleetCells,
  statkiHitsBy,
  statkiLabel,
  statkiReducer,
  statkiRemainingShips,
  statkiShipAt,
  statkiShipCells,
  statkiShotsBy,
  statkiSunkShips,
  statkiValidFleet,
  type StatkiAction,
  type StatkiGameState,
  type StatkiOrientation,
  type StatkiShip,
} from "./statki";
import { loadStatkiGame, saveStatkiGame } from "./storage";
import k5 from "../assets/statki/klasyczne/klasyczny-5.svg";
import k5Sunk from "../assets/statki/klasyczne/klasyczny-5-zatopiony.svg";
import k4 from "../assets/statki/klasyczne/klasyczny-4.svg";
import k4Sunk from "../assets/statki/klasyczne/klasyczny-4-zatopiony.svg";
import k3a from "../assets/statki/klasyczne/klasyczny-3a.svg";
import k3aSunk from "../assets/statki/klasyczne/klasyczny-3a-zatopiony.svg";
import k3b from "../assets/statki/klasyczne/klasyczny-3b-submarine.svg";
import k3bSunk from "../assets/statki/klasyczne/klasyczny-3b-submarine-zatopiony.svg";
import k2 from "../assets/statki/klasyczne/klasyczny-2.svg";
import k2Sunk from "../assets/statki/klasyczne/klasyczny-2-zatopiony.svg";
import s1 from "../assets/statki/ksztalty/k1.svg";
import s1Sunk from "../assets/statki/ksztalty/k1-zatopiony.svg";
import s2p from "../assets/statki/ksztalty/k2-prosty.svg";
import s2pSunk from "../assets/statki/ksztalty/k2-prosty-zatopiony.svg";
import s3p from "../assets/statki/ksztalty/k3-prosty.svg";
import s3pSunk from "../assets/statki/ksztalty/k3-prosty-zatopiony.svg";
import s3L from "../assets/statki/ksztalty/k3-L.svg";
import s3LSunk from "../assets/statki/ksztalty/k3-L-zatopiony.svg";
import s4I from "../assets/statki/ksztalty/k4-I.svg";
import s4ISunk from "../assets/statki/ksztalty/k4-I-zatopiony.svg";
import s4O from "../assets/statki/ksztalty/k4-O.svg";
import s4OSunk from "../assets/statki/ksztalty/k4-O-zatopiony.svg";
import s4T from "../assets/statki/ksztalty/k4-T.svg";
import s4TSunk from "../assets/statki/ksztalty/k4-T-zatopiony.svg";
import s4L from "../assets/statki/ksztalty/k4-L.svg";
import s4LSunk from "../assets/statki/ksztalty/k4-L-zatopiony.svg";
import s4S from "../assets/statki/ksztalty/k4-S.svg";
import s4SSunk from "../assets/statki/ksztalty/k4-S-zatopiony.svg";
import fxDym from "../assets/statki/efekty/dym-2.svg";
import fxOgien1 from "../assets/statki/efekty/ogien-1.svg";
import fxOgien2 from "../assets/statki/efekty/ogien-2.svg";
import imgKolo from "../assets/statki/efekty/kolo-ratunkowe.svg";
import imgPudlo from "../assets/statki/efekty/pudlo-kropka.svg";
import fwRakieta from "../assets/statki/efekty/rakieta.svg";
import fwK1 from "../assets/statki/efekty/fajerwerk-k1.svg";
import fwK2 from "../assets/statki/efekty/fajerwerk-k2.svg";
import fwK3 from "../assets/statki/efekty/fajerwerk-k3.svg";
import fwSerpA from "../assets/statki/efekty/serpentyna-a.svg";

const speedDelay = { slow: 1300, normal: 800, fast: 380 };
const SHOT_LOCK_MS = 900;
// Koniec partii — sekwencja: (1) animowane odsłonięcie planszy z pełną,
// odkrytą flotą zwycięzcy (1,8 s; reduced-motion: statyczna plansza 1,2 s),
// (2) dopiero potem fajerwerki v2 nad ocalałymi okrętami zwycięzcy,
// (3) modal wyniku.
const REVEAL_MS = 1800;
const REVEAL_REDUCED_MS = 1200;
// Fajerwerki v2 nad ocalałymi okrętami zwycięzcy: nad każdym okrętem rakieta
// (lot ~2 pola) i sekwencja rozbłysk k1 → wybuch k2 → gaśnięcie k3 (5,2 s na
// okręt); kolejne okręty odpalają co 0,9 s. Całkowity czas efektu rośnie
// o 0,3 s na dodatkowy okręt (pojedynczy okręt: pełne 5,2 s), maks. 6,4 s.
// Przy prefers-reduced-motion statyczny k2 widoczny 2,4 s. Klik zamyka efekt
// od razu; dopiero po nim pokazuje się modal wyniku.
const FX_SHOW_MS = 5200;
const FX_REDUCED_MS = 2400;
const FX_SHIP_STEP_MS = 900;
const FX_SHIP_TAIL_MS = 300;
const FX_MAX_MS = 6400;
// Koniec partii: blokada wejścia na czas pełnej sekwencji strzału (spadek
// 0,35 + trafienie 0,6 + zatopienie 0,6 + przytrzymanie ~0,5) = ~2,4 s.
const WIN_LOCK_MS = 2400;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/* ── Grafika Statków (assety v3): całe kadłuby 5/4/3/3/2 i 9 kształtów ──── */

type StatkiShipAsset = { base: string; sunk: string };

type StatkiShapeDef = {
  /** Szerokość i wysokość kadłuba w polach (bez 10-jednostkowego marginesu). */
  w: number;
  h: number;
  /** Zajęte pola [x = kolumna, y = wiersz] w orientacji pliku. */
  cells: [number, number][];
  asset: StatkiShipAsset;
};

type StatkiShipVisual = {
  asset: StatkiShipAsset;
  sunk: boolean;
  /** Wymiary assetu w polach (przed obrotem). */
  w: number;
  h: number;
  /** Wizualny prostokąt statku na planszy (pola: kolumna, wiersz, szer., wys.). */
  vcol: number;
  vrow: number;
  vw: number;
  vh: number;
  rot: 0 | 90 | 180 | 270;
  /** Odbicie lustrzane w poziomie (kształt Z = lustro pliku k4-S). */
  flip: boolean;
};

const STATKI_KLASYCZNE: Record<string, StatkiShipAsset> = {
  "klasyczny-5": { base: k5, sunk: k5Sunk },
  "klasyczny-4": { base: k4, sunk: k4Sunk },
  "klasyczny-3a": { base: k3a, sunk: k3aSunk },
  "klasyczny-3b-submarine": { base: k3b, sunk: k3bSunk },
  "klasyczny-2": { base: k2, sunk: k2Sunk },
};

const STATKI_KSZTALTY: Record<string, StatkiShapeDef> = {
  k1: { w: 1, h: 1, cells: [[0, 0]], asset: { base: s1, sunk: s1Sunk } },
  "k2-prosty": {
    w: 2,
    h: 1,
    cells: [[0, 0], [1, 0]],
    asset: { base: s2p, sunk: s2pSunk },
  },
  "k3-prosty": {
    w: 3,
    h: 1,
    cells: [[0, 0], [1, 0], [2, 0]],
    asset: { base: s3p, sunk: s3pSunk },
  },
  "k3-L": {
    w: 2,
    h: 2,
    cells: [[0, 0], [0, 1], [1, 1]],
    asset: { base: s3L, sunk: s3LSunk },
  },
  "k4-I": {
    w: 4,
    h: 1,
    cells: [[0, 0], [1, 0], [2, 0], [3, 0]],
    asset: { base: s4I, sunk: s4ISunk },
  },
  "k4-O": {
    w: 2,
    h: 2,
    cells: [[0, 0], [1, 0], [0, 1], [1, 1]],
    asset: { base: s4O, sunk: s4OSunk },
  },
  "k4-T": {
    w: 3,
    h: 2,
    cells: [[0, 0], [1, 0], [2, 0], [1, 1]],
    asset: { base: s4T, sunk: s4TSunk },
  },
  "k4-L": {
    w: 2,
    h: 3,
    cells: [[0, 0], [0, 1], [0, 2], [1, 2]],
    asset: { base: s4L, sunk: s4LSunk },
  },
  "k4-S": {
    w: 3,
    h: 2,
    cells: [[1, 0], [2, 0], [0, 1], [1, 1]],
    asset: { base: s4S, sunk: s4SSunk },
  },
};

type StatkiShipStyle = CSSProperties & Record<`--${string}`, string | number>;

const STATKI_ROTACJE = [0, 90, 180, 270] as const;
const STATKI_SHAPE_LIST = Object.values(STATKI_KSZTALTY);

/** Klucz kadłuba klasycznego na podstawie id statku albo długości. */
function statkiClassicKey(shipId: string, length: number): string {
  switch (shipId) {
    case "lotniskowiec":
      return "klasyczny-5";
    case "pancernik":
      return "klasyczny-4";
    case "krazownik":
      return "klasyczny-3a";
    case "okret-podwodny":
      return "klasyczny-3b-submarine";
    case "niszczyciel":
      return "klasyczny-2";
    default:
      break;
  }
  if (length >= 5) return "klasyczny-5";
  if (length === 4) return "klasyczny-4";
  if (length === 3) return "klasyczny-3a";
  return "klasyczny-2";
}

/** Geometryczny opis kadłuba klasycznego: prosty statek w rzędzie lub kolumnie. */
function statkiClassicVisual(
  shipId: string,
  cells: number[],
  sunk: boolean,
): StatkiShipVisual | null {
  if (cells.length === 0) return null;
  const rows = cells.map((cell) => Math.floor(cell / STATKI_SIZE));
  const cols = cells.map((cell) => cell % STATKI_SIZE);
  const row = Math.min(...rows);
  const col = Math.min(...cols);
  const vh = Math.max(...rows) - row + 1;
  const vw = Math.max(...cols) - col + 1;
  const horizontal = vh === 1;
  const len = horizontal ? vw : vh;
  const asset =
    STATKI_KLASYCZNE[statkiClassicKey(shipId, cells.length)] ??
    STATKI_KLASYCZNE["klasyczny-3a"];
  return {
    asset,
    sunk,
    w: len,
    h: 1,
    vcol: col,
    vrow: row,
    vw,
    vh,
    rot: horizontal ? 0 : 90,
    flip: false,
  };
}

/** Zajęte pola kształtu po odbiciu w poziomie i obrocie (kanonicznie, posortowane). */
function statkiShapeVariant(
  def: StatkiShapeDef,
  rot: (typeof STATKI_ROTACJE)[number],
  flip: boolean,
): string {
  let pts = def.cells.map(([x, y]) => [flip ? def.w - 1 - x : x, y]);
  const w = def.w;
  const h = def.h;
  if (rot === 90) pts = pts.map(([x, y]) => [h - 1 - y, x]);
  else if (rot === 180) pts = pts.map(([x, y]) => [w - 1 - x, h - 1 - y]);
  else if (rot === 270) pts = pts.map(([x, y]) => [y, w - 1 - x]);
  const minX = Math.min(...pts.map(([x]) => x));
  const minY = Math.min(...pts.map(([, y]) => y));
  return pts
    .map(([x, y]) => `${x - minX},${y - minY}`)
    .sort()
    .join("|");
}

/** Dobiera plik kształtu, obrót i ewentualne lustro do pól statku na planszy. */
function statkiShapeVisual(
  cells: number[],
  sunk: boolean,
): StatkiShipVisual | null {
  if (cells.length === 0) return null;
  const rows = cells.map((cell) => Math.floor(cell / STATKI_SIZE));
  const cols = cells.map((cell) => cell % STATKI_SIZE);
  const vrow = Math.min(...rows);
  const vcol = Math.min(...cols);
  const vh = Math.max(...rows) - vrow + 1;
  const vw = Math.max(...cols) - vcol + 1;
  const normalized = cells
    .map(
      (cell) =>
        `${(cell % STATKI_SIZE) - vcol},${Math.floor(cell / STATKI_SIZE) - vrow}`,
    )
    .sort()
    .join("|");
  for (const def of STATKI_SHAPE_LIST) {
    if (def.cells.length !== cells.length) continue;
    for (const flip of [false, true]) {
      for (const rot of STATKI_ROTACJE) {
        if (statkiShapeVariant(def, rot, flip) === normalized) {
          return {
            asset: def.asset,
            sunk,
            w: def.w,
            h: def.h,
            vcol,
            vrow,
            vw,
            vh,
            rot,
            flip,
          };
        }
      }
    }
  }
  // Zapas dla nietypowego kształtu (silnik dopuszcza tylko wieloklocki do 4 pól).
  const fallback = STATKI_KSZTALTY["k4-O"];
  return {
    asset: fallback.asset,
    sunk,
    w: fallback.w,
    h: fallback.h,
    vcol,
    vrow,
    vw,
    vh,
    rot: 0,
    flip: false,
  };
}

/** Kadłub v3: obrazek (W+0,2)×(H+0,2) kratki, wyśrodkowany na prostokącie
    wizualnym statku i obrócony wokół środka (pozycjonowanie liczone w CSS
    z szerokości siatki i odstępu między polami). */
function StatkiShipSprite({ visual }: { visual: StatkiShipVisual }) {
  return (
    <img
      className="statki-ship"
      src={visual.sunk ? visual.asset.sunk : visual.asset.base}
      alt=""
      aria-hidden="true"
      draggable={false}
      data-sunk={visual.sunk ? "true" : "false"}
      style={
        {
          "--vc": visual.vcol,
          "--vr": visual.vrow,
          "--vw": visual.vw,
          "--vh": visual.vh,
          "--w": visual.w,
          "--h": visual.h,
          "--rot": visual.rot,
          "--flip": visual.flip ? -1 : 1,
        } as StatkiShipStyle
      }
    />
  );
}

/** Dym nad trafionym, jeszcze żywym polem statku (klatka dym-2 + delikatne
    unoszenie w CSS; przy prefers-reduced-motion stoi nieruchomo). */
function StatkiFxDym() {
  return (
    <img
      className="statki-fx statki-fx-dym"
      src={fxDym}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

/** Pulsujące płomienie na zatopionym polu (naprzemienne klatki ogien-1/2). */
function StatkiFxOgien() {
  return (
    <>
      <img
        className="statki-fx statki-fx-ogien statki-fx-ogien-a"
        src={fxOgien1}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <img
        className="statki-fx statki-fx-ogien statki-fx-ogien-b"
        src={fxOgien2}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
    </>
  );
}

function StatkiKolo() {
  return (
    <img
      className="statki-buoy"
      src={imgKolo}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

function StatkiPudlo() {
  return (
    <img
      className="statki-pudlo"
      src={imgPudlo}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

/** Fajerwerki v2 nad jednym ocalałym okrętem zwycięzcy. Rakieta ze złotą
    smugą iskier startuje ze środka górnej krawędzi kadłuba (--vc/--vw,
    głowica w punkcie zaczepienia SVG), leci ~2 pola i tam następuje
    rozbłysk k1 → pełny wybuch k2 → gaśnięcie k3 (łącznie 5,2 s). Kolejne
    okręty startują co 0,9 s (--fw-delay przesuwa całą sekwencję). Wybuch
    jest radialny, więc pionowe kadłuby nie wymagają obrotu iskier.
    Serpentyna A zostaje wyłącznie jako statyczny dodatek przy
    prefers-reduced-motion (normalnie ukryta dla czytelności planszy). */
function StatkiFxFajerwerki({
  visual,
  delayMs = 0,
}: {
  visual: StatkiShipVisual;
  delayMs?: number;
}) {
  return (
    <div
      className="statki-fw"
      aria-hidden="true"
      style={
        {
          "--vc": visual.vcol,
          "--vr": visual.vrow,
          "--vw": visual.vw,
          "--vh": visual.vh,
          "--fw-delay": `${delayMs}ms`,
        } as StatkiShipStyle
      }
    >
      <img
        className="statki-fw-rocket"
        src={fwRakieta}
        alt=""
        draggable={false}
      />
      <div className="statki-fw-burst">
        <img className="statki-fw-img statki-fw-k1" src={fwK1} alt="" draggable={false} />
        <img className="statki-fw-img statki-fw-k2" src={fwK2} alt="" draggable={false} />
        <img className="statki-fw-img statki-fw-k3" src={fwK3} alt="" draggable={false} />
      </div>
      <div className="statki-fw-serp statki-fw-serp-a">
        <img className="statki-fw-wave" src={fwSerpA} alt="" draggable={false} />
      </div>
    </div>
  );
}

/** Pola wokół zatopionych statków (8 kierunków), z pominięciem pól zajętych
    przez statki oraz pól już ostrzelanych (trafień i pudeł). Koło ratunkowe
    pływa tylko na nietkniętej wodzie wokół wraku, a pudła zostają kropkami. */
function statkiBuoyCells(
  sunkShipsCells: number[][],
  excluded: Set<number>,
): Set<number> {
  const buoys = new Set<number>();
  for (const cells of sunkShipsCells) {
    for (const cell of cells) {
      const row = Math.floor(cell / STATKI_SIZE);
      const col = cell % STATKI_SIZE;
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dr === 0 && dc === 0) continue;
          const r = row + dr;
          const c = col + dc;
          if (r < 0 || r >= STATKI_SIZE || c < 0 || c >= STATKI_SIZE) continue;
          const n = r * STATKI_SIZE + c;
          if (!excluded.has(n)) buoys.add(n);
        }
      }
    }
  }
  return buoys;
}

export interface StatkiSnapshotPlayer {
  name: string;
  shipsLeft: number;
  hits: number;
  isHuman: boolean;
}

export interface StatkiSnapshotEvent {
  text: string;
  kind: string;
}

export interface StatkiSnapshot {
  players: StatkiSnapshotPlayer[];
  events: StatkiSnapshotEvent[];
}

const COLUMN_LETTERS = Array.from({ length: STATKI_SIZE }, (_, index) =>
  String.fromCharCode(65 + index),
);

export default function StatkiTable({
  playerName,
  difficulty,
  speed = "normal",
  onNewGame,
  onMenu,
  onProgressChange,
  onSnapshot,
  initialState,
  initialHumanSeats,
  link,
}: {
  playerName: string;
  difficulty: Difficulty;
  speed?: "slow" | "normal" | "fast";
  onNewGame: () => void;
  onMenu?: () => void;
  onProgressChange?: (inProgress: boolean) => void;
  onSnapshot?: (snapshot: StatkiSnapshot) => void;
  initialState?: StatkiGameState;
  initialHumanSeats?: number[];
  link?: {
    state: StatkiGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    send: (action: StatkiAction) => void;
  };
}) {
  const [localState, localDispatch] = useReducer(
    (previous: StatkiGameState, action: StatkiAction) =>
      statkiReducer(previous, action),
    undefined,
    () => initialState ?? loadStatkiGame(playerName, difficulty),
  );
  const humanSeat = link ? link.localSeat : (initialHumanSeats?.[0] ?? 0);
  const isGuestLink = !!link && link.localSeat !== 0;
  const [guestShips, setGuestShips] = useState<StatkiShip[]>([]);

  const base = link ? link.state : localState;
  // Gość w saloniku układa flotę lokalnie; dopiero SETUP wysyła ją hostowi.
  // useMemo trzyma referencję stabilną między renderami (efekt snapshotu i
  // animacje zależą od tożsamości stanu).
  const state = useMemo<StatkiGameState>(
    () =>
      isGuestLink && base.phase === "setup"
        ? {
            ...base,
            fleets: [
              base.fleets[0],
              {
                ships: guestShips,
                ready: base.fleets[humanSeat]?.ready ?? false,
              },
            ],
          }
        : base,
    [base, isGuestLink, guestShips, humanSeat],
  );

  useEffect(() => {
    if (!isGuestLink) {
      setGuestShips((current) => (current.length ? [] : current));
      return;
    }
    if (link?.state.phase !== "setup") {
      setGuestShips((current) => (current.length ? [] : current));
    }
  }, [isGuestLink, link?.state.phase]);

  const online = !link || link.connected;
  const isSetup = state.phase === "setup";
  const gameOver = state.phase === "gameOver";
  const myTurn = state.phase === "playing" && state.turn === humanSeat && online;
  // Tura przeciwnika: strzela/próbuje strzelać w naszą flotę. Wtedy aktywna
  // (rozjaśniona) jest własna plansza, a plansza strzałów jest przyciemniona.
  const rivalTurn =
    state.phase === "playing" && state.turn !== humanSeat && online;
  const opponentSeat = 1 - humanSeat;
  const fleet = state.fleets[humanSeat];
  const variant = state.variant;
  const specs = statkiFleet(variant);
  const fleetCells = statkiFleetCells(variant);

  const [armed, setArmed] = useState<string | null>(specs[0]?.id ?? null);
  const [orientation, setOrientation] = useState<StatkiOrientation>("h");
  const [hoverCell, setHoverCell] = useState<number | null>(null);
  const [saved, setSaved] = useState(true);
  const [locked, setLocked] = useState(false);
  const [modalShown, setModalShown] = useState(
    () => state.phase === "gameOver",
  );
  const lockTimerRef = useRef<number | undefined>(undefined);
  const lastShotRef = useRef<StatkiGameState["lastShot"]>(state.lastShot);

  const dispatch = useCallback(
    (action: StatkiAction) => {
      if (!link) {
        localDispatch(action);
        return;
      }
      if (!isGuestLink) {
        link.send(action);
        return;
      }
      if (action.type === "SETUP" || action.type === "READY") {
        link.send(action);
        return;
      }
      if (action.type === "SHOT") {
        // Strzały gościa w fazie gry idą do gospodarza (autorytatywny stan).
        link.send(action);
        return;
      }
      // Ustawianie floty gościa zostaje lokalne do chwili „Gotowy”.
      setGuestShips((current) => {
        const draft: StatkiGameState = {
          ...link.state,
          fleets: [
            link.state.fleets[0],
            {
              ships: current,
              ready: link.state.fleets[link.localSeat]?.ready ?? false,
            },
          ],
        };
        const next = statkiReducer(draft, action);
        return next.fleets[link.localSeat].ships;
      });
    },
    [link, isGuestLink],
  );

  useEffect(() => {
    if (link) return;
    setSaved(saveStatkiGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase === "playing");
  }, [state.phase, onProgressChange]);

  useEffect(() => {
    onSnapshot?.({
      players: state.playerNames.map((name, seat) => ({
        name,
        shipsLeft: statkiRemainingShips(state, seat),
        hits: statkiHitsBy(state, seat),
        isHuman: seat === humanSeat,
      })),
      events: state.log
        .slice(-6)
        .reverse()
        .map((event) => ({ text: event.text, kind: event.kind })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, humanSeat, onSnapshot]);

  // Blokada wejścia na czas animacji strzału (i pełnej sekwencji końca).
  const lastShot = state.lastShot;
  const statePhase = state.phase;
  useEffect(() => {
    if (!lastShot) {
      lastShotRef.current = null;
      return;
    }
    if (lastShotRef.current === lastShot) return;
    lastShotRef.current = lastShot;
    if (prefersReducedMotion()) {
      setLocked(false);
      return;
    }
    const delay = statePhase === "gameOver" ? WIN_LOCK_MS : SHOT_LOCK_MS;
    setLocked(true);
    if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
    lockTimerRef.current = window.setTimeout(() => {
      setLocked(false);
      lockTimerRef.current = undefined;
    }, delay);
    return () => {
      if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
    };
  }, [lastShot, statePhase]);

  useEffect(
    () => () => {
      if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
    },
    [],
  );

  // Koniec partii: najpierw animowane odsłonięcie planszy z pełną flotą
  // zwycięzcy (stan revealActive), dopiero po nim fajerwerki v2 nad ocalałymi
  // okrętami zwycięzcy (fxActive; rakieta + wybuch, 5,2 s na okręt, kolejne co
  // 0,9 s, maks. 6,4 s; klik zamyka od razu, przy reduced-motion statyczny
  // odpowiednik ~2,4 s), a na końcu modal wyniku. Efekt zależy WYŁĄCZNIE od
  // fazy (nie od tożsamości stanu) i timery trzyma ref: ponowny render albo
  // nowa referencja stanu nie może skasować timera i ustawić go od nowa.
  // Odtworzenie zapisu z gameOver (overHandledRef.start = true) pokazuje modal
  // od razu, bez efektu.
  const [revealActive, setRevealActive] = useState(false);
  const revealTimerRef = useRef<number | undefined>(undefined);
  const [fxActive, setFxActive] = useState(false);
  const fxTimerRef = useRef<number | undefined>(undefined);
  const fxActiveRef = useRef(false);
  const overHandledRef = useRef(state.phase === "gameOver");
  const finishGameOverFx = useCallback(() => {
    if (!fxActiveRef.current) return;
    fxActiveRef.current = false;
    if (fxTimerRef.current) {
      window.clearTimeout(fxTimerRef.current);
      fxTimerRef.current = undefined;
    }
    setFxActive(false);
    setModalShown(true);
  }, []);
  useEffect(() => {
    if (statePhase !== "gameOver") {
      if (revealTimerRef.current) {
        window.clearTimeout(revealTimerRef.current);
        revealTimerRef.current = undefined;
      }
      if (fxTimerRef.current) {
        window.clearTimeout(fxTimerRef.current);
        fxTimerRef.current = undefined;
      }
      fxActiveRef.current = false;
      overHandledRef.current = false;
      setRevealActive(false);
      setFxActive(false);
      setModalShown(false);
      return;
    }
    if (overHandledRef.current) return;
    overHandledRef.current = true;
    setModalShown(false);
    setFxActive(false);
    setRevealActive(true);
    // Czas fajerwerków zależy od liczby ocalałych okrętów zwycięzcy: kolejne
    // rakiety startują co 0,9 s, a modal czeka na koniec całej sekwencji.
    const winnerFleet =
      state.winner != null ? state.fleets[state.winner] : undefined;
    const survivors =
      winnerFleet?.ships.filter((ship) => !ship.sunk && ship.cells.length > 0)
        .length ?? 0;
    const reduce = prefersReducedMotion();
    const fxDuration = reduce
      ? FX_REDUCED_MS
      : Math.min(
          FX_MAX_MS,
          FX_SHOW_MS + Math.max(0, survivors - 1) * FX_SHIP_TAIL_MS,
        );
    const revealDuration = reduce ? REVEAL_REDUCED_MS : REVEAL_MS;
    if (revealTimerRef.current) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = undefined;
    }
    // Dopiero po odsłonięciu floty zwycięzcy startują fajerwerki.
    revealTimerRef.current = window.setTimeout(() => {
      revealTimerRef.current = undefined;
      setRevealActive(false);
      fxActiveRef.current = true;
      setFxActive(true);
      if (fxTimerRef.current) window.clearTimeout(fxTimerRef.current);
      fxTimerRef.current = window.setTimeout(
        () => finishGameOverFx(),
        fxDuration,
      );
    }, revealDuration);
  }, [statePhase, finishGameOverFx]);

  useEffect(
    () => () => {
      if (revealTimerRef.current) {
        window.clearTimeout(revealTimerRef.current);
        revealTimerRef.current = undefined;
      }
      if (fxTimerRef.current) {
        window.clearTimeout(fxTimerRef.current);
        fxTimerRef.current = undefined;
      }
    },
    [],
  );

  // Offline: AI strzela po zakończeniu animacji poprzedniego strzału.
  // Trafienie zostawia kolejkę przy AI, więc efekt odpala kolejny strzał.
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing" || state.turn === humanSeat) return;
    if (locked) return;
    const seat = state.turn;
    const level = (state.aiLevels?.[Math.max(0, seat - 1)] ??
      (state.aiDifficulty === "random" ? "hard" : state.aiDifficulty) ??
      "hard") as AIDifficulty;
    const action = chooseStatkiAIAction(state, seat, level);
    if (!action) return;
    const timer = window.setTimeout(
      () => localDispatch(action),
      Math.max(480, speedDelay[speed]),
    );
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeat, locked]);

  const allPlaced = statkiValidFleet(fleet.ships, variant);
  const waitingForOpponent =
    isSetup && fleet.ready && !state.fleets[opponentSeat].ready;
  const armedSpec = specs.find((ship) => ship.id === armed) ?? null;
  const armedShip = fleet.ships.find((ship) => ship.id === armed) ?? null;
  const previewCells =
    isSetup && armedSpec && hoverCell !== null && variant === "classic"
      ? (statkiShipCells(hoverCell, orientation, armedSpec.length) ?? [])
      : [];
  const previewValid =
    isSetup && armedSpec && hoverCell !== null
      ? variant === "classic"
        ? statkiCanPlace(
            fleet.ships,
            hoverCell,
            orientation,
            armedSpec.length,
            armedSpec.id,
          )
        : armedShip
          ? statkiCanAddCell(fleet.ships, armedShip, hoverCell)
          : statkiCanAddCell(fleet.ships, {
              id: armedSpec.id,
              name: armedSpec.name,
              length: armedSpec.length,
              cells: [],
              sunk: false,
            }, hoverCell)
      : false;

  function armNextShip(ships: StatkiShip[], skipId?: string) {
    const next = specs.find(
      (spec) =>
        spec.id !== skipId &&
        !ships.some((ship) => ship.id === spec.id && ship.cells.length >= spec.length),
    );
    setArmed(next?.id ?? null);
  }

  function selectShip(shipId: string) {
    setArmed(shipId);
  }

  function handleSetupCell(index: number) {
    if (!isSetup || fleet.ready || !online) return;
    const placed = statkiShipAt(fleet, index);
    if (variant === "classic") {
      if (placed) {
        dispatch({ type: "ROTATE", seat: humanSeat, shipId: placed.id });
        return;
      }
      if (!armedSpec) return;
      dispatch({
        type: "PLACE",
        seat: humanSeat,
        shipId: armedSpec.id,
        start: index,
        orientation,
      });
      const nextShips = [
        ...fleet.ships.filter((ship) => ship.id !== armedSpec.id),
        {
          id: armedSpec.id,
          name: armedSpec.name,
          length: armedSpec.length,
          cells: statkiShipCells(index, orientation, armedSpec.length) ?? [],
          sunk: false,
        },
      ];
      armNextShip(nextShips, armedSpec.id);
      return;
    }
    // Wariant kształtów: klik dodaje pole do uzbrojonego statku, klik w jego
    // pole usuwa; klik w cudzy statek tylko go uzbraja.
    if (placed) {
      if (placed.id === armed) {
        dispatch({
          type: "REMOVE_CELL",
          seat: humanSeat,
          shipId: placed.id,
          cell: index,
        });
      } else {
        setArmed(placed.id);
      }
      return;
    }
    if (!armedSpec) return;
    const current = armedShip;
    if (current && current.cells.length >= current.length) {
      armNextShip(fleet.ships, current.id);
      return;
    }
    dispatch({
      type: "ADD_CELL",
      seat: humanSeat,
      shipId: armedSpec.id,
      cell: index,
    });
    if (current && current.cells.length + 1 >= armedSpec.length) {
      armNextShip(fleet.ships, armedSpec.id);
    }
  }

  function placeRandom() {
    if (!isSetup || fleet.ready || !online) return;
    if (isGuestLink) {
      setGuestShips(createRandomFleet(Math.random, variant));
      setArmed(null);
      return;
    }
    dispatch({ type: "RANDOMIZE", seat: humanSeat });
    setArmed(null);
  }

  function confirmReady() {
    if (!isSetup || fleet.ready || !allPlaced) return;
    if (isGuestLink) {
      dispatch({ type: "SETUP", seat: humanSeat, ships: fleet.ships });
    } else {
      dispatch({ type: "READY", seat: humanSeat });
    }
  }

  /**
   * Usuwa umieszczony statek z planszy (w obu wariantach floty i u gościa
   * w saloniku). Arming innego statku zostaje nietknięty; jeśli usunięty
   * statek był uzbrojony, arming jest czyszczony.
   */
  function removePlacedShip(shipId: string) {
    if (!isSetup || fleet.ready || !online) return;
    const target = fleet.ships.find((ship) => ship.id === shipId);
    if (!target || target.cells.length === 0) return;
    dispatch({ type: "UNPLACE", seat: humanSeat, shipId });
    setHoverCell(null);
    setArmed((current) => (current === shipId ? null : current));
  }

  /** Klik w wiersz listy: umieszczony statek zdejmuje z planszy, wolny uzbraja. */
  function handleFleetRowClick(shipId: string) {
    if (!isSetup || fleet.ready || !online) return;
    const target = fleet.ships.find((ship) => ship.id === shipId);
    if (target && target.cells.length > 0) {
      removePlacedShip(shipId);
      return;
    }
    selectShip(shipId);
  }

  function handleShot(index: number) {
    if (!myTurn || locked || !online) return;
    // Blokujemy tylko powtórkę własnego strzału — strzał przeciwnika w to
    // samo pole (na jego planszy) nie może odbierać nam tego pola.
    if (
      state.shots.some(
        (shot) => shot.seat === humanSeat && shot.index === index,
      )
    ) {
      return;
    }
    dispatch({ type: "SHOT", seat: humanSeat, index });
  }

  const humanStatus = gameOver
    ? "Koniec gry"
    : isSetup
      ? fleet.ready
        ? "Flota gotowa"
        : "Układasz flotę"
      : myTurn
        ? "Twój strzał"
        : `Strzela: ${state.playerNames[state.turn]}`;

  const resultTitle = gameOver
    ? `Wygrana: ${state.playerNames[state.winner ?? 0]}`
    : "";
  const resultSubtitle = gameOver ? "Cała flota przeciwnika zatopiona." : "";
  const winnerSeat = state.winner ?? 0;
  const winnerRevealShips = gameOver
    ? (state.fleets[winnerSeat]?.ships ?? []).filter(
        (ship) => ship.cells.length > 0,
      )
    : [];
  const rowOrder =
    state.winner !== null ? [state.winner, 1 - state.winner] : [0, 1];

  function renderOwnBoard(active: boolean) {
    // Na własnej flocie rysujemy wyłącznie strzały przeciwnika (seat !== humanSeat).
    const rivalShots = state.shots.filter((entry) => entry.seat !== humanSeat);
    const rivalHitSet = new Set(
      rivalShots.filter((entry) => entry.hit).map((entry) => entry.index),
    );
    const ownOccupied = new Set<number>();
    fleet.ships.forEach((ship) =>
      ship.cells.forEach((cell) => ownOccupied.add(cell)),
    );
    rivalHitSet.forEach((cell) => ownOccupied.add(cell));
    const rivalShotCells = new Set(rivalShots.map((entry) => entry.index));
    const ownBuoys = statkiBuoyCells(
      fleet.ships.filter((ship) => ship.sunk).map((ship) => ship.cells),
      new Set([...ownOccupied, ...rivalShotCells]),
    );
    const ownShipOverlays = fleet.ships.map((ship) => {
      const visual =
        variant === "classic"
          ? statkiClassicVisual(ship.id, ship.cells, ship.sunk)
          : statkiShapeVisual(ship.cells, ship.sunk);
      if (!visual) return null;
      return <StatkiShipSprite key={`own-${ship.id}`} visual={visual} />;
    });
    // Fajerwerki tylko nad ocalałymi okrętami zwycięzcy — na jego własnej
    // planszy (przegrany ma tu swoją flotę, bez fajerwerków).
    const showOwnFireworks =
      gameOver && state.winner === humanSeat && fxActive;
    const ownFireworks = showOwnFireworks
      ? fleet.ships
          .filter((ship) => !ship.sunk && ship.cells.length > 0)
          .map((ship, index) => {
            const visual =
              variant === "classic"
                ? statkiClassicVisual(ship.id, ship.cells, false)
                : statkiShapeVisual(ship.cells, false);
            return visual ? (
              <StatkiFxFajerwerki
                key={`fw-own-${ship.id}`}
                visual={visual}
                delayMs={index * FX_SHIP_STEP_MS}
              />
            ) : null;
          })
      : null;
    return (
      <div
        className={`statki-board statki-board-own ${
          active ? "is-active" : "is-idle"
        }`}
        aria-label="Twoja flota"
      >
        <div className="statki-board-columns" aria-hidden="true">
          <span />
          {COLUMN_LETTERS.map((letter) => (
            <span key={letter}>{letter}</span>
          ))}
        </div>
        <div className="statki-board-main">
          <div className="statki-board-rows" aria-hidden="true">
            {Array.from({ length: STATKI_SIZE }, (_, row) => (
              <span key={row}>{row + 1}</span>
            ))}
          </div>
          <div
            className="statki-grid"
            role="grid"
            aria-label="Twoja plansza 10 na 10"
          >
            <div className="statki-ships" aria-hidden="true">
              {ownShipOverlays}
            </div>
            {Array.from({ length: STATKI_CELLS }, (_, index) => {
              const ship = statkiShipAt(fleet, index);
              const shot = rivalShots.find((entry) => entry.index === index);
              const showBuoy = ownBuoys.has(index);
              const isPreview = previewCells.includes(index);
              const classes = [
                "statki-cell",
                ship ? "has-ship" : "",
                shot?.hit ? "is-hit" : "",
                shot && !shot.hit ? "is-miss" : "",
                ship?.sunk ? "is-sunk" : "",
                isPreview ? "is-preview" : "",
                isPreview && !previewValid ? "is-preview-invalid" : "",
                variant === "shapes" &&
                isSetup &&
                hoverCell === index &&
                !ship
                  ? previewValid
                    ? "is-preview"
                    : "is-preview-invalid"
                  : "",
                state.lastShot &&
                state.lastShot.seat !== humanSeat &&
                state.lastShot.index === index
                  ? "is-last-shot is-rival-shot"
                  : "",
              ]
                .filter(Boolean)
                .join(" ");
              const label = statkiLabel(index);
              // Na polach statku trafienie pokazuje dym (żywу okręt) albo
              // płomienie (zatopiony); na pustej wodzie — koło lub kropkę pudła.
              const content = ship ? (
                ship.sunk ? (
                  <StatkiFxOgien />
                ) : shot?.hit ? (
                  <StatkiFxDym />
                ) : null
              ) : showBuoy ? (
                <StatkiKolo />
              ) : shot ? (
                <StatkiPudlo />
              ) : null;
              if (isSetup && !fleet.ready) {
                return (
                  <button
                    key={index}
                    type="button"
                    className={classes}
                    role="gridcell"
                    aria-label={
                      ship
                        ? variant === "classic"
                          ? `${label}: obróć ${ship.name}`
                          : `${label}: ${ship.name}`
                        : `${label}: ustaw statek`
                    }
                    onClick={() => handleSetupCell(index)}
                    onMouseEnter={() => setHoverCell(index)}
                    onMouseLeave={() =>
                      setHoverCell((current) =>
                        current === index ? null : current,
                      )
                    }
                    onFocus={() => setHoverCell(index)}
                    onBlur={() => setHoverCell(null)}
                  >
                    {content}
                  </button>
                );
              }
              return (
                <div
                  key={index}
                  className={classes}
                  role="gridcell"
                  aria-label={
                    shot
                      ? `${label}: ${shot.hit ? "trafienie" : "pudło"}`
                      : ship
                        ? `${label}: ${ship.name}`
                        : label
                  }
                >
                  {content}
                </div>
              );
            })}
            {ownFireworks && (
              <div className="statki-fw-layer" aria-hidden="true">
                {ownFireworks}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  function renderTrackingBoard(active: boolean) {
    // Plansza „Strzały” pokazuje wyłącznie strzały gracza (seat === humanSeat).
    const myShots = statkiShotsBy(state, humanSeat);
    // Statek zatopiony: wszystkie jego pola są trafione, a ostatni strzał ma
    // flagę `sunk`. Zatopienie rozpoznajemy po shipId, bez ujawniania pól,
    // w które nie strzelono.
    const sunkShipIds = new Set(
      myShots
        .filter((entry) => entry.sunk && entry.shipId)
        .map((entry) => entry.shipId as string),
    );
    // Zatopione okręty przeciwnika: komplet trafień z danym shipId to cała
    // flota tego statku (zatopienie = wszystkie pola trafione). Rysujemy je
    // jako zniszczone modele/moduły z ogniem; nietknięte i żywe pozostają
    // ukryte pod wodą.
    const sunkEnemyShips = [...sunkShipIds]
      .map((shipId) => ({
        id: shipId,
        name: "",
        cells: myShots
          .filter((entry) => entry.hit && entry.shipId === shipId)
          .map((entry) => entry.index),
        sunk: true,
      }))
      .filter((ship) => ship.cells.length > 0);
    // Po końcu partii (gameOver) ujawniamy PEŁNĄ flotę przeciwnika: ocalałe
    // okręty w normalnym wyglądzie, zatopione jako wraki z ogniem. W trakcie
    // gry nadal widać wyłącznie zatopione (odtworzone z trafień).
    const revealedEnemyShips = gameOver
      ? (state.fleets[opponentSeat]?.ships ?? [])
          .filter((ship) => ship.cells.length > 0)
          .map((ship) => ({
            id: ship.id,
            name: ship.name,
            cells: ship.cells,
            sunk: ship.sunk,
          }))
      : sunkEnemyShips;
    const trackingHitSet = new Set(
      myShots.filter((entry) => entry.hit).map((entry) => entry.index),
    );
    // Koła tylko na nieostrzelanej wodzie wokół wraków: pudła zostają kropkami,
    // a pola okrętów (także ocalałych po gameOver) są wyłączone.
    const trackingShotCells = new Set(myShots.map((entry) => entry.index));
    const trackingOccupied = new Set<number>();
    revealedEnemyShips.forEach((ship) =>
      ship.cells.forEach((cell) => trackingOccupied.add(cell)),
    );
    const trackingBuoys = statkiBuoyCells(
      revealedEnemyShips.filter((ship) => ship.sunk).map((ship) => ship.cells),
      new Set([...trackingHitSet, ...trackingShotCells, ...trackingOccupied]),
    );
    const trackingShipOverlays = revealedEnemyShips.map((ship) => {
      const visual =
        state.variant === "classic"
          ? statkiClassicVisual(ship.id, ship.cells, ship.sunk)
          : statkiShapeVisual(ship.cells, ship.sunk);
      if (!visual) return null;
      return <StatkiShipSprite key={`foe-${ship.id}`} visual={visual} />;
    });
    const revealedEnemyShipAt = (index: number) =>
      gameOver
        ? revealedEnemyShips.find((ship) => ship.cells.includes(index))
        : undefined;
    // Fajerwerki nad ocalałymi okrętami zwycięzcy widocznymi na planszy strzałów
    // (u przegranego to flota przeciwnika; u zwycięzcy flota przeciwnika jest
    // w całości zatopiona, więc nic tu nie wybucha).
    const showEnemyFireworks =
      gameOver && state.winner === opponentSeat && fxActive;
    const enemyFireworks = showEnemyFireworks
      ? revealedEnemyShips
          .filter((ship) => !ship.sunk)
          .map((ship, index) => {
            const visual =
              state.variant === "classic"
                ? statkiClassicVisual(ship.id, ship.cells, false)
                : statkiShapeVisual(ship.cells, false);
            return visual ? (
              <StatkiFxFajerwerki
                key={`fw-foe-${ship.id}`}
                visual={visual}
                delayMs={index * FX_SHIP_STEP_MS}
              />
            ) : null;
          })
      : null;
    return (
      <div
        className={`statki-board statki-board-tracking ${
          active ? "is-active" : "is-idle"
        }`}
        aria-label="Plansza strzałów"
      >
        <div className="statki-board-columns" aria-hidden="true">
          <span />
          {COLUMN_LETTERS.map((letter) => (
            <span key={letter}>{letter}</span>
          ))}
        </div>
        <div className="statki-board-main">
          <div className="statki-board-rows" aria-hidden="true">
            {Array.from({ length: STATKI_SIZE }, (_, row) => (
              <span key={row}>{row + 1}</span>
            ))}
          </div>
          <div
            className="statki-grid"
            role="grid"
            aria-label="Plansza przeciwnika 10 na 10"
          >
            <div className="statki-ships" aria-hidden="true">
              {trackingShipOverlays}
            </div>
            {Array.from({ length: STATKI_CELLS }, (_, index) => {
              const shot = myShots.find((entry) => entry.index === index);
              const showBuoy = trackingBuoys.has(index);
              // Pole ujawnionego okrętu przeciwnika (tylko po gameOver).
              const shipHere = revealedEnemyShipAt(index);
              const sunkHere = shipHere
                ? shipHere.sunk
                : !!shot?.hit &&
                  !!shot.shipId &&
                  sunkShipIds.has(shot.shipId);
              const classes = [
                "statki-cell",
                "statki-cell-target",
                shipHere ? "has-ship" : "",
                shot?.hit ? "is-hit" : "",
                shot && !shot.hit ? "is-miss" : "",
                shot?.sunk ? "is-just-sunk" : "",
                sunkHere ? "is-sunk" : "",
                !shot && myTurn && !locked && online ? "is-aim" : "",
                state.lastShot &&
                state.lastShot.seat === humanSeat &&
                state.lastShot.index === index
                  ? "is-last-shot"
                  : "",
              ]
                .filter(Boolean)
                .join(" ");
              const label = statkiLabel(index);
              return (
                <button
                  key={index}
                  type="button"
                  className={classes}
                  role="gridcell"
                  aria-label={
                    shipHere
                      ? `${label}: ${
                          sunkHere
                            ? "zatopiony statek"
                            : shot?.hit
                              ? `trafienie w ${shipHere.name}`
                              : `statek: ${shipHere.name}`
                        }`
                      : shot
                        ? `${label}: ${
                            sunkHere
                              ? "zatopiony statek"
                              : shot.hit
                                ? "trafienie"
                                : "pudło"
                          }`
                        : `${label}: strzał`
                  }
                  aria-disabled={shot ? "true" : undefined}
                  disabled={!myTurn || locked || !!shot || !online}
                  onClick={() => handleShot(index)}
                >
                  {shipHere && !shipHere.sunk ? (
                    shot?.hit ? (
                      <StatkiFxDym />
                    ) : null
                  ) : sunkHere ? (
                    <StatkiFxOgien />
                  ) : showBuoy ? (
                    <StatkiKolo />
                  ) : shot?.hit ? (
                    <span
                      className="statki-mark statki-mark-hit"
                      aria-hidden="true"
                    />
                  ) : shot ? (
                    <StatkiPudlo />
                  ) : null}
                </button>
              );
            })}
            {enemyFireworks && (
              <div className="statki-fw-layer" aria-hidden="true">
                {enemyFireworks}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Panel układania floty: lista statków, przełącznik orientacji i przyciski
  // „Losuj rozmieszczenie”/„Gotowy”. Musi leżeć w .play-column (globalna
  // reguła ukrywa .game-aside), więc renderujemy go w .statki-setup-stage.
  const setupPanel = (
    <section className="statki-setup-panel" aria-label="Układanie floty">
      <div className="statki-setup-panel-head">
        <h2>Twoja flota</h2>
        <Ship size={16} aria-hidden="true" />
      </div>
      <div className="statki-fleet-list">
        {specs.map((spec) => {
          const ship = fleet.ships.find((entry) => entry.id === spec.id);
          const built = ship?.cells.length ?? 0;
          const isArmed = armed === spec.id;
          const placedOnBoard = built > 0;
          return (
            <div
              key={spec.id}
              className={`statki-fleet-row${placedOnBoard ? " is-placed" : ""}${
                ship?.sunk ? " is-sunk" : ""
              }${isArmed ? " is-armed" : ""}`}
            >
              <button
                type="button"
                className="statki-fleet-main"
                onClick={() => handleFleetRowClick(spec.id)}
                disabled={fleet.ready || !online}
                aria-pressed={placedOnBoard ? undefined : isArmed}
                aria-label={
                  placedOnBoard
                    ? `Zdejmij statek z planszy: ${spec.name}`
                    : undefined
                }
              >
                <span
                  className="statki-fleet-bar"
                  style={{ "--ship-len": spec.length } as CSSProperties}
                  aria-hidden="true"
                />
                <span className="statki-fleet-name">
                  {spec.name}
                  <span className="statki-fleet-meta">
                    {spec.length} pól ·{" "}
                    {placedOnBoard
                      ? `${built}/${spec.length} pól`
                      : "do ułożenia"}
                  </span>
                </span>
                <span className="statki-fleet-status" aria-hidden="true">
                  {built >= spec.length ? "✓" : "—"}
                </span>
              </button>
              {placedOnBoard && (
                <button
                  type="button"
                  className="statki-fleet-remove"
                  onClick={() => removePlacedShip(spec.id)}
                  disabled={fleet.ready || !online}
                  aria-label={`Usuń statek z planszy: ${spec.name}`}
                  title="Usuń z planszy"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="statki-setup-controls">
        {variant === "classic" && (
          <div
            className="statki-orientation"
            role="group"
            aria-label="Ustawienie statku"
          >
            <button
              type="button"
              className={orientation === "h" ? "is-active" : ""}
              onClick={() => setOrientation("h")}
              disabled={fleet.ready}
              aria-pressed={orientation === "h"}
            >
              Poziomo
            </button>
            <button
              type="button"
              className={orientation === "v" ? "is-active" : ""}
              onClick={() => setOrientation("v")}
              disabled={fleet.ready}
              aria-pressed={orientation === "v"}
            >
              Pionowo
            </button>
          </div>
        )}
        <div className="statki-setup-actions">
          <button
            type="button"
            className="button button-outline"
            onClick={placeRandom}
            disabled={fleet.ready || !online}
          >
            Losuj rozmieszczenie
          </button>
          <button
            type="button"
            className="button button-gold"
            onClick={confirmReady}
            disabled={!allPlaced || fleet.ready || !online}
            aria-disabled={!allPlaced || fleet.ready || !online}
          >
            Gotowy <Check size={15} />
          </button>
        </div>
        <p className="statki-hint">
          {fleet.ready
            ? waitingForOpponent
              ? "Czekam na drugiego gracza…"
              : "Flota gotowa."
            : variant === "classic"
              ? "Kliknij statek z listy, potem pole na planszy. Kliknięcie ustawionego statku na planszy obraca go, a „×” przy nazwie usuwa go z planszy."
              : "Klikaj pola, żeby budować statek — każde kolejne pole musi dotykać poprzednich bokiem. Kliknięcie pola statku usuwa je, a „×” przy nazwie usuwa cały statek z planszy."}
        </p>
      </div>
    </section>
  );

  return (
    <div className={`game-layout statki-layout statki-phase-${state.phase}`}>
      <section className="play-column" aria-label="Stół do gry w Statki">
        <div className="section-heading">
          <h2>
            Twój stolik<span className="table-mode">Statki</span>
          </h2>
          <span className="round-number">
            {isSetup ? "Układanie floty" : `Strzały ${state.moveCount}`}
          </span>
        </div>

        {/* W fazie układania chowamy plakietkę przeciwnika — wraca w playing. */}
        {!isSetup && (
          <div className="statki-opponent-strip">
            <span className="avatar avatar-1 avatar-small" aria-hidden="true">
              <Ship size={17} strokeWidth={1.5} />
            </span>
            <div>
              <strong>{state.playerNames[opponentSeat]}</strong>
              <span>
                {statkiRemainingShips(state, opponentSeat)} z{" "}
                {state.fleets[opponentSeat].ships.length || specs.length}{" "}
                statków · {statkiHitsBy(state, opponentSeat)} trafień
              </span>
            </div>
            <span
              className={`statki-turn-chip${myTurn ? " is-mine" : ""}${
                rivalTurn ? " is-rival" : ""
              }`}
            >
              <Crosshair size={13} aria-hidden="true" />
              {gameOver
                ? "Koniec"
                : myTurn
                  ? "Twój strzał"
                  : `Strzela ${state.playerNames[state.turn]}`}
            </span>
          </div>
        )}

        {isSetup ? (
          <div className="statki-setup-stage">
            {renderOwnBoard(true)}
            {setupPanel}
            <div className="statki-setup-help">
              <span className="eyebrow">ROZMIESZCZENIE</span>
              <h3>Ułóż całą flotę.</h3>
              <p>
                {allPlaced
                  ? "Cała flota jest na planszy. Kliknij „Gotowy”, żeby zacząć strzelać."
                  : `Ustawionych statków: ${fleet.ships.filter((ship) => ship.cells.length >= ship.length).length} z ${specs.length}. Statki nie mogą się stykać, także narożnikami.`}
              </p>
              <ul className="statki-setup-legend">
                <li>
                  <span className="statki-legend-swatch is-hull" /> Kadłub statku
                </li>
                <li>
                  <span className="statki-legend-swatch is-water" /> Puste pole
                </li>
              </ul>
            </div>
          </div>
        ) : (
          // Obie plansze pionowo, bez opisów „Strzały”/„Twoja flota” (oszczędność
          // wysokości); czytelne są litery A–J, numery 1–10 i podświetlenie.
          <div className="statki-boards">
            <div className="statki-board-wrap statki-board-wrap-tracking">
              {renderTrackingBoard(myTurn)}
            </div>
            <div className="statki-board-wrap statki-board-wrap-own">
              {renderOwnBoard(rivalTurn)}
            </div>
          </div>
        )}

        <div className="statki-status-line" role="status">
          <span className="avatar avatar-0 avatar-small">
            <Hand size={17} strokeWidth={1.5} />
          </span>
          <strong>{state.playerNames[humanSeat]}</strong>
          <span>{humanStatus}</span>
          <span className="statki-status-sep" />
          <span>
            Flota: {statkiRemainingShips(state, humanSeat)}/{specs.length} ·{" "}
            {statkiHitsBy(state, humanSeat)} trafień
          </span>
        </div>

        <footer className="table-footer">
          <span>
            <Check size={13} />
            {link
              ? link.connected
                ? "Gra przez Wi-Fi — partia nie zapisuje się lokalnie"
                : "Łączenie przez Wi-Fi…"
              : saved
                ? "Twoja partia zapisuje się automatycznie"
                : "Zapis niedostępny w tej przeglądarce"}
          </span>
          <span>
            {variant === "shapes" ? "Kształty" : "Klasyczna"} · 10×10, flota{" "}
            {fleetCells} pól.
          </span>
        </footer>
      </section>

      <aside className="game-aside" aria-label="Przebieg partii Statki">
        <section className="score-section">
          <div className="aside-heading">
            <h2>Przy stoliku</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>GRACZ</span>
            <span>STATKI</span>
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
                  <span>{statkiHitsBy(state, seat)} trafień</span>
                </div>
                <strong className="score-value">
                  {statkiSunkShips(state, seat)}
                </strong>
              </div>
            ))}
          </div>
        </section>

        <section className="activity-section activity-open">
          <div className="aside-heading">
            <h2>Przebieg partii</h2>
          </div>
          <div className="activity-list" aria-live="polite">
            {[...state.log]
              .slice(-8)
              .reverse()
              .map((event, index) => (
                <div
                  className={`activity-item event-${
                    event.kind === "win" || event.kind === "sunk"
                      ? "meld"
                      : "info"
                  } ${index === 0 ? "latest-event" : ""}`}
                  key={event.id}
                >
                  <span className="activity-bullet" />
                  <p>{event.text}</p>
                </div>
              ))}
          </div>
        </section>

        <section className="table-tip statki-tip">
          <span className="eyebrow">JAK GRAĆ</span>
          <h3>Zatop całą flotę przeciwnika.</h3>
          <p>
            Trafienie daje kolejny strzał, pudło oddaje kolejkę. Statki nie
            mogą się stykać, także po przekątnej.
          </p>
        </section>
      </aside>

      {gameOver && revealActive && (
        // Krok 1 finału: animowane przejście do planszy ze pełną, odkrytą
        // flotą zwycięzcy. Fajerwerki startują dopiero po tym etapie.
        <div
          className="statki-reveal"
          role="status"
          aria-live="polite"
          aria-label={`Koniec partii. Flota zwycięzcy: ${state.playerNames[winnerSeat]}`}
        >
          <div className="statki-reveal-card">
            <span className="statki-reveal-eyebrow">KONIEC PARTII</span>
            <strong className="statki-reveal-title">Flota zwycięzcy</strong>
            <span className="statki-reveal-name">
              {state.playerNames[winnerSeat]}
            </span>
            <div className="statki-board statki-reveal-board" aria-hidden="true">
              <div className="statki-board-columns">
                <span />
                {COLUMN_LETTERS.map((letter) => (
                  <span key={`reveal-${letter}`}>{letter}</span>
                ))}
              </div>
              <div className="statki-board-main">
                <div className="statki-board-rows">
                  {Array.from({ length: STATKI_SIZE }, (_, row) => (
                    <span key={`reveal-row-${row}`}>{row + 1}</span>
                  ))}
                </div>
                <div className="statki-grid">
                  <div className="statki-ships">
                    {winnerRevealShips.map((ship, index) => {
                      const visual =
                        state.variant === "classic"
                          ? statkiClassicVisual(ship.id, ship.cells, ship.sunk)
                          : statkiShapeVisual(ship.cells, ship.sunk);
                      return visual ? (
                        <span
                          className="statki-reveal-ship"
                          key={`reveal-ship-${ship.id}`}
                          style={{ "--ship-i": index } as StatkiShipStyle}
                        >
                          <StatkiShipSprite visual={visual} />
                        </span>
                      ) : null;
                    })}
                  </div>
                  {Array.from({ length: STATKI_CELLS }, (_, index) => (
                    <span key={`reveal-cell-${index}`} className="statki-cell" />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {gameOver && revealActive && (
        // W trakcie odsłaniania floty zwycięzcy blokujemy przypadkowe kliki
        // w elementy pod spodem; tego etapu nie da się pominąć kliknięciem.
        <div className="statki-fx-catch statki-reveal-catch" aria-hidden="true" />
      )}

      {gameOver && fxActive && (
        // Klik/dotknięcie w dowolnym miejscu ekranu zamyka fajerwerki od razu
        // i pokazuje modal wyniku; warstwa przechwytuje klik tylko na czas efektu.
        <button
          type="button"
          className="statki-fx-catch"
          aria-label="Zamknij fajerwerki i pokaż wynik"
          onClick={finishGameOverFx}
        />
      )}

      {gameOver && modalShown && (
        <Modal title={resultTitle} subtitle={resultSubtitle} onClose={onNewGame}>
          <div className="pan-result statki-result">
            {rowOrder.map((seat, index) => {
              const isWinner = state.winner === seat;
              return (
                <div
                  className={`pan-result-row statki-result-row${
                    isWinner ? " is-winner" : ""
                  }`}
                  key={seat}
                >
                  <span className="trophy-row-lead">
                    <span
                      className={`trophy-slot ${isWinner ? "has-trophy" : ""}`}
                    >
                      {isWinner ? (
                        <TrophyIcon rank={1} />
                      ) : (
                        <span className="trophy-rank">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      )}
                    </span>
                    <span className="trophy-row-name">
                      {state.playerNames[seat]}
                    </span>
                  </span>
                  <span className="statki-result-detail">
                    <span>
                      zatopione u przeciwnika:{" "}
                      {statkiSunkShips(state, 1 - seat)}/
                      {state.fleets[1 - seat].ships.length || specs.length}
                    </span>
                    <span>
                      stracone: {statkiSunkShips(state, seat)}/
                      {state.fleets[seat].ships.length || specs.length}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
          <div className="statki-modal-actions">
            <button
              type="button"
              className="button button-green modal-primary"
              onClick={onNewGame}
            >
              Nowa partia <RotateCcw size={15} />
            </button>
            {onMenu && (
              <button
                type="button"
                className="button button-outline modal-primary"
                onClick={onMenu}
              >
                Menu <ArrowRight size={15} />
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
