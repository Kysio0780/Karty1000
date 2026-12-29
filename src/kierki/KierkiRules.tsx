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
import { t } from "../i18n";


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
           {t("Jak grać")} </button>
        <button
          type="button"
          className={tab === "points" ? "active" : ""}
          onClick={() => setTab("points")}
        >
           {t("Punktacja i premia")} </button>
      </div>

      {tab === "game" ? (
        <div className="rules-list">
          <section>
            <span>01</span>
            <div>
              <h3>{t("Karty i rozdanie")}</h3>
              <p>
                 {t("Talia ma")} {DECK_SIZE}  {t("karty (od dwójki do asa w czterech kolorach). Przy stole zawsze siedzi")} {KIERKI_PLAYER_COUNT}{" "}
                 {t("graczy, a każdy dostaje po")} {KIERKI_HAND_SIZE}  {t("kart.")} </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>{t("Przekazywanie kart")}</h3>
              <p>
                 {t("Po rozdaniu każdy wybiera")} {KIERKI_PASS_COUNT}  {t("swoje karty i przekazuje je wybranemu graczowi. Karty trafiają do rąk dopiero, gdy wszyscy dokonają wyboru. Kierunek zmienia się co rozdanie: najpierw w lewo, potem w prawo, potem przeciwnikowi naprzeciwko, a w czwartym rozdaniu nikt nie przekazuje kart. Cykl powtarza się co cztery rozdania.")} </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>{t("Lewy i obowiązek koloru")}</h3>
              <p>
                 {t("Pierwszą lewę zaczyna gracz, który ma dwójkę trefl. Kolejne lewy zaczyna zwycięzca poprzedniej. Każdy musi dołożyć kartę w kolorze wyjściowym, jeśli ją ma. Kto nie ma karty w tym kolorze, może zrzucić dowolną kartę. Lewę bierze najwyższa karta w kolorze wyjściowym (as jest najwyższy).")} </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>{t("Kiery i dama pik")}</h3>
              <p>
                 {t("Nie można wyjść w kiery, dopóki nikt nie zrzucił żadnego kieru (chyba że masz w ręce same kiery). Nie wolno rozpocząć lewy królem kier, chyba że K♥ jest jedyną legalną kartą. W pierwszej lewie nie wolno zagrać karty punktowanej, jeśli masz inną legalną kartę. Damę pik musisz zrzucić przy pierwszej okazji, gdy nie weźmiesz za nią lewy (np. gdy lewę otworzył as pik).")} </p>
            </div>
          </section>
          <section>
            <span>05</span>
            <div>
              <h3>{t("Koniec partii")}</h3>
              <p>
                 {t("Po trzynastu lewach punkty trafiają do zwycięzców lew, a suma punktów graczy rośnie. Partia kończy się po rozdziale, w którym ktoś ma co najmniej")} {KIERKI_LIMIT}  {t("pkt. Wygrywa gracz z najmniejszą liczbą punktów; przy równym wyniku jest remis.")} </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="points-guide">
          <h3>{t("Karty punktowane")}</h3>
          <p>
             {t("Każdy kier (od dwójki do asa) to")} {KIERKI_HEARTS_POINTS}  {t("pkt. Dama pik (Q♠) to")} {KIERKI_QUEEN_POINTS}  {t("pkt. Razem w jednym rozdaniu jest")} {KIERKI_TOTAL_POINTS}  {t("pkt. Pozostałe karty nie dają punktów.")} </p>
          <h3>{t("Premia za wszystkie punkty")}</h3>
          <p>
             {t("Jeśli jeden gracz zbierze wszystkie 13 kierów i damę pik, dostaje 0 pkt, a pozostali gracze po")} {KIERKI_TOTAL_POINTS}  {t("pkt.")} </p>
          <h3>{t("Koniec gry")}</h3>
          <p>
             {t("Gra kończy się, gdy po rozdziale ktoś ma")} {KIERKI_LIMIT}  {t("pkt lub więcej. Wygrywa gracz z najmniejszą liczbą punktów.")} </p>
          <h3>{t("Gra z komputerem i przez Wi-Fi")}</h3>
          <p>
             {t("Offline grasz przeciwko trzem graczom AI (poziom wybierasz w menu przy kafelku Kierki). W saloniku miejsca zajmują połączone osoby (do czterech), a brakujące uzupełnia AI. Partia przez Wi-Fi nie zapisuje się na urządzeniu.")} </p>
        </div>
      )}

      <p className="rules-footnote">
         {t("Zasady gry Kierki zmieniają się tylko w tym oknie. Tysiąc i Pan mają osobne zasady.")} </p>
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
