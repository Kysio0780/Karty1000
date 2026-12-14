import { useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  createKierkiDeck,
  KIERKI_HAND_SIZE,
  KIERKI_HEARTS_POINTS,
  KIERKI_LIMIT,
  KIERKI_PASS_COUNT,
  KIERKI_PLAYER_COUNT,
  KIERKI_QUEEN_POINTS,
  KIERKI_TOTAL_POINTS,
} from "./kierki";

const DECK_SIZE = createKierkiDeck().length;

/**
 * Zasady gry Kierki (SPEC 16). Tekst opisuje to, co robi silnik
 * `src/kierki/kierki.ts`; liczby bierzemy z jego stałych.
 */
export function KierkiRulesBody({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<"game" | "points">("game");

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
          className={tab === "points" ? "active" : ""}
          onClick={() => setTab("points")}
        >
          Punktacja i premia
        </button>
      </div>

      {tab === "game" ? (
        <div className="rules-list">
          <section>
            <span>01</span>
            <div>
              <h3>Karty i rozdanie</h3>
              <p>
                Talia ma {DECK_SIZE} karty (od dwójki do asa w czterech
                kolorach). Przy stole zawsze siedzi {KIERKI_PLAYER_COUNT}{" "}
                graczy, a każdy dostaje po {KIERKI_HAND_SIZE} kart.
              </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>Przekazywanie kart</h3>
              <p>
                Po rozdaniu każdy wybiera {KIERKI_PASS_COUNT} swoje karty i
                przekazuje je wybranemu graczowi. Karty trafiają do rąk
                dopiero, gdy wszyscy dokonają wyboru. Kierunek zmienia się co
                rozdanie: najpierw w lewo, potem w prawo, potem przeciwnikowi
                naprzeciwko, a w czwartym rozdaniu nikt nie przekazuje kart.
                Cykl powtarza się co cztery rozdania.
              </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>Lewy i obowiązek koloru</h3>
              <p>
                Pierwszą lewę zaczyna gracz, który ma dwójkę trefl. Kolejne
                lewy zaczyna zwycięzca poprzedniej. Każdy musi dołożyć kartę w
                kolorze wyjściowym, jeśli ją ma. Kto nie ma karty w tym
                kolorze, może zrzucić dowolną kartę. Lewę bierze najwyższa
                karta w kolorze wyjściowym (as jest najwyższy).
              </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>Kiery i dama pik</h3>
              <p>
                Nie można wyjść w kiery, dopóki nikt nie zrzucił żadnego kieru
                (chyba że masz w ręce same kiery). Nie wolno rozpocząć lewy
                królem kier. W pierwszej lewie nie wolno zagrać karty
                punktowanej, jeśli masz inną legalną kartę. Damę pik musisz
                zrzucić przy pierwszej okazji, gdy nie weźmiesz za nią lewy
                (np. gdy lewę otworzył as pik).
              </p>
            </div>
          </section>
          <section>
            <span>05</span>
            <div>
              <h3>Koniec partii</h3>
              <p>
                Po trzynastu lewach punkty trafiają do zwycięzców lew, a suma
                punktów graczy rośnie. Partia kończy się po rozdziale, w którym
                ktoś ma co najmniej {KIERKI_LIMIT} pkt. Wygrywa gracz z
                najmniejszą liczbą punktów; przy równym wyniku jest remis.
              </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="points-guide">
          <h3>Karty punktowane</h3>
          <p>
            Każdy kier (od dwójki do asa) to {KIERKI_HEARTS_POINTS} pkt.
            Dama pik (Q♠) to {KIERKI_QUEEN_POINTS} pkt. Razem w jednym
            rozdaniu jest {KIERKI_TOTAL_POINTS} pkt. Pozostałe karty nie dają
            punktów.
          </p>
          <h3>Premia za wszystkie punkty</h3>
          <p>
            Jeśli jeden gracz zbierze wszystkie 13 kierów i damę pik, dostaje
            0 pkt, a pozostali gracze po {KIERKI_TOTAL_POINTS} pkt.
          </p>
          <h3>Koniec gry</h3>
          <p>
            Gra kończy się, gdy po rozdziale ktoś ma {KIERKI_LIMIT} pkt lub
            więcej. Wygrywa gracz z najmniejszą liczbą punktów.
          </p>
          <h3>Gra z komputerem i przez Wi-Fi</h3>
          <p>
            Offline grasz przeciwko trzem graczom AI (poziom wybierasz w menu
            przy kafelku Kierki). W saloniku miejsca zajmują połączone osoby
            (do czterech), a brakujące uzupełnia AI. Partia przez Wi-Fi nie
            zapisuje się na urządzeniu.
          </p>
        </div>
      )}

      <p className="rules-footnote">
        Zasady gry Kierki zmieniają się tylko w tym oknie. Tysiąc i Pan mają
        osobne zasady.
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
