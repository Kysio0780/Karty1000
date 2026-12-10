# Exit Button Design

**Intent:** Make the in-game exit control recognizable and clearly labeled while matching the application's existing icon style and colors.

**Approved direction:** Replace the literal `X` in the game navigation button with Lucide's outline `Power` icon, using the existing navigation colors. Show the text “Wyjdź z gry” alongside the icon where the sidebar has room. On narrow/mobile layouts, retain the icon-only control and expose “Wyjdź z gry” through its accessible name and title. Preserve the existing click behavior: confirm before leaving an active game; otherwise return to the start screen.

**Approaches:** Use the existing Lucide `Power` icon, or add a custom SVG / use the supplied bitmap. Lucide is preferred because the app already uses its outline icon family and the reference bitmap's red fill does not match the app palette.

**Out of scope:** Change exit confirmation behavior, redesign other navigation items, or use the supplied bitmap asset.

**Completion check:** The button renders the power icon instead of `X`, displays the requested label at larger widths, keeps an accessible label on mobile, and preserves its current action.
