import { useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  WARCABY_DRAW_KING_PLIES,
  WARCABY_DRAW_REPETITIONS,
  WARCABY_SIZE,
} from "./warcaby";
import { t } from "../i18n";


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
           {t("Jak grać")} </button>
        <button
          type="button"
          className={tab === "end" ? "active" : ""}
          onClick={() => setTab("end")}
        >
           {t("Koniec partii")} </button>
      </div>
      {tab === "game" ? (
        <div className="rules-list">
          <section>
            <span>01</span>
            <div>
              <h3>{t("Cel gry")}</h3>
              <p>
                 {t("Warcaby klasyczne na planszy")} {WARCABY_SIZE}×{WARCABY_SIZE}{t(". Każdy gracz ma 12 pionów: białe stoją na dole i zaczynają, czarne na górze. Zbij wszystkie bierki przeciwnika albo zablokuj mu wszystkie ruchy.")} </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>{t("Ruch piona")}</h3>
              <p>
                 {t("Zwykły pion idzie o jedno pole po skosie do przodu, tylko po ciemnych polach. Bić może zarówno do przodu, jak i do tyłu.")} </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>{t("Bicie obowiązkowe i maksymalne")}</h3>
              <p>
                 {t("Jeśli masz bicie, musisz bić — nie wolno wykonać zwykłego ruchu. Gdy jest kilka bić, wybierasz to, które zbija najwięcej bierek; przy równej liczbie pierwszeństwo ma bicie damką. Łańcuch bić wykonujesz jednym ruchem, klikać kolejne pola lądowania.")} </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>{t("Damka i promocja")}</h3>
              <p>
                 {t("Pion, który zakończy cały ruch na ostatnim rzędzie, zostaje damką. Damka chodzi po skosie o dowolną liczbę wolnych pól i bije z odległości, lądując na dowolnym wolnym polu za bitym pionem. Pion, który tylko mija ostatni rząd w trakcie bicia, nie promuje się.")} </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="rules-list">
          <section>
            <span>05</span>
            <div>
              <h3>{t("Zwycięstwo")}</h3>
              <p>
                 {t("Wygrywasz, gdy zbijesz wszystkie bierki przeciwnika albo gdy przeciwnik nie ma żadnego legalnego ruchu w swojej turze. Partię można też poddać przyciskiem „Poddaj partię”.")} </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>{t("Remis")}</h3>
              <p>
                 {t("Remis ogłaszamy po")} {WARCABY_DRAW_KING_PLIES}  {t("półruchach damkami bez bicia i bez ruchu piona (15 każdego gracza) oraz po")}{" "}
                {WARCABY_DRAW_REPETITIONS}{t(". powtórzeniu tej samej pozycji z tą samą stroną do ruchu.")} </p>
            </div>
          </section>
          <section>
            <span>07</span>
            <div>
              <h3>{t("Kolory i rewanż")}</h3>
              <p>
                 {t("Pierwszą partię białe gracz 1 (człowiek lub gospodarz), a czarne gracz 2 (AI lub gość). „Zagraj ponownie” zamienia kolory — w kolejnej partii białymi gra gracz 2 i zaczyna.")} </p>
            </div>
          </section>
          <section>
            <span>08</span>
            <div>
              <h3>{t("Sterowanie")}</h3>
              <p>
                 {t("Kliknij lub dotknij swojego piona, a potem podświetlone pole. Na klawiaturze: strzałki przesuwają fokus po planszy, Enter lub Spacja wybiera pion i pole, Escape anuluje wybór.")} </p>
            </div>
          </section>
        </div>
      )}
      <p className="rules-footnote">
         {t("Zasady gry Warcaby zmieniają się tylko w tym oknie. Pozostałe gry mają osobne zasady.")} </p>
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
