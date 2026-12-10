# Exit Button Implementation Plan

> **For agentic workers:** Gra Dev implements the approved design. Run only the build/type checks requested by project instructions; visual and behavior checks belong to Gra QA after user approval.

**Goal:** Replace the in-game “X” exit control with a themed Power icon and the label “Wyjdź z gry” where the layout allows.

**Architecture:** Keep the existing navigation button, click handler, confirmation flow, title and accessible name. Replace only its glyph and update responsive CSS so text is shown in the full sidebar but remains hidden in compact/mobile navigation.

**Tech Stack:** React, TypeScript, Lucide React, existing CSS.

**Spec:** `docs/superpowers/specs/2026-12-08-exit-button-design.md`

## Global Constraints

- Preserve the existing exit action: confirm before leaving an active game; otherwise return to the start screen.
- Use Lucide `Power` and the existing navigation color palette; do not use the attached red bitmap.
- Show “Wyjdź z gry” on larger layouts; keep an accessible name and title on narrow/mobile layouts with icon only.
- Do not change other navigation controls or the exit confirmation behavior.
- Gra Dev runs only `npx tsc --noEmit` and `npm run build`; QA checks require separate user approval.

## Review Focus

- The compact/mobile sidebar must remain usable with its fixed-width icon-only navigation; verify the text span remains hidden at the compact breakpoint.
- The icon must be decorative to assistive technology while the button keeps the accessible name “Wyjdź z gry”; verify button markup.
- The unchanged click handler must still choose confirmation versus start-screen navigation based on `roundInProgress`; verify the handler is untouched.

---

### Task 1: Update in-game exit control

**Files:**
- Modify: `src/App.tsx:1502-1509`
- Modify: `src/index.css:180-182, 2647-2655, 3115-3133` (responsive nav styles)

**Interfaces:**
- Consume: Existing `openExitConfirm`, `openStartPage`, and `roundInProgress`.
- Produce: A `Power` icon and visible “Wyjdź z gry” label on full sidebar layouts; an icon-only narrow control with `title` and `aria-label` unchanged.

- [ ] Replace the literal `X` with Lucide `Power` using the existing nav icon sizing/stroke convention; add the visible label in a `span`.
- [ ] Adjust only the exit item’s compact/mobile sizing if required; preserve existing responsive hiding of `.nav-item > span`.
- [ ] Verify `roundInProgress ? openExitConfirm : openStartPage` is unchanged and the `title`/`aria-label` remain “Wyjdź z gry”.
- [ ] Gra Dev runs `npx tsc --noEmit` and `npm run build`; report exact output and `CHANGED: <plik>:<linia>-<linia> # <opis>`.
- [ ] Do not run browser or game tests. Ask the user for test approval (scope and token cost) before assigning Gra QA after deployment.
