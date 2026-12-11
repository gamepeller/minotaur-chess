# ADR-0004: Sovereign-Board `flexlayout-react` Workbench & Composable UI Core

- **Status:** Accepted
- **Date:** 2026-12-11
- **Scope:** `web/` (`minotaur-web`), minor primitive extensions in `hud/` (`@minotaur-chess/hud`)
- **Builds On:** [ADR-0003](0003-agnostic-hud-and-ariadne-aggregation.md) (Data-Model-Agnostic `hud/` & Composable `ariadne/`)

---

## 1. Context

[ADR-0003](0003-agnostic-hud-and-ariadne-aggregation.md) cleanly separated chess semantics (`ariadne/`) from generic board/widget primitives (`hud/`), but composition inside `web/` remained tightly coupled:
- `web/src/game/GameView.tsx` (~1,420 lines, ~30 `useState` hooks) combined game state, WASM/UCI/Maia engine loops, manual viewport sizing (`boardLayout.ts`), scattered hover/drag/solo booleans, and a rigid 3-column layout.
- `web/src/minotaur/hudAdapter.ts` (~1,166 lines) and `web/src/minotaur/MinotaurInspectorPanel.tsx` (~1,150 lines) required editing ~7 manual switches, unions, toggle chips, and SVG swatches whenever adding a visual cue, and collapsed 4+ distinct telemetry states (`Position Summary`, `Piece/Square Receipt`, `Drag Preview`, `HUD Controls`, `Visual Key`) into one mutually exclusive `if/else` pane.

Phase 1.1 replaces that monolith with a high-density dockable workbench built on `flexlayout-react` while keeping ~80% of frontend logic in pure, Node-testable TypeScript.

---

## 2. Decisions

### D1 — 2-Layer Sovereign Board + Read-Only Dummy Spacer (`web/` only)
- Keep `flexlayout-react` (MIT) strictly inside `web/`; `@minotaur-chess/hud` remains layout-agnostic with `react-chessboard` as its sole runtime dependency.
- **Layer 0 (Sovereign Global Board):** Renders permanently beneath `flexlayout-react` at an explicit user-controlled `boardSizePx` (never unmounts when layouts change; **never automatically grows or automatically shrinks** when panels open, close, or resize).
  - Supports a **Pin to Center** toggle (default `true`: locked to viewport center regardless of asymmetric side docks; `false`: glides to the center of the open dummy spacer rect while keeping exact fixed `boardSizePx`).
  - Supports optional board-locked Eval Bar strips (UCI left, 1-Ply right) pixel-aligned 1:1 to the 8 ranks.
- **Layer 1 (`flexlayout-react` Panel Shell):** Contains a permanent read-only dummy spacer tabset (`id: "board-spacer"`, `enableDeleteWhenEmpty: false`, `enableClose: false`, `enableDrag: false`, guarded via `onAction`).
  - When empty, `board-spacer` renders with zero tab strip, transparent background, and `pointer-events: none` so hover, drag, and resize events pass directly to the Layer 0 Board.
  - Users may freely drag side splitters across the Board or drop tabs directly onto `board-spacer` to place panels **over** the Board (opaque, `pointer-events: auto`); closing/moving them away immediately reveals the untouched Board underneath.
- **Board Mirror, Multi-Board Safety & Zero-Stutter Rendering:** Provide a dockable `board-mirror` panel synced to the same store for presets that intentionally cover the center. Extend `@minotaur-chess/hud` with an optional `boardId?: string` prop on `ChessBoardView` (defaulting via `useId()`), `allowDragOffBoard: true` (removing `react-chessboard`'s per-pixel `getBoundingClientRect` modifier while preserving clean off-board drop cancellation), a 3-layer `<MemoizedChessboard>` stack (so hover, drag-preview, and HUD updates trigger zero re-renders of the 64-square DnD board or 32 pieces), and direct `<SdfWashCanvas>` (`ctx.putImageData`, eliminating synchronous PNG encoding on piece drops).

### D2 — High-Density Tool Chrome, Flexible Panel Margins & True Overlay Widgets
- Adopt a high-density desktop tool standard: compact 24px panel tabs, 1px hairline splitters, layered flat dark slate surfaces, collapsible Inspector foldouts (`WorkbenchPrimitives.tsx`), and right-aligned `tabular-nums` readouts.
- Every panel body applies a **container-query flexible breathing margin** (`clamp(6px, 2.5cqi, 16px)` baseline, expanding flexibly up to `clamp(6px, 11cqh, 36px)` / `clamp(6px, 16cqi, 52px)` along any edge hosting a docked overlay widget) so overlay bars never obscure content at high DPI while letting content reclaim the margin smoothly when panes are squeezed tight.
- Keep **FlexLayout panels** (`PANEL_REGISTRY`: 13 full dockable panes — `position-summary`, multi-instance sticky-last + pinnable `square-receipt`, sticky `move-preview`, optional `live-context`, `hud-controls`, standalone `visual-key`, `board-mirror`, `eval-uci`, `eval-1ply`, `position`, `uci-engine`, `maia`, `engine-settings`) cleanly separated from **Overlay Widgets** (`WIDGET_REGISTRY`: `board-controls`, `board-stage-tools`, `hud-quick`, `engine-status`):
  - **Overlay Widgets (`web/src/workspace/overlayWidgets.ts`, `OverlayWidgetSystem.tsx`):** Lightweight toolbars with a micro draggable grip handle (`⋮⋮` / `⋯`, double-click to collapse to an icon pill) and 1-click **Dock on Top Rail (`↑`)** that drag seamlessly via Pointer Events between the slim ~34px **Top Dock Rail**, any inner edge (`top` / `bottom` / `left` / `right`, `start` / `center` / `end`, auto-pivoting vertical on left/right edges) **inside and on top of** any FlexLayout panel or the open Board Stage viewport, or **free-floating** anywhere inside a host surface (using resize-safe normalized `0..1` anchors). Closing a hosting panel cleanly relocates orphaned widgets back to the Top Rail.
- **WYSIWYG Layout Authoring:** Persist workspace state (`version: 2`, `flexLayout`, `widgets`, `board`) to `localStorage` with schema validation (plus automatic v1 migration), and expose 1-click **Copy Layout JSON** / **Import Layout JSON** actions so default layouts and presets can be authored directly in the live UI.

### D3 — Headless Pure-TS Core (Zustand + Interaction FSM + Declarative Layer Registry + Root Engine Controllers)
- **Zustand (`zustand`, MIT) selector store (`web/src/state/`):** Decouples dockable panels from prop-drilling and isolates 60fps square-hover updates so unrelated panels do not re-render.
- **Headless Engine Controllers (`web/src/engines/EngineControllers.tsx`):** Telemetry WASM, UCI Web Worker streaming, and Maia-2 inference + auto-reply mount once at the app root *above* `<Layout />` and write into the store. Moving, closing, or switching layouts never cancels searches or reloads models.
- **Pure-TS Interaction FSM (`web/src/minotaur/interactionFsm.ts`):** Replaces scattered hover/drag/solo booleans with one explicit discriminated-union state machine (`idle`, `hovering`, `selected`, `dragging`, `promoting`, `soloPreview`, `peeking`) with deterministic precedence rules.
- **Declarative Board-Layer Registry (`web/src/minotaur/layerRegistry.ts`):** Registers every board visual cue once (id, group, label, detail, defaults, presets, solo filter, swatch spec) as the single source of truth driving board rendering, `HUD Controls` toggles/presets, hover-to-solo, hold-to-peek, and the standalone `Visual Key` panel.

### D4 — Lean Permissive Stack & Testability Pyramid
- Add strictly permissive frontend dependencies to `web/` only: `flexlayout-react` (MIT), `zustand` (MIT), `@base-ui/react` (MIT, unstyled portal popovers/menus/tooltips that never clip inside FlexLayout's `overflow: hidden` panes), and `lucide-react` (ISC, tree-shaken UI icons).
- Add dev-only quality/testing tools: `@biomejs/biome` (MIT/Apache-2.0) for fast TS/React linting & formatting, plus `happy-dom` and `@testing-library/react` (MIT) for thin DOM mount & cross-panel wiring tests alongside ~85% pure-TS Node Vitest coverage.
- Export `BoardColorPickerPanel` and `BoardSwatchIcon` from `@minotaur-chess/hud` (keeping zero extra runtime dependencies in `hud/`) so `web/` can portal the color picker cleanly via `@base-ui/react` `<Popover>`.

---

## 3. Consequences

- Adding a new board visual cue (Phases 1.3 & 3) or a new workbench panel/widget (Phases 1.3, 1.4, & 2) becomes a single localized registration rather than cross-cutting edits to a monolithic view.
- All state transitions, FSM rules, layer resolution, and layout serialization/guard invariants run in milliseconds under Node Vitest without a browser, while `just test` and `just test-sandbox` continue to verify full monorepo and flattened-sandbox parity.
- **Known Platform Caveat:** Live Chromium profiling showed FlexLayout's JS `dragover` handler runs in `0.1–0.2 ms` with zero tab churn; remaining tab-redocking sluggishness on Windows comes from Chromium's native HTML5 `DoDragDrop` modal loop (whereas splitter resize and overlay widgets use Pointer Events). Tracked in [docs/backlog.md](../backlog.md) as an optional future Pointer-Event tab-drag upgrade.
