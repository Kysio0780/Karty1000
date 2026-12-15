import { useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  CONNECT_CELLS,
  CONNECT_COLS,
  CONNECT_ROWS,
  CONNECT_WIN_LENGTH,
} from "./connect";

/**
 * Zasady gry Connect (SPEC 21a §6): 2 taby — Jak grać / Koniec.
 * Liczby bierzemy ze stałych silnika, żeby instrukcja nie rozjechała się z kodem.
 */
export function ConnectRulesBody({ onClose }: { onClose: () => void }) {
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
          Koniec
        </button>
      </div>

      {tab === "game" ? (
        <div className="rules-list">
          <section>
            <span>01</span>
            <div>
              <h3>Cel gry</h3>
              <p>
                Ułóż cztery własne żetony w jednej linii: poziomo, pionowo
                albo po przekątnej. Plansza ma {CONNECT_COLS} kolumn i{" "}
                {CONNECT_ROWS} wierszy. Jeden gracz gra żółtymi żetonami,
                drugi czerwonymi.
              </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>Ruch</h3>
              <p>
                W swojej turze wrzucasz jeden żeton do dowolnej niepełnej
                kolumny. Żeton spada na dół i zajmuje najniższe wolne pole.
                Kliknięcie dowolnego wolnego pola w kolumnie wrzuca żeton na
                jej dół. Pełna kolumna jest zablokowana.
              </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>Kolejność</h3>
              <p>
                Pierwszy ruch jest losowany przy starcie każdej partii.
                Gracz, na którego wypadnie losowanie, zaczyna, a jego żetony
                mają kolor żółty albo czerwony zgodnie z losowaniem. Potem
                gracze wrzucają żetony na zmianę.
              </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="rules-list">
          <section>
            <span>04</span>
            <div>
              <h3>Zwycięstwo</h3>
              <p>
                Gra kończy się od razu, gdy ktoś ułoży {CONNECT_WIN_LENGTH}{" "}
                żetony w linii poziomej, pionowej albo po przekątnej. Ten
                gracz wygrywa partię.
              </p>
            </div>
          </section>
          <section>
            <span>05</span>
            <div>
              <h3>Remis</h3>
              <p>
                Gdy cała plansza ({CONNECT_CELLS} żetonów) zostanie
                wypełniona, a nikt nie ułożył linii czterech, partia kończy
                się remisem. W remisie nikt nie dostaje pucharu.
              </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>Podświetlenie</h3>
              <p>
                Po zakończeniu partii zwycięskie cztery żetony dostają złoty
                obrys, żeby od razu było widać wygrywającą linię. Pozostałe
                żetony są przygaszone.
              </p>
            </div>
          </section>
        </div>
      )}

      <p className="rules-footnote">
        Zasady gry Connect zmieniają się tylko w tym oknie. Tysiąc, Pan,
        Kierki i Memory mają osobne zasady.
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
