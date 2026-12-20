import { useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  WILKI_DRAW_QUIET_PLIES,
  WILKI_DRAW_REPETITIONS,
  WILKI_SIZE,
} from "./wilki";

/** Zasady gry Wilki i owca (SPEC 29): 2 taby — Jak grać / Koniec partii. */
export function WilkiRulesBody({ onClose }: { onClose: () => void }) {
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
              <h3>Plansza i ustawienie</h3>
              <p>
                Szachownica {WILKI_SIZE}×{WILKI_SIZE}. Gramy wyłącznie po
                ciemnych polach — jest ich 32. Na górnej krawędzi stoją 4 Wilki
                (b8, d8, f8, h8), na dolnym ciemnym polu e1 stoi 1 Owca. Owca
                zawsze wykonuje pierwszy ruch.
              </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>Ruch Owcy</h3>
              <p>
                Owca przesuwa się o jedno pole po skosie — do przodu albo do
                tyłu, czyli w każdym z czterech kierunków. Nie może wejść na
                pole zajęte przez Wilka ani wyjść za planszę.
              </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>Ruch Wilków</h3>
              <p>
                Każdy Wilk idzie o jedno pole po skosie wyłącznie w dół (w
                stronę dolnej krawędzi). Wilki nie mogą się cofać ani
                przeskakiwać innych bierek.
              </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>Bicie i blokowanie</h3>
              <p>
                W tej grze nie ma bicia — żadna bierka nie zbija ani nie
                przeskakuje innej. Pionki są dla siebie fizyczną przeszkodą,
                więc Wilki próbują otoczyć Owcę i odebrać jej wszystkie ruchy.
              </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="rules-list">
          <section>
            <span>05</span>
            <div>
              <h3>Wygrana Owcy</h3>
              <p>
                Owca wygrywa, gdy dotrze do górnej krawędzi planszy (pierwszy
                rząd, za linią Wilków) albo gdy w turze Wilków żaden z nich nie
                ma legalnego ruchu.
              </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>Wygrana Wilków</h3>
              <p>
                Wilki wygrywają, gdy zablokują Owcę: w jej turze nie ma ona
                żadnego legalnego ruchu (zostanie otoczona albo zapędzona w
                róg). Partię można też poddać przyciskiem „Poddaj partię”.
              </p>
            </div>
          </section>
          <section>
            <span>07</span>
            <div>
              <h3>Remis</h3>
              <p>
                Automatyczny remis ogłaszamy, gdy ta sama pozycja (rozstaw
                bierek i strona do ruchu) powtórzy się{" "}
                {WILKI_DRAW_REPETITIONS}. raz albo gdy minie{" "}
                {WILKI_DRAW_QUIET_PLIES} półruchów z rzędu bez postępu. Postęp
                to: Owca przedostanie się za linię Wilków albo będąc za nią
                pójdzie dalej w górę, najbardziej cofnięty Wilk ruszy w dół
                (minimalny rząd Wilków wzrośnie) albo liczba wolnych Drog Owcy
                zmaleje.
              </p>
            </div>
          </section>
          <section>
            <span>08</span>
            <div>
              <h3>Role i rewanż</h3>
              <p>
                W trybie Komputer role (Owca / Wilki) są losowane na starcie
                każdej partii, a AI gra rolę przeciwną. W Hot Seat gracz 1
                zawsze prowadzi Owcę, a gracz 2 Wilki. W Wi-Fi gospodarz
                wybiera lub losuje swoją rolę, a gość dostaje drugą. „Zagraj
                ponownie” w trybie offline losuje role od nowa; w Wi-Fi
                wracacie do saloniku i rozgrywacie nową partię.
              </p>
            </div>
          </section>
          <section>
            <span>09</span>
            <div>
              <h3>Sterowanie</h3>
              <p>
                Kliknij lub dotknij swojej bierki, a potem podświetlone pole.
                Na klawiaturze: strzałki przesuwają fokus po planszy, Enter
                lub Spacja wybiera bierkę i pole, Escape anuluje wybór.
              </p>
            </div>
          </section>
        </div>
      )}
      <p className="rules-footnote">
        Zasady gry Wilki i owca zmieniają się tylko w tym oknie. Pozostałe gry
        mają osobne zasady.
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
