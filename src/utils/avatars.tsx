/**
 * Wspólne awatary dla Tysiąc i Pan — uniknięcie importu cyklicznego.
 * Mapa nazwa → plik w public/avatars/ + fallback losowy.
 */
import { AI_NAMES } from "../game";

export const AVATAR_BY_NAME: Record<string, string> = {
  marek: "marek",
  kuba: "kuba",
  piotr: "piotr",
  tomek: "tomek",
  bartek: "bartek",
  "paweł": "pawel",
  anna: "anna",
  zofia: "zofia",
  ewa: "ewa",
  alicja: "alicja",
  magda: "magda",
  julia: "julia",
};

export { AI_NAMES };

/** Pliki awatarów wg płci — fallback dla imion spoza mapy. */
const MALE_AVATARS = ["marek", "kuba", "piotr", "tomek", "bartek", "pawel"];
const FEMALE_AVATARS = ["anna", "zofia", "ewa", "alicja", "magda", "julia"];

/**
 * Zwraca nazwę pliku awatara (bez .svg) dla podanej nazwy gracza.
 * Imiona z puli AI mają stałe przypisanie. Dla nieznanych imion fallback
 * losuje deterministycznie tylko w obrębie sugerowanej płci (polska końcówka
 * „-a” = żeńskie), żeby nie dać mężczyźnie awatara kobiety i odwrotnie.
 */
export function getAvatarForPlayer(name: string): string {
  const key = name.trim().toLocaleLowerCase("pl");
  const mapped = AVATAR_BY_NAME[key];
  if (mapped) return mapped;
  const hash = name.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const pool = key.endsWith("a") ? FEMALE_AVATARS : MALE_AVATARS;
  return pool[hash % pool.length];
}

/**
 * Komponent Avatar — wersja wspólna dla Tysiąc i Pan: img dla AI/remote,
 * UserRound dla gracza 0.
 */
import { UserRound } from "lucide-react";

export function Avatar({
  player,
  small = false,
  active = false,
  avatar,
  human = player === 0,
}: {
  player: number;
  small?: boolean;
  active?: boolean;
  avatar?: string;
  /** Czy pokazać ikonę człowieka zamiast zdjęcia awatara (domyślnie miejsce 0). */
  human?: boolean;
}) {
  return (
    <span className={`avatar ${small ? "avatar-small" : ""} ${active ? "avatar-active" : ""} avatar-${player}`}>
      {human ? (
        <UserRound size={small ? 17 : 23} strokeWidth={1.5} />
      ) : (
        <img
          src={`${import.meta.env.BASE_URL}avatars/${avatar || "marek"}.svg`}
          alt=""
          role="img"
        />
      )}
    </span>
  );
}