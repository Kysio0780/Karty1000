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

/** Zwraca nazwę pliku awatara (bez .svg) dla podanej nazwy gracza. */
export function getAvatarForPlayer(name: string): string {
  const key = name.trim().toLocaleLowerCase("pl");
  const mapped = AVATAR_BY_NAME[key];
  if (mapped) return mapped;
  const hash = name.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return AI_NAMES[hash % AI_NAMES.length].toLocaleLowerCase("pl").replace("ł", "l");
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
}: {
  player: number;
  small?: boolean;
  active?: boolean;
  avatar?: string;
}) {
  return (
    <span className={`avatar ${small ? "avatar-small" : ""} ${active ? "avatar-active" : ""} avatar-${player}`}>
      {player === 0 ? (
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