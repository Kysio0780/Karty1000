import { useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  WOJNA_MAX_BATTLES,
  WOJNA_MAX_PLAYERS,
  WOJNA_MIN_PLAYERS,
  WOJNA_WAR_FACE_DOWN,
} from "./wojna";

/**
 * Zasady gry Wojna (SPEC 18, sekcja 5 SPEC UI). Tekst opisuje to, co robi
 * silnik `src/wojna/wojna.ts`; liczby bierzemy z jego stałych.
 */
export function WojnaRulesBody({ onClose }: { onClose: () => void }) {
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
          Limit i koniec
        </button>
      </div>

      {tab === "game" ? (
        <div className="rules-list">
          <section>
            <span>01</span>
            <div>
              <h3>Cel gry</h3>
              <p>
                Zbieraj karty. Wygrywa gracz, który na koniec ma ich więcej od
                pozostałych. Gra jest w pełni automatyczna: karty odkrywają się
                same, a Ty możesz tylko zwolnić, zatrzymać albo przyspieszyć
                tempo bitew.
              </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>Bitwa</h3>
              <p>
                W każdej bitwie wszyscy aktywni gracze odkrywają wierzch swojego
                stosu. Wyższa karta wygrywa: 2, 3, 4, 5, 6, 7, 8, 9, 10, walet,
                dama, król, as (w wersji mini są tylko karty od 9 do asa). Kolor
                nie ma znaczenia. Zwycięzca bierze wszystkie karty z bitwy i
                kładzie je na spód swojego stosu w kolejności, w jakiej trafiły
                na stół.
              </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>Wojna</h3>
              <p>
                Gdy dwóch lub więcej graczy odkryje równe karty, wybucha wojna
                między nimi. W wersji standard każdy z remisujących kładzie{" "}
                {WOJNA_WAR_FACE_DOWN.standard} zakryte karty i jedną odkrytą, w
                wersji mini {WOJNA_WAR_FACE_DOWN.mini} zakryte i jedną odkrytą.
                Jeśli znowu jest remis, wojna powtarza się. Gdy gracz nie ma już
                kart do odłożenia, odpada z gry, a pot bierze ostatni remisujący
                z kartami. Gracz, który zostanie bez kart, nie odgrywa już
                kolejnych bitew.
              </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="points-guide">
          <h3>Limit {WOJNA_MAX_BATTLES} bitew</h3>
          <p className="muted-text">
            Partia ma limit {WOJNA_MAX_BATTLES} bitew.
          </p>
          <p>
            Po {WOJNA_MAX_BATTLES} bitwach gra się kończy. Wygrywa gracz z
            największą liczbą kart. Jeśli kilku graczy ma tyle samo kart,
            partia kończy się remisem.
          </p>
          <h3>Koniec gry</h3>
          <p>
            Gra kończy się też wcześniej, gdy jeden gracz zbierze wszystkie
            karty: wtedy wygrywa od razu. Grać może od {WOJNA_MIN_PLAYERS} do{" "}
            {WOJNA_MAX_PLAYERS} osób. Wersja mini ma 24 karty, standard 52
            karty. Wojna nie ma punktów ani poziomów trudności AI.
          </p>
        </div>
      )}

      <p className="rules-footnote">
        Zasady gry Wojny zmieniają się tylko w tym oknie. Tysiąc, Pan i Kierki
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
