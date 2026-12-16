import { useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  STATKI_CELLS,
  STATKI_CLASSIC_FLEET,
  STATKI_SHAPES_FLEET,
  STATKI_SIZE,
} from "./statki";

/**
 * Zasady gry Statki (SPEC 22a §7): 2 taby — Jak grać / Koniec.
 * Liczby bierzemy ze stałych silnika, żeby instrukcja nie rozjechała się z kodem.
 */
export function StatkiRulesBody({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<"game" | "end">("game");
  const classicCells = STATKI_CLASSIC_FLEET.reduce(
    (sum, ship) => sum + ship.length,
    0,
  );
  const shapesCells = STATKI_SHAPES_FLEET.reduce(
    (sum, ship) => sum + ship.length,
    0,
  );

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
              <h3>Plansza i floty</h3>
              <p>
                Każdy gracz ma planszę {STATKI_SIZE}×{STATKI_SIZE} z kolumnami
                A–J i wierszami 1–10. Dostępne są dwa warianty floty. Klasyczna
                to 5 statków o długościach 5, 4, 3, 3 i 2 (
                {STATKI_CLASSIC_FLEET.map((ship) => ship.name).join(", ")}),
                razem {classicCells} pól. Wariant kształtów to 10 statków:
                czteropolowy, dwa trzypolowe, trzy dwupolowe i cztery
                jednopolowe, razem {shapesCells} pól. Razem z polem wody
                plansza liczy {STATKI_CELLS} pól.
              </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>Rozmieszczenie</h3>
              <p>
                W wariancie klasycznym statki są proste: poziome albo pionowe,
                nigdy po przekątnej. W wariancie kształtów statek może mieć
                dowolny kształt, ale każde jego pole musi łączyć się bokiem z
                resztą statku — kontakt po przekątnej nie wystarczy. W obu
                wariantach statki nie mogą na siebie nachodzić ani stykać się
                bokiem czy narożnikiem. Kliknij statek na liście, potem pola na
                planszy. W klasycznej kliknięcie ustawionego statku go obraca;
                w kształtach kliknięcie pola statku je usuwa. „Losuj
                rozmieszczenie” układa całą flotę za Ciebie.
              </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>Strzał i kolejka</h3>
              <p>
                Po kliknięciu „Gotowy” gracze strzelają na zmianę. Trafienie —
                także takie, które zatapia statek — zostawia kolejkę przy tym
                samym graczu: strzelasz jeszcze raz. Pudło oddaje kolejkę
                przeciwnikowi. Strzał w pole już wystrzelone jest odrzucany i
                nie zmienia kolejki.
              </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>Odpowiedź</h3>
              <p>
                Pudło zostawia szary znacznik. Trafienie zapala czerwony
                rozbłysk i podaje nazwę trafionego statku. Gdy wszystkie pola
                statku są trafione, statek tonie — gra ogłasza jego nazwę.
              </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="rules-list">
          <section>
            <span>05</span>
            <div>
              <h3>Zwycięstwo</h3>
              <p>
                Wygrywa gracz, który pierwszy zatopi wszystkie statki
                przeciwnika. Partia kończy się od razu po ostatnim trafieniu.
              </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>Brak remisu</h3>
              <p>
                W klasycznych Statkach remis nie występuje. Jest tylko jeden
                zwycięzca i jedna zatopiona flota.
              </p>
            </div>
          </section>
          <section>
            <span>07</span>
            <div>
              <h3>Zapis i Wi-Fi</h3>
              <p>
                Partia offline zapisuje się automatycznie po pierwszym strzale —
                razem z wybranym wariantem floty i stanem kolejki. Gra przez
                Wi-Fi łączy hosta i jednego gościa; każdy układa własną flotę
                lokalnie, a strzały widzą obaj gracze.
              </p>
            </div>
          </section>
        </div>
      )}

      <p className="rules-footnote">
        Zasady gry Statki zmieniają się tylko w tym oknie. Tysiąc, Pan, Kierki,
        Memory i Connect mają osobne zasady.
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
