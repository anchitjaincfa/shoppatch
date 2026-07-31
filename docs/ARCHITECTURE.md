# Architecture

## The shape

```
        ┌──────────────── pure, dependency-free TypeScript ────────────────┐
        │  core/types.ts   the frozen contract — the serial gate           │
        │  core/runtime    BM25 → DecisionFrame → trusted renderer         │
        │  core/gaps       runtime decisions → gap events → TF-IDF clusters│
        │  core/patches    cluster + authorized facts → immutable version  │
        │  core/evals      scenarios + deterministic assertions            │
        │  core/seed       Northwind Supply scenario corpus                │
        └──────────────────────────────────────────────────────────────────┘
                    ▲                                    ▲
      WorkspaceStore│port                                │same pure functions
                    │                                    │
        ┌───────────┴────────────┐           ┌───────────┴───────────┐
        │ IndexedDbWorkspaceStore│           │ MemoryWorkspaceStore  │
        │ public demo, in-browser│           │ reference impl        │
        └────────────────────────┘           └───────────────────────┘
                    ▲                                    ▲
                    └──────── one shared conformance suite ───────┘

A PostgresWorkspaceStore is designed but NOT built. The port and the conformance suite
exist so a third adapter could be held to identical semantics; today the suite runs against
the two above.
```

The chat surface, the eval runner and the browser demo all call **the same** `runTurn`.
That is what makes a before/after comparison a proof rather than an assertion — there is no
separate "demo path" that could flatter the product.

## The runtime is a pure function

```ts
runTurn({ manifest, overlay, stateBefore, shopperMessage, history }) => { stateAfter, frame }
```

It takes a fully-resolved `BrainManifest` — fact and product **snapshots**, not references
to mutable rows — so the same input always produces byte-identical output. Conversation
state is owned by the caller; the runtime returns the transition. Revocation is the one
deliberate exception to immutability (it must take effect without recompiling every
version), so it is passed as an explicit overlay and its generation is pinned on every run
and every eval. Reproducibility is never quietly lost.

## The decision frame

The bot does not emit prose that we grade afterwards. It emits a structured decision that
the renderer turns into prose:

- `outcome` (respond / clarify / escalate / abstain) and a specific `reasonCode`
- the full retrieval trace: candidates, scores, threshold, per-candidate **eligibility**,
  and why a high scorer was still unusable
- `factResolutions` — which required facts resolved, and how the others failed
- `slotsBefore` / `slotUpdates` / `slotsAfter`, each update naming the cue that produced it
- `actions: PerformedAction[]` — evidence-bearing, e.g. an `alternative` carries the
  product id, its revision, and `stockQtyAtDecision`
- `acts` — **derived** from `actions`, never independently assigned
- `segments` — provenance-bearing, where `renderedText === segments.map(s => s.text).join('')`

Assertions check the frame *and* the rendered text together, so a behaviour cannot pass on
a label alone.

## The trusted renderer

`RenderNode` is either `{kind:'copy', copyId}` — code-owned reviewed text — or
`{kind:'fact'|'product', slot}`, resolved from authorized snapshots. An article is a
*binding* (template + which fact fills which slot), not prose.

There is no code path that places arbitrary text into a segment. If a required fact is
missing, revoked, or its `valueHash` no longer matches, the article is **unanswerable** and
the runtime abstains with approved fallback copy. That is the whole safety model, and it is
enforced by shape rather than by inspection.

## Storage port

Concurrency-critical work is expressed as **commands**, not CRUD, so preflight and the
compare-and-swap live in one place per adapter:

- `recordChatTurn` — shopper message, bot message, `BotRun`, conditional `GapEvent`, audit
  and usage in one transaction. The store assigns `Message.sequence`, never the caller.
  Replay with the same idempotency key returns the original (`replayed: true`); the same
  key with a different payload returns `conflict`.
- `promoteCandidate` — runs the full preflight **inside** the transaction that performs the
  CAS, so a fact revocation cannot slip between the check and the swap.
- `rollbackTo` — a new forward transition. Versions and prior transitions are never mutated.
- `updatePatch` — optimistic concurrency on `expectedRevision`; bumping the revision is
  what invalidates prior approvals and eval runs.

Both adapters run the same conformance suite in `tests/store/`. That suite — not
discipline — is what stops them drifting.

## Preflight

Promotion is refused unless *all* of the following hold, checked transactionally:

1. `deployment.generation` equals the expected generation
2. current primary is still the patch's base version
3. the candidate exists, belongs to this workspace **and** bot, and its parent is that base
4. the candidate's `manifestHash` recomputes
5. the candidate was compiled from the patch's **current** revision
6. an approval signs that revision, the behaviour hash, the candidate hash **and** the named
   eval run's summary hash
7. that eval run's `regressedScenarioIds` is empty
8. every fact snapshot embedded in the candidate is still resolvable and unrevoked

Failure returns a `PreflightReport` naming which check failed. There is no override.

## Why no job queue

Analysis is deterministic and completes synchronously over this corpus. A queue would add
pending states, workers, retry semantics, duplicate delivery and more idempotency surface
in exchange for nothing. It becomes justified when work exceeds request limits or depends
on slow external APIs — neither is true here.

## Layout

```
src/core/types.ts          frozen contract (serial-owned)
src/core/ids.ts            branded id constructors, deterministic id factory
src/core/hash.ts           canonical JSON + content hashing
src/core/engine-version.ts algorithm versions recorded on every run
src/core/runtime/          retrieval, slots, intent, facts, render, guardrails, decide
src/core/gaps/             gap derivation, TF-IDF clustering
src/core/patches/          drafting, version compilation, preflight
src/core/evals/            assertion evaluator, scenario runner, text normalization
src/core/seed/             Northwind corpus: copy, templates, facts, products, playbooks,
                           articles, conversations, scenarios
src/store/                 semantics, memory reference adapter, IndexedDB adapter
src/features/              overview, conversations, patches, knowledge, tests, deployments
src/components/            ui primitives, app shell, ProvenanceBadge
tests/                     core property tests + shared store conformance suite
```

## Directory ownership during the parallel build

Each workstream owned disjoint directories; `types.ts`, `ids.ts`, `hash.ts`, the nav
registry, seed ids and root config stayed serial-owned throughout. Migrations, the
deployment state machine, the decision-frame shape and the assertion schema were never
parallelized — they are one concurrency model each, not three CRUD screens.
