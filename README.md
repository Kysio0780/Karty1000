# Tysiac

A complete Polish-language, three-player Thousand card game. One human plays locally against Marek and Anna, two computer opponents.

## Run

- `npm install`
- `npm run dev`
- `npm run build` for a production build

## Features

- A 24-card deck, auctions, visible talon, card exchange and final contracts.
- Mandatory following suit, beating higher cards and trumping.
- Automatic king-and-queen marriages with changing trump suits.
- Eight tricks per round, contract scoring, the 800-point restriction and a 1000-point victory condition.
- Persistent game state, local statistics, adjustable opponent speed and optional sounds.
- Responsive table, keyboard-accessible cards and dialogs, reduced-motion support.
- All fonts, portraits and card artwork are served locally.

The selected rules variant does not use bombs or redeals. Rules and scoring are explained inside the game.

## Structure

- `src/App.tsx`: table, controls, AI timers and game persistence.
- `src/game.ts`: pure game reducer, legal moves, scoring and computer strategy.
- `src/components/`: cards, suit icons and accessible dialogs.
- `src/storage.ts`: browser persistence and preferences.
- `public/credits.txt`: artwork, font and rule references.

## Verify

- `npx tsc --noEmit`
- `npx tsx tests/game.test.ts`: rule fixtures and 50 complete simulated games.
- `npx playwright install --with-deps chromium`: install the browser test dependency.
- With the dev server running on port 5173: `npx tsx tests/browser-check.ts`.
- With the dev server running on port 5173: `npx tsx tests/responsive-check.ts`.

Browser checks cover a complete round, save restoration, talon exchange, automatic marriages, dialogs, restart controls and mobile touch input. Responsive checks cover fourteen viewport widths from 360 to 1920 pixels. Screenshots are saved to `artifacts/`.