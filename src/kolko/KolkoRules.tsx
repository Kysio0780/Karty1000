import { useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  KOLKO_CELLS,
  KOLKO_DEFAULT_TARGET,
  KOLKO_MAX_TARGET,
  KOLKO_MIN_TARGET,
  KOLKO_SIZE,
  KOLKO_WIN_LENGTH,
} from "./kolko";

/**
 * Zasady gry Kółko i Krzyżyk (SPEC 24): 2 taby — Jak grać / Koniec.
 * Liczby bierzemy ze stałych silnika, żeby instrukcja nie rozjechała się z kodem.
 */
export function KolkoRulesBody({ onClose }: { onClose: () => void }) {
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
                Ustaw {KOLKO_WIN_LENGTH} własne znaki w jednej linii na planszy{" "}
                {KOLKO_SIZE}×{KOLKO_SIZE}: poziomo, pionowo albo po przekątnej.
                Jeden gracz gra krzyżykami (X), drugi kółkami (O).
              </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>Ruch</h3>
              <p>
                Gracze stawiają znaki na zmianę. W swojej turze kliknij dowolne
                wolne pole planszy — zajęte pola są zablokowane. Plansza ma{" "}
                {KOLKO_CELLS} pól.
              </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>Kto zaczyna i czyim znakiem</h3>
              <p>
                Pierwszą rundę zaczyna gracz 1 jako X, a gracz 2 gra O. Po
                każdej rundzie — także po remisie — zaczynający i znaki się
                zamieniają: kto wcześniej grał O, teraz zaczyna jako X.
              </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>Seria i tryby</h3>
              <p>
                Przed grą wybierasz serię do {KOLKO_MIN_TARGET}–{KOLKO_MAX_TARGET}{" "}
                wygranych rund (domyślnie {KOLKO_DEFAULT_TARGET}). W meczu
                pierwszy gracz z ustaloną liczbą wygranych zwycięża. Grasz z
                komputerem (AI: Łatwy, Średni, Mistrz) albo w salonie przez
                Wi-Fi z drugą osobą.
              </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="rules-list">
          <section>
            <span>05</span>
            <div>
              <h3>Zwycięstwo w rundzie</h3>
              <p>
                Runda kończy się od razu, gdy ktoś ułoży {KOLKO_WIN_LENGTH}{" "}
                znaki w linii poziomej, pionowej albo po przekątnej. Ten gracz
                dostaje punkt w serii.
              </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>Remis</h3>
              <p>
                Gdy wszystkie {KOLKO_CELLS} pól będą zajęte, a nikt nie ułoży
                linii trzech znaków, runda kończy się remisem. Remis nie daje
                punktu nikomu — wynik serii się nie zmienia i zaczyna się nowa
                runda.
              </p>
            </div>
          </section>
          <section>
            <span>07</span>
            <div>
              <h3>Koniec meczu</h3>
              <p>
                Mecz wygrywa pierwszy gracz, który zdobędzie ustaloną liczbę
                wygranych rund. Na planszy podświetla się wtedy zwycięska
                linia, a po chwili pojawia się podsumowanie serii.
              </p>
            </div>
          </section>
          <section>
            <span>08</span>
            <div>
              <h3>Poziomy AI</h3>
              <p>
                Łatwy stawia znaki losowo, Średni wygrywa, gdy może, i blokuje
                Twój natychmiastowy tryumf, a Mistrz gra bezbłędnie (minimax) —
                z Mistrzem możesz co najwyżej zremisować.
              </p>
            </div>
          </section>
        </div>
      )}

      <p className="rules-footnote">
        Zasady gry Kółko i Krzyżyk zmieniają się tylko w tym oknie. Tysiąc,
        Pan, Kierki, Memory, Connect i Statki mają osobne zasady.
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
