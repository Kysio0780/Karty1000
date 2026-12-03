import type { CSSProperties } from "react";
import type { Suit } from "../game";

export default function SuitIcon({
  suit,
  size = 18,
  className = "",
  style,
}: {
  suit: Suit;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const paths: Record<Suit, string> = {
    hearts:
      "M12 21S2 15.2 2 8.6C2 3 9 1.5 12 6c3-4.5 10-3 10 2.6C22 15.2 12 21 12 21Z",
    diamonds: "M12 1 22 12 12 23 2 12Z",
    spades:
      "M12 1C9 5 2 9 2 14a5 5 0 0 0 8 4c0 2-1 3-2 4h8c-1-1-2-2-2-4a5 5 0 0 0 8-4C22 9 15 5 12 1Z",
    clubs:
      "M12 2a4.5 4.5 0 0 0-3.5 7.3A5 5 0 1 0 10 18c0 2-1 3-2 4h8c-1-1-2-2-2-4a5 5 0 1 0 1.5-8.7A4.5 4.5 0 0 0 12 2Z",
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
      style={style}
    >
      <path d={paths[suit]} />
    </svg>
  );
}
