# Makao player seat panels

## Intent
Make the Makao opponent panels match the supplied table reference: balanced, consistently sized player fields, inward-facing composition, and the character avatars already used in Tysiąc.

## Goals and boundaries
- Keep the existing seat positions: one opponent at the top, two at the sides, three at top and sides.
- Keep all panel text horizontal and readable. Mirror the side panels so the avatar sits toward the outside and the card count toward the table center.
- Reuse the Tysiąc avatar mapping without introducing a circular import.
- Change only the Makao table presentation. Preserve gameplay, hand visibility, card sizing, and Tysiąc/Pan.

## Approaches
- Rotate the whole panel per seat: spatially directional, but turns side text vertical and makes it harder to read.
- Keep text horizontal and mirror the side compositions: selected by the user because it remains legible and matches the reference.

## Implementation direction
Adjust the Makao opponent component and its CSS for equal panel proportions and mirrored left/right content. Share the existing avatar lookup through a small utility if needed; keep the Tysiąc appearance and behavior unchanged. Preserve responsive seat layouts and existing active-player and card-count indicators.

## Verification
Gra Dev checks compilation only. Browser checks of the deployed app require separate user approval; verify 1, 2, and 3 opponents at desktop and mobile widths, including panel symmetry, inward-facing count placement, avatar rendering, and no overlap or horizontal scrolling.
