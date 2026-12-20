# AGENTS.md

Guide for coding agents working in this repo. Read `README.md` and `docs/content-rights.md` too.

## Stack and commands

- Svelte 5 + Vite, strict TypeScript. One build ships as an installable PWA and as the page in a thin Tauri Linux shell.
- `npm run typecheck`: svelte-check plus `tsc` for node config.
- `npm test`: Vitest unit tests.
- `npm run build`: production Vite build (registers the service worker).
- `npm run test:e2e`: Playwright (Chromium); builds and serves its own preview.
- `npm run tauri:check`: `cargo check` of the Linux shell (needs Rust and WebKitGTK dev libraries).
- `npm run convert:check -- <pdf> --overrides <file>`: runs the converter on a book file you hold outside the repo, with an optional item overrides JSON kept beside that book. Never copy either into the repo.

## Repo map

- `src/format/`: book types (`types.ts`), converter (`extract-book.ts`, `structure-book.ts`, `import-book.ts`), parsers (`read-*.ts`, item overrides/checks), validator (`validate.ts`).
- `src/engine/`: game state and Undo turn history (`state.ts`, `restore.ts`), rules, dice, items, skills. No UI or storage imports.
- `src/storage/`: save format and `SAVE_VERSION` (`types.ts`), migrations (`migrate.ts`), IndexedDB and in-memory adapters.
- `src/ui/`: Svelte 5 views and cards, plus wording helpers (`wording.ts`, `*-wording.ts`).
- `src/systems/gnat/`: the demo rules system file. `src/platform/`: service worker and Tauri-vs-web check.
- `src-tauri/`: Linux shell, capabilities and icons.
- `scripts/`: `convert-check.ts`, `build-convert-fixtures.ts`.
- `tests/unit/`, `tests/e2e/`, `tests/fixtures/` (original Salt Marsh and other original sample books; `tests/fixtures/convert/` holds generated original PDF/EPUB/txt converter fixtures).
- `docs/`: architecture, format, content rights, approved design notes (`pNN-*.md`).

## Content and security (strict)

- NEVER commit published book text: not in code, tests, fixtures, comments, commit messages or docs.
- Keep 7-word overlap with any source book at 0. Only unavoidable generic routing labels (e.g. "turn to N" formats) may match, and keep even those minimal.
- Never commit book PDFs, `.txt` extracts, overrides JSON, secrets or keys, or review/test screenshots and demo videos (PNG, MP4, webm captures). The only PDFs/txt allowed are the generated original fixtures in `tests/fixtures/convert/`; the tracked icons (`public/icons/`, `src-tauri/icons/`) and `docs/design-reference/` images are fine.
- All fixtures use original Salt Marsh prose (or other original samples already in the repo).
- No personal info or absolute local paths in anything committed. See `docs/content-rights.md`.

## UI and design

- Palette is fixed: no new colours.
- Interactive buttons are 44px tall. Nothing that is not a button may look like one.
- Write `§` with no space after it (`§24`).
- Passage text is shown verbatim; never reword it.
- Follow approved design handoffs exactly. No independent UI changes. Where a handoff and a preview differ, the handoff text wins.

## Testing, CI and gotchas

- CI Linux fonts measure wider than local fonts. Assert layout rules, not pixel counts: e.g. row buttons share one width per page, height >= 44px when a label wraps, exactly 44px on one line.
- Interactive section/card state (rolls, rerolls, applied results) must live in `GameState`, the save format and the Undo turn history. When the save shape changes, bump `SAVE_VERSION` and add a clean migration in `src/storage/migrate.ts` with a unit test. A fresh visit to a section resets per-section card state.
- Demo recording specs (`tests/e2e/p*-record.spec.ts`) are in the Playwright `testIgnore` list unless `DEMO_CURSOR=1`. Add every new record spec to that list in `playwright.config.ts`.
- Phone screenshots: hide `.mobile-dock` only during capture via `page.evaluate` (`style.display = 'none'`, restore after). The CSP blocks `addStyleTag`. Never change app code for screenshots.
- Test/demo videos: H.264 MP4 only (`-pix_fmt yuv420p -movflags +faststart`), never webm. Do not commit them.
- Playwright starts its own preview on `127.0.0.1:4173` with `--strictPort` and fails if the port is taken. Do not kill other people's servers; use a local uncommitted config on another port (e.g. a git-ignored `playwright.local.config.ts`).

## Git and PRs

- Small, working commits with sentence-case messages.
- One PR per feature, on a branch from the latest `main`.
- Before pushing run `npm run typecheck`, `npm test`, `npm run test:e2e` and `npm run build`.
- Wait for both CI checks, `web` and `linux-shell` (`.github/workflows/checks.yml`), to pass.
- Never merge PRs; the owner merges.
