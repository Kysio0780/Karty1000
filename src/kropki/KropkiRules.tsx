import { useState } from "react";
import { ArrowRight } from "lucide-react";

/** Zasady gry Kropki (SPEC 30): 2 taby — Jak grać / Koniec partii. */
export function KropkiRulesBody({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<"game" | "end">("game");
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
          className={tab === "end" ? "active" : ""}
          onClick={() => setTab("end")}
        >
          Koniec partii
        </button>
      </div>
      {tab === "game" ? (
        <div className="rules-list">
          <section>
            <span>01</span>
            <div>
              <h3>Plansza i cel</h3>
              <p>
                Czysta siatka skrzyżowań 20×20 (albo 15×15 na mniejszym
                ekranie). Gracze na zmianę stawiają po jednej kropce na wolnym
                skrzyżowaniu: Czerwony kontra Niebieski. Czerwony zaczyna.
                Cel: otoczyć jak najwięcej kropek przeciwnika zamkniętą pętlą
                własnych kropek, czyli stworzyć bazę.
              </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>Łączenie kropek</h3>
              <p>
                Domyślnie własne kropki łączą się w linię, gdy dzieli je jedna
                kratka w pionie, poziomie albo na ukos. W opcji „na dwie
                kratki” połączenie może przeskoczyć dwie kratki w linii (jeśli
                na środku nie stoi żadna kropka). Linia obwodu bazy rysuje się
                sama, gdy pętla się zamknie.
              </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>Baza i otoczone kropki</h3>
              <p>
                Baza musi być zamknięta wyłącznie własnymi kropkami i mieć w
                środku co najmniej jedną kropkę przeciwnika. Krawędź planszy
                nie domyka obwodu. Otoczone kropki zostają na planszy, ale są
                zamrożone: nie można ich użyć do budowy nowych baz.
              </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>Zakazane ruchy</h3>
              <p>
                Nie wolno stawiać kropki wewnątrz istniejącej bazy (własnej
                ani przeciwnika) ani na zajętym skrzyżowaniu. Pusta pętla bez
                kropek przeciwnika w środku nie liczy się jako baza i nie daje
                punktów.
              </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="rules-list">
          <section>
            <span>05</span>
            <div>
              <h3>Punktacja</h3>
              <p>
                Każda otoczona kropka przeciwnika to +1 punkt. Wynik widać na
                pasku u góry stołu: Czerwony (miejsce 1) i Niebieski (miejsce
                2) mają osobne liczniki otoczonych kropek.
              </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>Koniec planszy</h3>
              <p>
                Gdy nie ma już wolnych skrzyżowań poza bazami, partia kończy
                się automatycznie. Wygrywa gracz z większą liczbą otoczonych
                kropek; przy równym wyniku jest remis.
              </p>
            </div>
          </section>
          <section>
            <span>07</span>
            <div>
              <h3>Poddanie, opuszczenie i pas</h3>
              <p>
                Partię można poddać przyciskiem „Poddaj partię” — przeciwnik
                wygrywa. W Wi-Fi wyjście gościa w trakcie partii to walkower
                dla gospodarza. Dwa kolejne pasy kończą partię za zgodą obu
                stron: wygrywa wyższy wynik (albo remis).
              </p>
            </div>
          </section>
          <section>
            <span>08</span>
            <div>
              <h3>Tryby gry</h3>
              <p>
                Komputer: grasz Czerwonymi przeciw AI (Łatwy albo Średni).
                Lokalnie (Hot Seat): obaj gracze na jednym urządzeniu, miejsce
                1 to Czerwony, miejsce 2 Niebieski. Wi-Fi (Salonik): gospodarz
                gra Czerwonymi, gość Niebieskimi.
              </p>
            </div>
          </section>
          <section>
            <span>09</span>
            <div>
              <h3>Sterowanie</h3>
              <p>
                Pierwsze kliknięcie skrzyżowania zaznacza cel (półprzezroczysta
                kropka), drugie kliknięcie w to samo miejsce potwierdza
                postawienie kropki. Na klawiaturze: strzałki przesuwają fokus
                po skrzyżowaniach, Enter lub Spacja zatwierdza, Escape kasuje
                zaznaczenie.
              </p>
            </div>
          </section>
        </div>
      )}
      <p className="rules-footnote">
        Zasady gry Kropki zmieniają się tylko w tym oknie. Pozostałe gry mają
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
