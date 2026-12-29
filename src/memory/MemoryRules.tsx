import { useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  MEMORY_CARD_COUNT,
  MEMORY_MAX_PLAYERS,
  MEMORY_PAIR_COUNT,
  MEMORY_RANKS,
} from "./memory";
import { t } from "../i18n";


/**
 * Zasady gry Memory (SPEC 19, sekcja 5). Liczby bierzemy ze stałych silnika
 * `src/memory/memory.ts`, żeby instrukcja nie rozjechała się z kodem.
 */
export function MemoryRulesBody({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<"game" | "solo">("game");
  const rankNames: Record<string, string> = {
    "9": t("dziewiątki"),
    "10": t("dziesiątki"),
    J: t("walety"),
    Q: t("damy"),
    K: t("króle"),
    A: t("asy"),
  };
  const ranksText = MEMORY_RANKS.map((rank) => rankNames[rank] ?? rank).join(", ");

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
          className={tab === "solo" ? "active" : ""}
          onClick={() => setTab("solo")}
        >
           {t("Solo i koniec")} </button>
      </div>

      {tab === "game" ? (
        <div className="rules-list">
          <section>
            <span>01</span>
            <div>
              <h3>{t("Cel gry")}</h3>
              <p>
                 {t("Na stole leży")} {MEMORY_CARD_COUNT}  {t("zakrytych kart:")} {ranksText}  {t("w czterech kolorach. Parę tworzą dwie karty tej samej rangi i tego samego koloru: czerwone (kiery i karo) albo czarne (piki i trefle). Do zebrania jest")} {MEMORY_PAIR_COUNT}  {t("par, a każda znaleziona para to punkt dla gracza, który ją odkrył.")} </p>
            </div>
          </section>
          <section>
            <span>02</span>
            <div>
              <h3>{t("Tura")}</h3>
              <p>
                 {t("Na swojej turze odkrywasz dwie karty. Jeśli nie tworzą pary, obie zostają przez chwilę jawne, a potem zakrywają się i kolej przechodzi do następnego gracza. Wszyscy widzą odkryte karty, więc warto zapamiętywać, gdzie leżą.")} </p>
            </div>
          </section>
          <section>
            <span>03</span>
            <div>
              <h3>{t("Para")}</h3>
              <p>
                 {t("Trafiona para zostaje na stole jako przygaszona i należy do gracza, który ją odkrył. Nie da się jej już wybrać ani oddać innemu graczowi.")} </p>
            </div>
          </section>
          <section>
            <span>04</span>
            <div>
              <h3>{t("Dodatkowa tura")}</h3>
              <p>
                 {t("Po znalezieniu pary ten sam gracz odkrywa dalej. Tura kończy się dopiero po pierwszym chybieniu. Dzięki temu jedna dobra passa może oddać kilka par pod rząd.")} </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="rules-list">
          <section>
            <span>05</span>
            <div>
              <h3>{t("Solo")}</h3>
              <p>
                 {t("W trybie solo grasz sam, bez przeciwników i AI. Liczą się pary oraz próby: jedna próba to jedno odkrycie dwóch kart. Wynikiem jest liczba par (wszystkie")} {MEMORY_PAIR_COUNT}{t(") i liczba prób, których potrzebowałeś na ich znalezienie.")} </p>
            </div>
          </section>
          <section>
            <span>06</span>
            <div>
              <h3>{t("Koniec i remis")}</h3>
              <p>
                 {t("Gra kończy się, gdy wszystkie")} {MEMORY_PAIR_COUNT}  {t("par zostaną znalezione (wieloosobowo) albo wyczerpiesz pary (solo). W grze na")} {MEMORY_MAX_PLAYERS}  {t("osoby wygrywa gracz z największą liczbą par, a przy równej liczbie par jest remis. W Memory można grać od 1 do")} {MEMORY_MAX_PLAYERS}  {t("osób: offline z AI albo w saloniku przez Wi-Fi. Partia przez Wi-Fi nie zapisuje się na urządzeniu.")} </p>
            </div>
          </section>
        </div>
      )}

      <p className="rules-footnote">
         {t("Zasady gry Memory zmieniają się tylko w tym oknie. Tysiąc, Pan i Kierki mają osobne zasady.")} </p>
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
