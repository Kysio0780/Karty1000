import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { t } from "../i18n";


/** Zasady gry Chińczyk (SPEC 32): 2 taby — Jak grać / Koniec partii. */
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
              <h3>{t("Plansza i cel")}</h3>
              <p>
                 {t("Plansza 15×15: krzyż z 52 polami toru, cztery bazy w narożnikach i cztery osobne miejsca domu na kolor. Każdy gracz ma 4 pionki w swoim kolorze. Czerwony zaczyna, potem kolej na Zielonego, Żółtego i Niebieskiego (kolejność bez kolorów, których nie ma w partii). Wygrywa ten, kto pierwszy wprowadzi wszystkie 4 pionki do domu.")} </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>{t("Rzut i wyjście z bazy")}</h3>
              <p>
                 {t("Rzucasz kostką (1–6). Pionek wychodzi z bazy na własne pole startowe dopiero po wyrzuceniu 6. Jeśli wszystkie pionki są w bazie, a rzut nie jest szóstką, masz w tej samej turze do trzech prób. Za każdą szóstkę po wykonanym ruchu rzucasz jeszcze raz — ale trzy szóstki z rzędu kończą turę bez ruchu. Na własnym polu startowym stoi Twój pionek? Żaden pionek z bazy nie może wtedy wyjść w tym rzucie — rusz pionek ze startu albo inny pionek z toru.")} </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>{t("Ruch i bicie")}</h3>
              <p>
                 {t("Pionek porusza się do przodu o liczbę oczek z kostki i przeskakuje nad wszystkimi polami, także zajętymi — nie ma blokad. Na jednym polu toru może stać tylko jeden pionek: lądując na polu przeciwnika, bijesz jego pionka do bazy (także na polu startowym i na bramce). Nie możesz jednak wylądować na własnym pionku — wybierz wtedy inny ruch. Gdy po rzucie żaden pionek nie może się ruszyć, tura przechodzi dalej sama, także po 6 i bez dodatkowego rzutu.")} </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>{t("Dom — cztery osobne miejsca")}</h3>
              <p>
                 {t("Po pełnym okrążeniu (51 pól toru) pionek wchodzi do domu tylko dokładnym rzutem: `pos + dice` musi wypaść na miejsce 1–4 domu. Nadmiar oczek nie przechodzi — taki pionek nie rusza się tym rzutem. Zajęte miejsce domu też jest niedostępne, więc wybierasz inny pionek albo czekasz na lepszy rzut. Pionek w domu nie rusza się i nie może być zbity. Nie ma wspólnej mety — każdy kolor ma własne cztery miejsca.")} </p>
            </div>
          </section>
          <section>
            <span>05</span>
            <div>
              <h3>{t("Tryby gry")}</h3>
              <p>
                 {t("Komputer: grasz Czerwonymi przeciw AI (Łatwy, Średni albo Trudny). Lokalnie (Hot Seat): 2–4 graczy na jednym urządzeniu, na zmianę. Wi-Fi (Salonik): gospodarz i goście grają na jednej planszy, wolne miejsca zajmuje AI.")} </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>{t("Sterowanie")}</h3>
              <p>
                 {t("Kostka to duży przycisk w panelu tury — klikasz ją w swojej turze. Po rzucie podświetlają się pionki z legalnym ruchem; kliknięcie w pionek (albo w podświetlone pole toru) wykonuje ruch. Przy jedynym możliwym ruchu pionek rusza się sam. Na klawiaturze: Tab przechodzi między pionkami i kostką, strzałki ←/→/↑/↓ zmieniają pionek, Enter lub Spacja wykonuje akcję.")} </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="rules-list">
          <section>
            <span>07</span>
            <div>
              <h3>{t("Wygrana")}</h3>
              <p>
                 {t("Pierwszy gracz, który wprowadzi wszystkie 4 pionki do domu, wygrywa partię (domyślnie gra kończy się w tym momencie). W opcji „gra do pełnego ukończenia” partie trwają do mety wszystkich graczy o kolejne miejsca: drugie, trzecie, czwarte.")} </p>
            </div>
          </section>
          <section>
            <span>08</span>
            <div>
              <h3>{t("Brak ruchu i trzy szóstki")}</h3>
              <p>
                 {t("Jeśli po rzucie żaden pionek nie może się ruszyć (na przykład wszystkie lądują na Twoich pionkach albo zajęte jest miejsce domu), tura przechodzi dalej po chwili. Trzy szóstki z rzędu w jednej turze kończą ją natychmiast, bez ruchu.")} </p>
            </div>
          </section>
          <section>
            <span>09</span>
            <div>
              <h3>{t("Remis")}</h3>
              <p>
                 {t("Licznik tur bez postępu rośnie o 1 za każdą pełną rundę bez bicia i bez wejścia pionka do domu; każde bicie i każde wejście do domu zeruje licznik. Po 300 takich rundach partia kończy się remisem.")} </p>
            </div>
          </section>
          <section>
            <span>10</span>
            <div>
              <h3>{t("Poddanie i walkower")}</h3>
              <p>
                 {t("W swojej turze możesz poddać partię przyciskiem „Poddaj się”. Twoje pionki znikają z planszy, a gra toczy się dalej. W Wi-Fi wyjście gościa w trakcie partii to walkower: jego pionki znikają, pozostali grają dalej, a salonik zostaje otwarty.")} </p>
            </div>
          </section>
          <section>
            <span>11</span>
            <div>
              <h3>{t("Tryby gry i zapis")}</h3>
              <p>
                 {t("Komputer i Hot Seat zapisują partię automatycznie — po odświeżeniu strony wracasz do niej przyciskiem „Kontynuuj”. Partie Wi-Fi nie zapisują się lokalnie. Menu i „Nowa gra” czyszczą zapis.")} </p>
            </div>
          </section>
        </div>
      )}
      <p className="rules-footnote">
         {t("Zasady gry Chińczyk zmieniają się tylko w tym oknie. Pozostałe gry mają osobne zasady.")} </p>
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
