# Plan: Architecture page — catalog refresh + learner-friendly Evolution and Attention tabs

## Context

`llm-pro.cn/#/architecture` has two tabs that are hard for a learner to read, and its model catalog is three months old (snapshot 2026-09-12).

What exploration found:

- **Evolution tab (「模型演进」)** is not an evolution view. It is a newest-first list of 22 collapsed cards (`src/components/ModelEvolution.tsx`, 106 dense lines). No timeline, no lineage, no starting point. Lineage (`predecessorId`) is only used as a dropdown default. Explanations are mostly "do not infer X" caveats; the old 「为什么重要」 notes are no longer rendered.
- **Attention tab (「注意力演进」)** is an expert KV-cache lab. Because your Mac has Reduce Motion on, you never see the 3D scene: you get `Fallback`, a grid of boxes with **no arrows at all**. It also lands on GQA (not vanilla attention), at a frame where the token attends only to itself, with captions that talk about other mechanisms, and near-uniform weights (0.06–0.19) that do not look like "words looking at each other".
- **Catalog** has data defects: duplicate vendor names (`'阿里 Qwen'` vs `'Qwen'`) split the Provider filter; a missing weights mapping yields `huggingface.co/undefined`; a stray `model` param leaks between tabs.

Decisions you made: Guided lesson + Lab for attention; catalog covers **existing vendors only**; **three phases, each deployed**; **keep English labels** with Chinese explanations.

Intended outcome: a learner lands on either tab and knows within seconds what they are looking at, where to start, and how to go deeper — with nothing depending on animation or WebGL.

## Ground rules (all phases)

- **Branch:** `feat/architecture-learner-refresh`, cut from the current `feat/export-pdf-copilot-compose` HEAD (4492c1f), not from `main`. Production is built from this lineage (PRs #15/#16 unmerged); deploying a `main`-based tree would roll back export-PDF.
- **Pure logic in `.ts` modules** with sibling `*.test.ts` (vitest is node-env, `src/**/*.test.ts`). DOM tests may use `// @vitest-environment happy-dom` as `src/components/ui/SegmentedTabs.test.ts` does.
- **Gates per phase:** `npm run typecheck`, `npm test`, `npm run build` (no lint script exists).
- **Copy:** English labels/headings, Chinese explanations, positive voice first, caveats demoted to one line.
- **No new dependencies.** No KaTeX (154 KB gz on a slow link) — reuse the role-coloured formula pattern in `src/components/kda/Formula.tsx`. No framer-motion in new views; CSS transitions only under `prefers-reduced-motion: no-preference`.
- **Delivery:** implementation by dedicated subagents (no worktrees under `.claude/worktrees`), then codex CLI E2E QA (browser + API, local `qa_img` env, `localhost:5173`), fix agreed P0/P1 for up to 3 rounds, then `scripts/deploy.sh` and a production re-check. After approval this plan is saved as `PLAN-architecture-learner-refresh.md` in the repo root.

## Phase 1 — Catalog refresh and data hygiene (S–M)

**Hygiene**
- New `src/data/architectureVendors.ts`: `VENDORS` and `FAMILIES`; vendor is derived from family, so duplicates cannot recur.
- `src/data/architectureModels.ts`: merge `baselineProfiles` / `legacyWeights` / `predecessor` / the L51 family ternary into one `LEGACY` record; per-entry `verifiedOn` (old entries stay 2026-09-12 — they are not re-read); `releaseNote` no longer overwritten in `freezeProfile` (L185).
- New `src/lib/architectureUrl.ts`: `TAB_PARAMS`, `paramsForTab()`. `ArchitecturePage.tsx:54` `setTab` strips params the target tab does not own. Mechanism chips link with `from=<modelId>` instead of `model=` (`ModelEvolution.tsx:96`).

**New entries** (via the `fresh()` path; each must pass the gate below)
- DeepSeek-V4.1-Flash-1017 (2026-10-17), DeepSeek-V4-Flash-Vision-Exp (2026-08-31; first check whether it was omitted on purpose)
- Qwen4-35B-A3B (2026-12-04); Qwen3.8-27B if official and absent
- MiniMax-M3.1-Flash (2026-10-23)
- Kimi K3.1 Pro (~2026-11-04)
- Mistral Large 4 (~2026-11)
- NVIDIA Nemotron 3.5 Super VL (2026-10-15)
- Meta Muse Spark Open (2026-10-15, gated repo)
- Also check the official `zai-org` and `google` orgs for anything after GLM-5.3 / Gemma 4 12B.

**Inclusion gate:** official-org Hugging Face repo with weights and a recorded commit SHA (`architectureRevisions.ts`); licence read from the repo; date from the official announcement (month precision if unsure); at least 3 of 8 axes source-backed, otherwise the model goes in a short "released, architecture not disclosed" footnote instead of a profile. Web-search figures are leads only. Known traps: M3.1-Flash and K3.1 Pro report the same sizes as their predecessors (likely refreshes); Qwen4's "~56B total" must not be turned into a lookup-memory number by subtraction.

**Also:** new read-only `scripts/architecture-revisions.mjs` (HF API → SHAs); bump `CATALOG_VERSION`; refresh the 「代表模型」 column in `src/data/attention.ts`; update `docs/architecture-lab.md` and the stale "add a model" section of `EXTENDING.md`.

**Tests:** characterization of the 22 existing entries before the refactor; no `undefined` weights URL; 40-hex revision per model; every predecessor resolves; vendor normalization; `paramsForTab`.

Out of scope: the pricing tab (`src/data/pricing.ts`, as of 2026-08) and `src/data/models.ts` (inference calculators).

## Phase 2 — Evolution tab redesign (L)

**Layout, top to bottom:** storyline rail → evolution map → model dossier → catalog list (secondary view) → glossary.

1. **Evolution map** (default view). One lane per vendor, time on the x-axis, models as HTML buttons over SVG edges (SVG text cannot wrap; reuse the `.arch-scene-labels` approach). Each node shows up to two "+TERM" badges for what it introduced versus its predecessor. Quarter-based piecewise x-scale so 2026 is not crushed; empty quarters drawn hatched. Under 720px the map becomes compact dots and the labelled content is the list grouped by vendor.
2. **Storyline** — seven teaching beats giving a reading order, each with problem / idea / trade-off in 2–3 Chinese sentences, highlighting its models on the map, with a "Start here" cue and a link into the attention tab: modern baseline → MoE as default → compress KV → sparse reads → compress and share history → fixed-size state → beyond attention. Labelled as a teaching narrative, not causal proof.
3. **Model dossier** replaces the expanded card: lead with "what changed / why it matters"; a labelled architecture strip; the 8 axes as a diff against the baseline (＋new / ~changed / =same / ?not disclosed, glyph plus text, unchanged axes collapsed with a count); parameters showing disclosed cells only with an active/total bar; evidence, SHA and sources under one "Evidence & sources" disclosure.
4. **Catalog list** kept as `evo=list`: filters list only terms in use; compare moves to a sticky tray plus a `<dialog>` sheet with differing cells highlighted and a "differences only" toggle.
5. **Terms:** `Term` becomes a button with a dotted underline and a portaled popover (bottom sheet ≤600px), plus a plain `TermLabel` for use inside links. New `CONCEPTS` record (KV cache, prefill/decode, total vs active params, RMSNorm, SwiGLU, FP8, ablation…) kept separate from `TERMS` so the feature filter is unaffected. `Glossary` shows basics first.

**Files**
- Pure logic, `src/lib/evolution/`: `axisDiff.ts` (term-set diff + authored `delta` override — label diffs give false positives), `timelineLayout.ts`, `storyline.ts`, `compareRows.ts`, `parameterFacts.ts`.
- Data: `src/data/architectureStories.ts` (`what` / `why` per model, newly authored and seeded from the architecture-relevant highlights in `models.ts`, not copied — some old notes carry pricing/presales claims), `src/data/evolutionStoryline.ts`; optional fields on `ArchitectureModel` (`story`, `mapLabel`, `predecessorKind` so variant/new-base edges draw dashed).
- Components, `src/components/evolution/`: `EvolutionMap`, `StorylineRail`, `ModelDossier`, `AxisDiffList`, `ArchitectureStrip`, `ParameterFacts`, `ProvenanceDisclosure`, `CatalogList`, `CompareTray`, `CompareSheet`, `evolution.css` (`arch-evo-*`). `ModelEvolution.tsx` becomes a thin orchestrator.

**URL contract:** `evo=map|list`, `model`, `models` (unchanged), `cmp=1`, `beat`, `vendor`, `feature`. Legacy links keep their meaning: `models` with 2+ ids opens the list with the compare sheet; `model` alone selects it on the map.

**Accessibility:** roving tabindex on nodes, arrow keys within and across lanes, `aria-live` selection line; nothing depends on motion.

**Tests:** pinned diff table for every predecessor edge; layout invariants (monotonic x, same-month same x, no label overlap); beats reference existing ids; story coverage for every model; popover Esc/focus return. Evolution browser checks move to `scripts/evolution-repro.py` using `data-testid`s.

## Phase 3 — Attention tab: Guided lesson + readable Lab (L, two deploys)

**Routing** (`src/lib/attention/routeState.ts`): `mode=guide|lab` wins; `lesson` → Guide; any of `mechanism`, `compare`, `head`, `view`, or `frame` > 0 → Lab; otherwise Guide. So bare `tab=attention` and your `trace=2&frame=0` URL land on the Guide; every other existing deep link opens the Lab at the same state. Mode switches push history so Back returns to the lesson step.

### 3a — Guided lesson, chapter 1 (deploy first)
- New entry `src/components/architecture/attention/AttentionTab.tsx` with a 「Guide | Lab」 switch; `AttentionLab.tsx` untouched in this step.
- `src/lib/attention/lesson.ts`: a small independent module (the engine never computes future scores and its fixtures are pinned by tests) that reuses the real math from `engine.ts` (`attend`, `softmax`, `project`). Fixture: a six-token pronoun sentence such as 「小猫 追 老鼠 因为 它 饿」 with hand-designed one-decimal values so 它 → 小猫 is visibly the peak and every multiply-add is hand-checkable. Labelled "teaching values, not model weights".
- Seven user-paced steps, one idea each — picture (SVG/HTML), plain explanation, the formula with the current term highlighted, tensor shapes, and one "try it": ① token → vector ② Q / K / V roles ③ score = Q·K (tap a cell to see the arithmetic) ④ causal mask ⑤ ÷√d + softmax → weights ⑥ weighted sum of V ⑦ four heads → Concat → Wᴼ. Click any token to make it the query; "guess first, then reveal"; a "you are here" strip linking to the Transformer tab; Lab stage names shown on steps.
- Prev/Next, a clickable step rail, ←/→ (guarded so tabs, sliders and selects keep native arrows — `src/lib/attention/shortcuts.ts`).

### 3b — Lab made readable, then chapters 2–3
- **Split** `AttentionLab.tsx` (31 KB) into `attention/lab/*` (`LabPanel`, `LabToolbar`, `PlaybackBar`, `WeightsTable`, `DeepDive`, `GrowthChart`, …); playback/URL sync moves verbatim into `useLabPlayback.ts`.
- **Real 2D diagram** `SceneDiagram2D.tsx` replaces the box grid and becomes the default renderer for everyone; 3D is opt-in (`view=3d`), three.js no longer fetched by default. New `layout2d.ts`: one shared token-column grid flowing top to bottom (project → cache → route → score/weights → head outputs → concat/output); edges are vertical strands that cannot cross; width and opacity scale with weight relative to the row maximum (number printed, stated in the legend); future columns hatched as masked. `sceneGraph.ts` gains additive `role` / `row` / `col`.
- **Per-mechanism captions** (`captions.ts`, six family templates + overrides; no caption names a foreign mechanism); empty Route stage skipped for dense mechanisms.
- **Step-paced playback** by default, auto-advance opt-in; visible keyboard hints; focused-head scores and weights beside the diagram; blocks regrouped into "This step" (always visible) and "Go deeper" (memory ledger, tensor inspector, storage, theory alignment).
- **Fixes:** legend and consistent colours (head = hue, KV group = position, never hue); labels ≥12px on axes; phone scroll trap (`touch-action`); the backwards 2D/3D toggle; reduced-motion users may opt into static 3D. App-generated Lab links carry `frame=45` (a non-trivial state).
- **Chapter 2 "Why a KV cache":** prefill fills the mask triangle at once, decode adds a row; what is stored and how it grows (reuses `GrowthChart`).
- **Chapter 3 "How attention evolved":** the 13 mechanisms grouped by the problem they solve (share K/V · compress · window · sparse selection · state instead of cache), each as same / changes / saves / pays against the chapter-1 picture with an "Open in Lab" link. Evolution-tab chips retarget here.
- Attention basics (Q, K, V, head, softmax, causal mask, KV cache, prefill, decode) added to `CONCEPTS`.

**Tests:** lesson oracle + showcase assertions; route table including your URL and every link in `docs/architecture-lab.md`; layout suite over 13 mechanisms × 48 frames × three widths (in bounds, no overlap, zero strand crossings); caption coverage; frame skipping in compare mode; shortcut guards. `scripts/architecture-repro.py` updated (default canvas count 0; 3D checks behind `view=3d`).

## Verification (every phase)

1. `npm run typecheck && npm test && npm run build`.
2. Browser regression scripts (`scripts/architecture-repro.py`, `scripts/evolution-repro.py`) against the local dev server.
3. Manual/codex QA in a **visible** tab: 1440px and 390px; a run with Reduce Motion on (your real setup); keyboard-only pass; legacy deep links from `docs/architecture-lab.md` still resolve.
4. Phase 1 extra: spot-check three new entries against their pinned Hugging Face README; Provider filter shows one Qwen and one Z.ai.
5. Deploy with `scripts/deploy.sh`, then re-check the two URLs from your request on llm-pro.cn.

## Open items I will decide during implementation unless you say otherwise

- Lesson uses its own sentence, not the Lab's, to avoid "same sentence, different numbers".
- 3D scene is kept as opt-in rather than removed.
- Old catalog entries keep their 2026-09-12 verification date.

## Delivery record

Added after delivery (2026-12-08). The plan body above is unchanged and is kept as approved; where it differs from what shipped, this section and `docs/architecture-lab.md` are current.

**Shipped commits** (branch `feat/architecture-learner-refresh`)

| Commit | Phase | What it delivered |
| --- | --- | --- |
| `93e7961` | 1 — Catalog refresh and data hygiene | Catalog to 2026-12-07 (22 → 30 open-weight profiles, per-entry `verifiedOn`), vendors derived from families (`architectureVendors.ts`), the `LEGACY` record, `TAB_PARAMS` / `paramsForTab` so one tab's params cannot leak into another, `scripts/architecture-revisions.mjs`. |
| `c88f05a` | 2 — Evolution tab redesign | Evolution map (vendor lanes, quarter-based time axis), seven-beat storyline, model dossier (lineage strip, axis diff, parameter facts, provenance), catalog list with compare tray and sheet, `Term` / `Concept` popovers and `CONCEPTS`. |
| `c5e25e3` | 3a — Guided lesson, chapter 1 | The Guide \| Lab switch and routing (`routeState.ts`), chapter 1 "How one head computes attention" (seven steps on the sentence 「小猫 追 老鼠 因为 它 饿」, `lesson.ts`), keyboard and focus handling. |
| `79bb2c8` | 3b part 1 — Readable Lab | Lab split into `attention/lab/*`, the 2D diagram as the default renderer (`layout2d.ts`), per-mechanism captions, step-paced playback with opt-in Auto, "This step" / "Go deeper", 3D as an opt-in (`view=3d`). |

**3b part 2 — lesson chapters 2 and 3** (implemented on the same branch as the change that follows `79bb2c8`; its acceptance record, dated 2026-12-08, is in `docs/architecture-lab.md`): chapter 2 "Why a KV cache" (five steps), chapter 3 "How attention evolved" (overview, six family steps, recap), the chapter switcher and cross-chapter navigation, the "Storage and reads at a glance" table read from the Lab engine, and the retarget of the evolution tab's mechanism chips, storyline beats and the reference table to the family steps ("Explain · 讲解 →", with "Lab ↗" kept as the secondary link).

**Decisions that differ from the plan text**

- Chapter 3 has **six** families, not the five listed in the plan: the compress-and-share-history line (CSA / HCA / CSA2) is its own family, matching the Lab's caption families and the storyline's separate "Read sparsely" and "Compress and share history" beats.
- Chapter 2 does not embed the Lab's `GrowthChart` (its styles ship only with the Lab chunk). It uses the same accounting as pure functions (`cacheCost.ts`), pinned to the Lab's `memoryLedger` by a test.
- The lesson's family step selects a mechanism with its own `m` param (plus `n` for a step's own number), not the Lab's `mechanism`, which stays a Lab marker.
- Links from the evolution tab into a family step carry `from` (the model) and `back` (the evolution tab's state at that moment), so "← Back to <model>" returns to the exact state the reader left, also after a reload.

**Browser regression scripts.** The plan refers to `scripts/architecture-repro.py` and `scripts/evolution-repro.py`. Neither exists any more: the Python script asserted the old "one canvas by default" behaviour and was deleted, and the evolution script was written in Node from the start. Three Node Playwright scripts (Chromium only) replace them, each run against the dev server and against a `vite preview` build:

- `scripts/evolution-repro.mjs` — the evolution tab (map, storyline, dossier, list, compare, links into the Attention tab).
- `scripts/attention-guide-repro.mjs` — the Guide (all three chapters, on-screen numbers against the app's own pure modules, links in and out) and the Guide | Lab routing.
- `scripts/attention-lab-repro.mjs` — the Lab (2D diagram, captions, playback, shortcuts, opt-in 3D).

**Intentionally out of scope**

- The pricing tab (`src/data/pricing.ts`) and the inference calculators' model list (`src/data/models.ts`).
- Re-verifying the 22 catalog entries dated 2026-09-12 (they keep their verification date and pinned revisions).
- Meta Muse Spark Open (gated repository; could not be verified, so it has no profile).
- New Lab mechanisms: the 13 `MechanismId`s, the engine and the audited theory records are unchanged by Phase 3.
- Recomputed numbers on the lesson sentence for the latent, summaries and state families — the lesson shows structure and storage accounting there, and the Lab has the full computation.
- WebKit coverage in the browser scripts (Chromium only since the Python script was retired).
