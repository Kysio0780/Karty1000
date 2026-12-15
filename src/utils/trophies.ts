/**
 * Puchary za miejsca 1–3 na listach wyników końca partii.
 * Rangi liczone metodą competition ranking („1224”): równy wynik = ta sama
 * ranga, a kolejna ranga przeskakuje ponad liczbę remisujących.
 */
export type RankDirection = "asc" | "desc";

/** Wyższy wynik = lepszy (`desc`, np. punkty Tysiąca) albo niższy = lepszy (`asc`, np. litery Pana). */
export function competitionRanks(
  values: number[],
  direction: RankDirection = "desc",
): number[] {
  return values.map((value) => {
    let better = 0;
    for (const other of values) {
      if (direction === "desc" ? other > value : other < value) better += 1;
    }
    return better + 1;
  });
}

export function trophyRank(rank: number): 1 | 2 | 3 | null {
  return rank === 1 || rank === 2 || rank === 3 ? rank : null;
}

/** 1., 2., 3. miejsce jako tekst alternatywny (alt) ikony. */
export function trophyAlt(rank: number): string {
  return `${rank}. miejsce`;
}
