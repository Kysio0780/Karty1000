import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { t } from "../i18n";

/** Zasady gry Kapitan: 2 taby — Jak grać / Koniec partii. */
export function KapitanRulesBody({ onClose }: { onClose: () => void }) {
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
                 {t("Rzuć 5 kośćmi i zdobądź kolejno Kapitan (6), Statek (5) oraz Załogę (4) w maksymalnie 3 rzutach. Pozostałe 2 kości tworzą Ładunek — ich suma (od 2 do 12) to Twój wynik w rundzie.")} </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>{t("Kwalifikacja: 6, 5, 4")}</h3>
              <p>
                 {t("Kości kwalifikują się zawsze w tej kolejności: najpierw 6 (Kapitan), potem 5 (Statek), na końcu 4 (Załoga). Jeśli w jednym rzucie wypadnie 6, 5 i 4, odkładasz wszystkie trzy naraz. Dodatkowe szóstki, piątki czy czwórki wypadające poza kolejnością nie są odkładane.")} </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>{t("Ładunek i przerzut")}</h3>
              <p>
                 {t("Po zdobyciu kompletu 6-5-4 pozostałe 2 kości to Ładunek. Możesz zatwierdzić sumę (2–12 pkt) albo, jeśli zostały Ci rzuty, przerzucić obie kości Ładunku naraz. Po trzecim rzucie ładunek zatwierdza się sam.")} </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>{t("Brak kompletu")}</h3>
              <p>
                 {t("Masz maksymalnie 3 rzuty na turę. Jeśli po trzecim rzucie nie masz kompletu 6-5-4, Twoja tura kończy się z wynikiem 0 pkt.")} </p>
            </div>
          </section>
          <section>
            <span>05</span>
            <div>
              <h3>{t("Rundy i zwycięzca")}</h3>
              <p>
                 {t("Partia trwa od 1 do 10 rund (domyślnie 5) — w każdej rundzie każdy gracz wykonuje jedną turę. Kolejność idzie zgodnie z ruchem wskazówek zegara. Wygrywa gracz z najwyższą SUMĄ punktów Ładunku po ostatniej rundzie.")} </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>{t("Tryby gry")}</h3>
              <p>
                 {t("Komputer: grasz przeciw AI (Łatwy, Średni albo Trudny). Lokalnie (Hot Seat): 2–4 graczy na jednym urządzeniu, na zmianę. Wi-Fi (Salonik): gospodarz i goście grają na jednej karcie wyników, wolne miejsca zajmuje AI.")} </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="rules-list">
          <section>
            <span>07</span>
            <div>
              <h3>{t("Remis i dogrywka")}</h3>
              <p>
                 {t("Jeśli po ostatniej rundzie kilku graczy ma taką samą najwyższą sumę, grają rundy dogrywkowe (sudden death): po jednej turze każdego z remisujących, aż wyłoni się zwycięzca. Dogrywkę zaczyna następny gracz po tym, który kończył poprzednią rundę.")} </p>
            </div>
          </section>
          <section>
            <span>08</span>
            <div>
              <h3>{t("Poziomy AI")}</h3>
              <p>
                 {t("Łatwy przerzuca ładunek poniżej 6 pkt, Średni poniżej 8 pkt, a Trudny poniżej 8 pkt przy jednym rzucie zapasowym lub poniżej 9 pkt przy dwóch.")} </p>
            </div>
          </section>
          <section>
            <span>09</span>
            <div>
              <h3>{t("Poddanie i zapis")}</h3>
              <p>
                 {t("Możesz poddać partię w swojej turze — wygrywa wtedy przeciwnik (walkower). W Wi-Fi wyjście gościa w trakcie partii to walkower. Komputer i Hot Seat zapisują partię automatycznie; Wi-Fi nie zapisuje się lokalnie.")} </p>
            </div>
          </section>
        </div>
      )}
      <p className="rules-footnote">
         {t("Zasady gry Kapitan zmieniają się tylko w tym oknie. Pozostałe gry mają osobne zasady.")} </p>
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
