import { useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  WARCABY_DRAW_KING_PLIES,
  WARCABY_DRAW_REPETITIONS,
  WARCABY_SIZE,
} from "./warcaby";

/** Zasady Warcabów (SPEC 28): 2 taby — Jak grać / Koniec partii. */
export function WarcabyRulesBody({ onClose }: { onClose: () => void }) {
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
              <h3>Cel gry</h3>
              <p>
                Warcaby klasyczne na planszy {WARCABY_SIZE}×{WARCABY_SIZE}.
                Każdy gracz ma 12 pionów: białe stoją na dole i zaczynają,
                czarne na górze. Zbij wszystkie bierki przeciwnika albo
                zablokuj mu wszystkie ruchy.
              </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>Ruch piona</h3>
              <p>
                Zwykły pion idzie o jedno pole po skosie do przodu, tylko po
                ciemnych polach. Bić może zarówno do przodu, jak i do tyłu.
              </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>Bicie obowiązkowe i maksymalne</h3>
              <p>
                Jeśli masz bicie, musisz bić — nie wolno wykonać zwykłego
                ruchu. Gdy jest kilka bić, wybierasz to, które zbija najwięcej
                bierek; przy równej liczbie pierwszeństwo ma bicie damką.
                Łańcuch bić wykonujesz jednym ruchem, klikać kolejne pola
                lądowania.
              </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>Damka i promocja</h3>
              <p>
                Pion, który zakończy cały ruch na ostatnim rzędzie, zostaje
                damką. Damka chodzi po skosie o dowolną liczbę wolnych pól i
                bije z odległości, lądując na dowolnym wolnym polu za bitym
                pionem. Pion, który tylko mija ostatni rząd w trakcie bicia,
                nie promuje się.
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
                Wygrywasz, gdy zbijesz wszystkie bierki przeciwnika albo gdy
                przeciwnik nie ma żadnego legalnego ruchu w swojej turze.
                Partię można też poddać przyciskiem „Poddaj partię”.
              </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>Remis</h3>
              <p>
                Remis ogłaszamy po {WARCABY_DRAW_KING_PLIES} półruchach damkami
                bez bicia i bez ruchu piona (15 każdego gracza) oraz po{" "}
                {WARCABY_DRAW_REPETITIONS}. powtórzeniu tej samej pozycji z tą
                samą stroną do ruchu.
              </p>
            </div>
          </section>
          <section>
            <span>07</span>
            <div>
              <h3>Kolory i rewanż</h3>
              <p>
                Pierwszą partię białe gracz 1 (człowiek lub gospodarz), a
                czarne gracz 2 (AI lub gość). „Zagraj ponownie” zamienia
                kolory — w kolejnej partii białymi gra gracz 2 i zaczyna.
              </p>
            </div>
          </section>
          <section>
            <span>08</span>
            <div>
              <h3>Sterowanie</h3>
              <p>
                Kliknij lub dotknij swojego piona, a potem podświetlone pole.
                Na klawiaturze: strzałki przesuwają fokus po planszy, Enter
                lub Spacja wybiera pion i pole, Escape anuluje wybór.
              </p>
            </div>
          </section>
        </div>
      )}
      <p className="rules-footnote">
        Zasady gry Warcaby zmieniają się tylko w tym oknie. Pozostałe gry mają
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
