import { useState } from "react";
import { ArrowRight } from "lucide-react";

/** Zasady gry Chińczyk (SPEC 31): 2 taby — Jak grać / Koniec partii. */
export function ChinczykRulesBody({ onClose }: { onClose: () => void }) {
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
                Klasyczna plansza 15×15: krzyż z 52 polami toru, cztery bazy
                w narożnikach, kolumny domu i wspólna meta na środku. Każdy
                gracz ma 4 pionki w swoim kolorze. Czerwony zaczyna, potem
                kolej na Niebieskiego, Żółtego i Zielonego (kolejność bez
                kolorów, których nie ma w partii). Wygrywa ten, kto pierwszy
                wprowadzi wszystkie 4 pionki do domu.
              </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>Rzut i wyjście z bazy</h3>
              <p>
                Rzucasz kostką (1–6). Pionek wychodzi z bazy na pole startowe
                dopiero po wyrzuceniu 6. Jeśli wszystkie pionki są w bazie, a
                rzut nie jest szóstką, masz w tej samej turze do trzech prób.
                Za każdą szóstkę po wykonanym ruchu rzucasz jeszcze raz — ale
                trzy szóstki z rzędu kończą turę bez ruchu.
              </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>Ruch i bicie</h3>
              <p>
                Pionek porusza się do przodu o liczbę oczek z kostki i może
                przeskakiwać inne pionki. Jeśli kończy ruch na polu toru
                zajętym przez pionek przeciwnika, wszystkie takie pionki
                wracają do bazy. Bicie nie daje dodatkowego rzutu.
              </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>Pola bezpieczne i blokady</h3>
              <p>
                Cztery pola startowe (po jednym w każdym kolorze) są
                bezpieczne: pionki różnych graczy mogą na nich stać razem i
                nikt tam nie bije. Dwa lub więcej pionków tego samego gracza
                na jednym polu toru tworzą blokadę: przeciwnik nie może przez
                nią przejść ani na niej wylądować. Własne pionki przechodzą
                przez własną blokadę, ale nie mogą na niej wylądować.
              </p>
            </div>
          </section>
          <section>
            <span>05</span>
            <div>
              <h3>Kolumna domu i meta</h3>
              <p>
                Po przejściu 51 pól toru pionek wchodzi do własnej kolumny
                domu (5 pól). Pionki tego samego gracza mogą się w niej
                nakładać. Wejście na metę wymaga dokładnej liczby oczek —
                nadmiarowy rzut to ruch innego pionka albo brak ruchu.
              </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>Tryby gry</h3>
              <p>
                Komputer: grasz Czerwonymi przeciw AI (Łatwy, Średni albo
                Trudny). Lokalnie (Hot Seat): 2–4 graczy na jednym urządzeniu,
                na zmianę. Wi-Fi (Salonik): gospodarz i goście grają na
                jednej planszy, wolne miejsca zajmuje AI.
              </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="rules-list">
          <section>
            <span>07</span>
            <div>
              <h3>Wygrana</h3>
              <p>
                Pierwszy gracz, który wprowadzi wszystkie 4 pionki do domu,
                wygrywa partię (domyślnie gra kończy się w tym momencie). W
                opcji „gra do pełnego ukończenia” partie trwają do mety
                wszystkich graczy o kolejne miejsca: drugie, trzecie, czwarte.
              </p>
            </div>
          </section>
          <section>
            <span>08</span>
            <div>
              <h3>Brak ruchu i trzy szóstki</h3>
              <p>
                Jeśli po rzucie żaden pionek nie może się ruszyć (na przykład
                nadmiarowy rzut do mety albo blokady przeciwników), tura
                przechodzi dalej po chwili. Trzy szóstki z rzędu w jednej
                turze kończą ją natychmiast, bez ruchu.
              </p>
            </div>
          </section>
          <section>
            <span>09</span>
            <div>
              <h3>Poddanie i walkower</h3>
              <p>
                W swojej turze możesz poddać partię przyciskiem „Poddaj się”.
                Twoje pionki znikają z planszy, a gra toczy się dalej. W
                Wi-Fi wyjście gościa w trakcie partii to walkower: jego pionki
                znikają, pozostali grają dalej, a salonik zostaje otwarty.
              </p>
            </div>
          </section>
          <section>
            <span>10</span>
            <div>
              <h3>Remis</h3>
              <p>
                Aby partia nie trwała w nieskończoność, po 300 pełnych rundach
                bez bicia i bez wejścia pionka do domu partia kończy się
                remisem.
              </p>
            </div>
          </section>
          <section>
            <span>11</span>
            <div>
              <h3>Sterowanie</h3>
              <p>
                Kostka to duży przycisk w panelu tury — klikasz ją w swojej
                turze. Po rzucie podświetlają się pionki z legalnym ruchem;
                kliknięcie w pionek wykonuje ruch. Przy jedynym możliwym
                ruchu pionek rusza się sam. Na klawiaturze: Tab przechodzi
                między pionkami i kostką, Enter lub Spacja wykonuje akcję.
              </p>
            </div>
          </section>
        </div>
      )}
      <p className="rules-footnote">
        Zasady gry Chińczyk zmieniają się tylko w tym oknie. Pozostałe gry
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
