import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { createDeck, RANK_NAMES, type Rank } from "../game";
import {
  PAN_LETTERS,
  PAN_MAX_PLAYERS,
  PAN_MIN_PLAYERS,
  PAN_RANK_ORDER,
} from "./pan";
import { t } from "../i18n";


const DECK_SIZE = createDeck().length;
const cardsFor = (players: number) => Math.floor(DECK_SIZE / players);
const LETTERS_TEXT = PAN_LETTERS.join(", ");
const LETTERS_SET = PAN_LETTERS.join("-");
const PLAYER_COUNTS = Array.from(
  { length: PAN_MAX_PLAYERS - PAN_MIN_PLAYERS + 1 },
  (_, index) => PAN_MIN_PLAYERS + index,
);

const FIRST_COUNT = PLAYER_COUNTS[0];
const LAST_COUNT = PLAYER_COUNTS[PLAYER_COUNTS.length - 1];

/**
 * Zasady gry Pan (SPEC 11, sekcja C). Tekst opisuje to, co robi silnik
 * `src/pan/pan.ts`; liczby bierzemy z jego stałych, żeby instrukcja się nie
 * rozjechała z kodem. Kolory i wygląd modala zapewnia `Dialogs`.
 */
export function PanRulesBody({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<"game" | "order">("game");
  /** Symbole figur w kolejności od najwyższej — zgodne z tekstem zasad. */
  const panRankLabels: Record<string, string> = {
    A: t("As"),
    K: t("Król"),
    Q: t("Dama"),
    J: t("Walet"),
    "10": "10",
    "9": "9",
  };
  const rankOrderText = [...PAN_RANK_ORDER]
    .reverse()
    .map((rank: Rank) => panRankLabels[rank] ?? RANK_NAMES[rank])
    .join(", ");

  return (
    <>
      <div className="dialog-tabs">
        <button
          type="button"
          className={tab === "game" ? "active" : ""}
          onClick={() => setTab("game")}
        >
           {t("Jak grać")} </button>
        <button
          type="button"
          className={tab === "order" ? "active" : ""}
          onClick={() => setTab("order")}
        >
           {t("Kolejność i litery")} </button>
      </div>

      {tab === "game" ? (
        <div className="rules-list">
          <section>
            <span>01</span>
            <div>
              <h3>{t("Karty i rozdanie")}</h3>
              <p>
                 {t("Talia ma")} {DECK_SIZE}  {t("karty: dziewiątki, dziesiątki, walety, damy, króle i asy w czterech kolorach. Karty rozdajemy równo: przy")} {FIRST_COUNT}  {t("graczach po")} {cardsFor(FIRST_COUNT)}{t(", przy")}{" "}
                {FIRST_COUNT + 1}  {t("po")} {cardsFor(FIRST_COUNT + 1)}{t(", przy")}{" "}
                {LAST_COUNT}  {t("po")} {cardsFor(LAST_COUNT)}{t(". W ręce karty układają się od najmocniejszego asa do dziewiątki.")} </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>{t("Start rozdania")}</h3>
              <p>
                 {t("Na początku dziewiątka kier trafia na spód stosu. Gracz, który ją miał, kładzie ją automatycznie i tam leży do końca rozdania. Nigdy nie wraca do ręki. Jeśli ten gracz miał też trzy pozostałe dziewiątki, wszystkie cztery kładziemy na stos od razu. Pierwszy ruch ma gracz po nim.")} </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>{t("Wyłożenie karty")}</h3>
              <p>
                 {t("Na swojej turze możesz położyć jedną kartę równą lub wyższą od wierzchu stosu. Kolejność: 9, 10, walet, dama, król, as. Możesz też wyłożyć czwórkę: cztery karty tej samej figury naraz, o ile są równe lub wyższe od wierzchu stosu. Wyjątek: gdy na stosie leży sama dziewiątka kier, możesz dołożyć trzy pozostałe dziewiątki naraz.")} </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>{t("Branie kart")}</h3>
              <p>
                 {t("Gdy nie masz czego wyłożyć, bierzesz trzy wierzchnie karty ze stosu. Możesz wziąć karty także wtedy, gdy masz czym grać: to Twój wybór. Dziewiątki kier nigdy nie bierzesz. Gdy na stosie zostaje tylko dziewiątka kier, bierzesz „na czysto”: nic nie dostajesz i kolej przechodzi dalej.")} </p>
            </div>
          </section>
          <section>
            <span>05</span>
            <div>
              <h3>{t("Koniec rozdania i litery")}</h3>
              <p>
                 {t("Rozdanie kończy się, gdy ktoś wyłoży ostatnią kartę. Gracz, który zostaje z kartami, gdy wszyscy inni już wyszli, dostaje literę: najpierw")} {PAN_LETTERS[0]}{t(", potem")} {PAN_LETTERS[1]}{t(", potem")}{" "}
                {PAN_LETTERS[2]}{t(". Jeśli ostatnią kartę wyłoży gracz, a wszyscy pozostali już wyszli, rozdanie kończy się bez litery. Rozdanie ma też limit 300 ruchów (wyłożeń i wzięć kart): po jego osiągnięciu kończy się remisem, bez litery dla nikogo, a partia toczy się dalej.")} </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>{t("Partia")}</h3>
              <p>
                 {t("Komplet")} {LETTERS_SET}  {t("kończy partię. Wygrywa gracz z najmniejszą liczbą liter. Przy remisie wygrywa gracz z niższym numerem miejsca (01 przed 02). Nowa partia zaczyna się od zera.")} </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="points-guide">
          <h3>{t("Siła kart, od najwyższej")}</h3>
          <p className="muted-text">{rankOrderText}</p>
          <p>
             {t("W Panie nie ma punktów ani meldunków. Liczy się tylko to, kto zostaje z kartami.")} </p>
          <h3>{t("Litery")}</h3>
          <p className="muted-text">{LETTERS_TEXT}.</p>
          <p>
             {t("Przy stole widzisz litery każdego gracza i liczbę jego kart. Panel „Przebieg partii” pokazuje ostatnie zdarzenia.")} </p>
          <h3>{t("Gra z komputerem")}</h3>
          <p>
             {t("od 1 do 3 przeciwników (wybierasz w menu przy kafelku Pan).")} </p>
          <h3>{t("Gra przez Wi-Fi")}</h3>
          <p>
             {t("dwie osoby i jedno miejsce AI. Karty przeciwnika są ukryte. Partia przez Wi-Fi nie zapisuje się na urządzeniu. Gdy połączenie się zerwie, wracasz do menu z komunikatem.")} </p>
        </div>
      )}

      <p className="rules-footnote">
         {t("Zasady gry Pana zmieniają się tylko w tym oknie. Tysiąc ma osobne zasady.")} </p>
      <button
        type="button"
        className="button button-green modal-primary"
        onClick={onClose}
      >
         {t("Wszystko jasne. Do gry")} <ArrowRight size={16} />
      </button>
    </>
  );
}
