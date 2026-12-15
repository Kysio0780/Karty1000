import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { createDeck, RANK_NAMES, type Rank } from "../game";
import {
  PAN_LETTERS,
  PAN_MAX_PLAYERS,
  PAN_MIN_PLAYERS,
  PAN_RANK_ORDER,
} from "./pan";

/** Symbole figur w kolejności od najwyższej — zgodne z tekstem zasad. */
const PAN_RANK_LABELS: Record<string, string> = {
  A: "As",
  K: "Król",
  Q: "Dama",
  J: "Walet",
  "10": "10",
  "9": "9",
};

const DECK_SIZE = createDeck().length;
const cardsFor = (players: number) => Math.floor(DECK_SIZE / players);
const RANK_ORDER_TEXT = [...PAN_RANK_ORDER]
  .reverse()
  .map((rank: Rank) => PAN_RANK_LABELS[rank] ?? RANK_NAMES[rank])
  .join(", ");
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

  return (
    <>
      <div className="dialog-tabs">
        <button
          type="button"
          className={tab === "game" ? "active" : ""}
          onClick={() => setTab("game")}
        >
          Jak grać
        </button>
        <button
          type="button"
          className={tab === "order" ? "active" : ""}
          onClick={() => setTab("order")}
        >
          Kolejność i litery
        </button>
      </div>

      {tab === "game" ? (
        <div className="rules-list">
          <section>
            <span>01</span>
            <div>
              <h3>Karty i rozdanie</h3>
              <p>
                Talia ma {DECK_SIZE} karty: dziewiątki, dziesiątki, walety,
                damy, króle i asy w czterech kolorach. Karty rozdajemy równo:
                przy {FIRST_COUNT} graczach po {cardsFor(FIRST_COUNT)}, przy{" "}
                {FIRST_COUNT + 1} po {cardsFor(FIRST_COUNT + 1)}, przy{" "}
                {LAST_COUNT} po {cardsFor(LAST_COUNT)}. W ręce karty układają
                się od najmocniejszego asa do dziewiątki.
              </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>Start rozdania</h3>
              <p>
                Na początku dziewiątka kier trafia na spód stosu. Gracz, który
                ją miał, kładzie ją automatycznie i tam leży do końca rozdania.
                Nigdy nie wraca do ręki. Jeśli ten gracz miał też trzy pozostałe
                dziewiątki, wszystkie cztery kładziemy na stos od razu. Pierwszy
                ruch ma gracz po nim.
              </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>Wyłożenie karty</h3>
              <p>
                Na swojej turze możesz położyć jedną kartę równą lub wyższą od
                wierzchu stosu. Kolejność: 9, 10, walet, dama, król, as. Możesz
                też wyłożyć czwórkę: cztery karty tej samej figury naraz, o ile
                są równe lub wyższe od wierzchu stosu. Wyjątek: gdy na stosie
                leży sama dziewiątka kier, możesz dołożyć trzy pozostałe
                dziewiątki naraz.
              </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>Branie kart</h3>
              <p>
                Gdy nie masz czego wyłożyć, bierzesz trzy wierzchnie karty ze
                stosu. Możesz wziąć karty także wtedy, gdy masz czym grać: to
                Twój wybór. Dziewiątki kier nigdy nie bierzesz. Gdy na stosie
                zostaje tylko dziewiątka kier, bierzesz „na czysto”: nic nie
                dostajesz i kolej przechodzi dalej.
              </p>
            </div>
          </section>
          <section>
            <span>05</span>
            <div>
              <h3>Koniec rozdania i litery</h3>
              <p>
                Rozdanie kończy się, gdy ktoś wyłoży ostatnią kartę. Gracz,
                który zostaje z kartami, gdy wszyscy inni już wyszli, dostaje
                literę: najpierw {PAN_LETTERS[0]}, potem {PAN_LETTERS[1]}, potem{" "}
                {PAN_LETTERS[2]}. Jeśli ostatnią kartę wyłoży gracz, a wszyscy
                pozostali już wyszli, rozdanie kończy się bez litery.
                Rozdanie ma też limit 300 ruchów (wyłożeń i wzięć kart):
                po jego osiągnięciu kończy się remisem, bez litery dla
                nikogo, a partia toczy się dalej.
              </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>Partia</h3>
              <p>
                Komplet {LETTERS_SET} kończy partię. Wygrywa gracz z najmniejszą
                liczbą liter. Przy remisie wygrywa gracz z niższym numerem
                miejsca (01 przed 02). Nowa partia zaczyna się od zera.
              </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="points-guide">
          <h3>Siła kart, od najwyższej</h3>
          <p className="muted-text">{RANK_ORDER_TEXT}</p>
          <p>
            W Panie nie ma punktów ani meldunków. Liczy się tylko to, kto
            zostaje z kartami.
          </p>
          <h3>Litery</h3>
          <p className="muted-text">{LETTERS_TEXT}.</p>
          <p>
            Przy stole widzisz litery każdego gracza i liczbę jego kart. Panel
            „Przebieg partii” pokazuje ostatnie zdarzenia.
          </p>
          <h3>Gra z komputerem</h3>
          <p>
            od 1 do 3 przeciwników (wybierasz w menu przy kafelku Pan).
          </p>
          <h3>Gra przez Wi-Fi</h3>
          <p>
            dwie osoby i jedno miejsce AI. Karty przeciwnika są ukryte. Partia
            przez Wi-Fi nie zapisuje się na urządzeniu. Gdy połączenie się
            zerwie, wracasz do menu z komunikatem.
          </p>
        </div>
      )}

      <p className="rules-footnote">
        Zasady gry Pana zmieniają się tylko w tym oknie. Tysiąc ma osobne
        zasady.
      </p>
      <button
        type="button"
        className="button button-green modal-primary"
        onClick={onClose}
      >
        Wszystko jasne. Do gry <ArrowRight size={16} />
      </button>
    </>
  );
}
