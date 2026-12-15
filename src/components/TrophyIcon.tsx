import { trophyAlt, trophyRank } from "../utils/trophies";

/**
 * Ikona pucharu 1/2/3 miejsca w slocie 28×28 CSS px.
 * Dla rang spoza podium zwraca null (lista sama decyduje, co pokazać).
 */
export function TrophyIcon({
  rank,
  className = "",
}: {
  rank: number;
  className?: string;
}) {
  const podium = trophyRank(rank);
  if (podium === null) return null;
  return (
    <img
      className={`trophy-icon ${className}`.trim()}
      src={`${import.meta.env.BASE_URL}icons/puchar-${podium}-miejsce.svg`}
      alt={trophyAlt(podium)}
      width={28}
      height={28}
      draggable={false}
    />
  );
}
