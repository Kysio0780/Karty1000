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
import { t } from "../i18n";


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
           {t("Jak grać")} </button>
        <button
          type="button"
          className={tab === "end" ? "active" : ""}
          onClick={() => setTab("end")}
        >
           {t("Koniec")} </button>
      </div>

      {tab === "game" ? (
        <div className="rules-list">
          <section>
            <span>01</span>
            <div>
              <h3>{t("Cel gry")}</h3>
              <p>
                 {t("Ustaw")} {KOLKO_WIN_LENGTH}  {t("własne znaki w jednej linii na planszy")}{" "}
                {KOLKO_SIZE}×{KOLKO_SIZE}{t(": poziomo, pionowo albo po przekątnej. Jeden gracz gra krzyżykami (X), drugi kółkami (O).")} </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>{t("Ruch")}</h3>
              <p>
                 {t("Gracze stawiają znaki na zmianę. W swojej turze kliknij dowolne wolne pole planszy — zajęte pola są zablokowane. Plansza ma")}{" "}
                {KOLKO_CELLS}  {t("pól.")} </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>{t("Kto zaczyna i czyim znakiem")}</h3>
              <p>
                 {t("Pierwszą rundę zaczyna gracz 1 jako X, a gracz 2 gra O. Po każdej rundzie — także po remisie — zaczynający i znaki się zamieniają: kto wcześniej grał O, teraz zaczyna jako X.")} </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>{t("Seria i tryby")}</h3>
              <p>
                 {t("Przed grą wybierasz serię do")} {KOLKO_MIN_TARGET}–{KOLKO_MAX_TARGET}{" "}
                 {t("wygranych rund (domyślnie")} {KOLKO_DEFAULT_TARGET}{t("). W meczu pierwszy gracz z ustaloną liczbą wygranych zwycięża. Grasz z komputerem (AI: Łatwy, Średni, Mistrz) albo w salonie przez Wi-Fi z drugą osobą.")} </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="rules-list">
          <section>
            <span>05</span>
            <div>
              <h3>{t("Zwycięstwo w rundzie")}</h3>
              <p>
                 {t("Runda kończy się od razu, gdy ktoś ułoży")} {KOLKO_WIN_LENGTH}{" "}
                 {t("znaki w linii poziomej, pionowej albo po przekątnej. Ten gracz dostaje punkt w serii.")} </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>{t("Remis")}</h3>
              <p>
                 {t("Gdy wszystkie")} {KOLKO_CELLS}  {t("pól będą zajęte, a nikt nie ułoży linii trzech znaków, runda kończy się remisem. Remis nie daje punktu nikomu — wynik serii się nie zmienia i zaczyna się nowa runda.")} </p>
            </div>
          </section>
          <section>
            <span>07</span>
            <div>
              <h3>{t("Koniec meczu")}</h3>
              <p>
                 {t("Mecz wygrywa pierwszy gracz, który zdobędzie ustaloną liczbę wygranych rund. Na planszy podświetla się wtedy zwycięska linia, a po chwili pojawia się podsumowanie serii.")} </p>
            </div>
          </section>
          <section>
            <span>08</span>
            <div>
              <h3>{t("Poziomy AI")}</h3>
              <p>
                 {t("Łatwy stawia znaki losowo, Średni wygrywa, gdy może, i blokuje Twój natychmiastowy tryumf, a Mistrz gra bezbłędnie (minimax) — z Mistrzem możesz co najwyżej zremisować.")} </p>
            </div>
          </section>
        </div>
      )}

      <p className="rules-footnote">
         {t("Zasady gry Kółko i Krzyżyk zmieniają się tylko w tym oknie. Tysiąc, Pan, Kierki, Memory, Connect i Statki mają osobne zasady.")} </p>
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
