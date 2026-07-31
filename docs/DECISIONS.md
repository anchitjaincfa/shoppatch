# Decision log

Every entry below is a position we *changed* under adversarial review, not a decision we
arrived at comfortably. Four rounds of Codex debate preceded any code; the reviews were
prompted to attack, not to agree.

---

## D1 — The name

**Was:** "Retune". **Now:** ShopPatch.

`retune.so` is an existing company selling custom chatbot creation and training — the same
category. A needless collision. "ShopPatch" is descriptive (and therefore harder to own),
and deliberately narrows to ecommerce for v1; broadening the name is a problem to have
after the wedge works.

## D2 — No LLM, and no fixtures pretending to be one

**Was:** LLM does the analysis; when no API key is present, fall back to deterministic
fixtures keyed by input hash.

**Now:** the entire pipeline is classical and really executed. No LLM at any point.

The fixture plan died on contact: an arbitrary visitor phrasing would miss the fixture
hash and produce implausible canned output; the most curious viewer would get the worst
experience; and a generated patch, a generated eval win and a generated ROI number can all
be mutually fabricated. The review's phrase was *"theater squared."*

The reviewer's own preferred fix — host a cheap model behind a server-side key with quotas
— was unavailable: there is no API key in this environment. That constraint turned out to
be a gift. BM25 retrieval, TF-IDF clustering and deterministic assertions are *real
algorithms producing real results*, so nothing anywhere is fabricated. A knowledge gap is
observed from our own runtime's decision, which is stronger evidence than an LLM's opinion
about a transcript would have been.

## D3 — Gaps come from runtime decisions, not from reading transcripts

Inferring `retrieval_failure` vs `wrong_policy` from conversation text alone was called
*"taxonomy theater"* — you need traces, retrieved documents and authoritative policy to
tell those apart. So the runtime emits the failure itself: retrieval below threshold, a
required fact missing or revoked, an ambiguous tie, no in-stock alternative. Ground truth,
by construction.

## D4 — Immutable versions and a generation CAS, not "Apply"

**Was:** one-click Apply writes the patch to the bot.

**Now:** draft → resolve facts → compile immutable candidate → evaluate → approve (signing
the exact content, revision and eval run) → preflight → preview → stage → promote under a
compare-and-swap on the deployment generation → rollback as a *new forward transition*.

One-click global apply is the wrong primitive for a revenue-facing bot. A conflict returns
a **conflict**, never a "continue anyway". Conversations pin their brain version at start,
so promotion affects new conversations only — the demo's "ask it again" opens a new chat
rather than silently swapping brains mid-conversation.

## D5 — Policy provenance: the corpus may never author policy

The sharpest finding of the review. Customer conversations are *hostile input*: an
attacker can repeatedly ask for a fake policy and, in a naive design, manipulate clustering
and patch generation until the KB asserts it. And even benignly — "you shipped to Canada
last year" is a shopper's claim, not a fact.

So the evidence direction is fixed and one-way:

- **Shoppers establish demand.** Left pane: quoted evidence, counts, read-only.
- **Merchants establish the answer.** Right pane: starts empty, structured inputs only,
  each requiring a provenance source.

`unknown` is a first-class, shippable outcome: it opens a policy task and the bot keeps
abstaining. The product must never pressure someone into inventing an answer to finish a
flow — including to finish a demo.

## D6 — The trusted renderer (the fix that made the safety claim true)

Round 4 found that the safety claim was, as specified, **false**. The article body was a
`template: string`, so a merchant could simply type `"Returns are always accepted within 90
days."` with `requiredFactKeys: []` and bypass the entire provenance system. Subtler
bypasses too: a placeholder omitted from the required list, a literal price, a geography
claim.

The fix removes merchant-controlled renderable strings from the system entirely. An article
is a **binding**: a code-owned reviewed template plus which authorized fact fills which
slot. Shopper-visible text is assembled only from approved copy blocks and resolved fact
values, and `renderedText` is exactly the concatenation of provenance-bearing segments.

This converts the promise from *"our evaluator tries to notice bad prose"* into *"the
execution model has no operation that can produce it."*

The cost is real and worth stating: a merchant cannot free-write a new article. They choose
a reviewed template and authorize facts. That limitation is disclosed in the capability
matrix rather than hidden.

## D7 — The eval gate is essential; the eval platform is scope creep

Argued both ways. Kept: a small gate of fixed scenarios executed against the *actual*
runtime, base vs candidate, with deterministic assertions, where any regression blocks
promotion and raw outputs are inspectable.

Cut: LLM judges, simulated-shopper generation, confidence scores, N-sampling, suite-builder
UI, badges. An LLM judging output from its own model family is circular, and
`"93% confidence"` on a ten-case suite is decoration.

`no_uncited_claim` was cut as originally written — identifying every "policy-shaped
sentence" in arbitrary prose is undecidable without a model. It was **redefined
structurally** as `all_policy_segments_grounded`: every fact-sourced segment carries a
valid citation resolving in the pinned snapshot, and the rendered text equals the
concatenation of segments. Deterministic, and stronger.

## D8 — The public demo runs in your browser

Four options were considered: per-visitor database clones, copy-on-write overlays, a
read-only demo plus sandbox, and client-side storage.

Client-side won. Clones turn public traffic into uncontrolled tenant provisioning — a
crawler becomes a workspace-creation attack, and you end up building fake-tenant lifecycle
infrastructure before proving the product. Overlays trade rows for a much harder
correctness problem: tombstones, cross-layer keys, and one forgotten merge path leaking
another visitor's state. The read-only split is a UX choice, not an isolation mechanism.

So: a versioned seed ships as static data, the whole loop executes locally, and IndexedDB
holds your mutations. A crawler hitting the demo 10,000 times creates zero tenants, zero
rows and zero sessions. The local audit log is honest as a workflow demonstration and is
never described as tamper-proof.

## D9 — Sales-readiness behaviour, never revenue

The brief's hook is *"who is going to teach it to sell?"* We can verify **behaviour**; we
cannot verify **revenue** without order data, identity resolution and a holdout.

The weak version of a "selling rubric" is a vanity metric — any question counts as
qualifying, any product mention counts as an alternative, keyword matching declares an
objection handled. So behaviour is asserted against the **structured decision the runtime
produced**: an alternative must reference a real in-stock product satisfying the declared
constraints; a qualifying question must correspond to a genuinely missing required slot; a
policy answer must carry citations. A self-reported label alone can never pass.

The wording is held to: *improves pass rates on merchant-defined sales-readiness
scenarios.* Not "increases conversion", and not "proven leading indicator" — that phrase
implies an established statistical relationship we have not demonstrated.

## D10 — Six destinations, no queue, no fake charts

Nav is capped at six. Analytics, playground, gaps, approvals, sources, eval runs, versions,
rollback, audit, escalations, catalog, team, billing and settings are all *inside* those
six as tabs, filters and drawers. If more than a third of primary navigation is synthetic,
the product reads as a mockup.

The job queue was removed: deterministic analysis over this corpus completes synchronously,
and a queue would have added pending states, workers, retries, duplicate delivery and more
idempotency surface for no benefit.

No fabricated revenue chart, no synthetic canary lift graph, no confidence percentages.

---

## Known limitations, stated plainly

- No commerce integration: no orders, catalog sync, margin, returns risk or attribution.
  "Outcome-native" would be an overclaim, so it is not claimed.
- External write-back (Gorgias, Intercom, Zendesk, Shopify, Tidio) is designed, not built.
  Real adapters need per-platform revision/ETag checks, staged remote objects,
  read-after-write verification and compensating rollback — the transactional guarantees
  here hold for the built-in bot only.
- Merchants cannot author free-form articles (see D6).
- Clustering is lexical. Two phrasings with no shared vocabulary will not group.
- The browser demo's audit log is a workflow demonstration, not compliance-grade evidence.

---

## D11 — Authorizing an answer must retire the scenarios that said we had none

Found by the end-to-end test in `tests/story.test.ts`, which executes the whole product
against the real runtime, store and seed with nothing mocked.

Two scenarios in the seed suite assert that the bot **abstains** on international shipping.
They were correct: in v1 no merchant fact authorized an answer. But once the merchant
attests one and the patch compiles, the bot answers — so those two scenarios flip from pass
to fail, the eval gate records a regression, and promotion is refused.

**The gate blocked the very fix it existed to validate.**

The tempting resolutions are both wrong. Weakening the gate ("allow regressions when they
look intentional") destroys the only hard guarantee the product offers. Special-casing the
patch that caused them is the same thing with extra steps.

The correct resolution is that this is *information*, not an obstacle: a scenario asserting
"we cannot answer this" is a statement about the business, and authorizing an answer makes
that statement false. So the patch must publish a **new immutable suite version** in which
those scenarios assert the grounded answer instead — a visible, reviewable part of the same
change. The prior suite version is never edited, which is what keeps "the suite was frozen
when we ran it" checkable rather than merely promised.

A merchant should have to look at "these two expectations are being retired, here is what
replaces them" and agree. That is a better product than one where the tests quietly
rewrite themselves.

## D12 — The safety mechanism caught our own content

The same end-to-end run failed with `guardrail_block` on the flagship flow. The blocked
segment was a piece of *approved copy*:

> ". Duties and import taxes are collected by your local carrier on delivery, so they
> aren't part of the total you see at checkout."

Nobody authorized that. It is a policy commitment about tax handling that arrived because a
sentence about international shipping felt incomplete without one — which is precisely how
this class of error happens in real support content. Per-segment grounding refused to ship
the whole answer rather than let an uncited commitment ride along with cited ones.

Four more were found by the same audit and removed: a same-afternoon dispatch cutoff,
prepaid return labels, held replacement inventory, and warranty remedies. Each is now
either absent or reduced to connective tissue. If Northwind wants to say any of them, they
authorize a fact, and it renders from a fact node where it can be revised, revoked and
audited.

Worth stating plainly: the mechanism caught its authors. That is the strongest evidence
available that it is load-bearing rather than decorative.

---

## Known defects, from the final review

A final adversarial pass verified 6 of 8 earlier fixes as holding and found 13 new defects.
The ones fixed are described above. These are the ones **still open**, recorded here rather
than quietly left for someone to discover:

**Fixed in this pass**

- *The browser evaluated the candidate using the base version's search index.* `runEval`
  applies one `options` object to both variants, and the provider filled it with
  `indexFor(baseVersion)` — so an article the patch ADDS was unreachable while evaluating
  that patch. Every scenario read "unchanged", the summary reported no regressions, and
  that clean result is exactly what unlocks approval and promotion. **The gate was passing
  work it had not tested — the worst failure this system can have.** `runEval` now discards
  a shared index outright, so the mistake is not expressible, and a regression test pins it.
- *Product hash verification was tolerant.* The runtime accepted three "plausible" hash
  scopes, two of which omitted `keywords` and `attributes` — the fields retrieval and
  substitution match on. Promotion meanwhile used the strict scope, so the runtime accepted
  snapshots the gate would refuse. One scope now, named normatively in `types.ts`.
- *Several documentation claims were false.* The README claimed shopper messages are
  redacted (they are not — the corpus is synthetic and local), and that a Postgres adapter
  activates via `DATABASE_URL` (it does not exist). Seeded synthetic utterances were called
  "real shopper transcripts" in four places. All corrected.

**Still open — do not rely on these**

1. **Eval evidence is caller-authored.** `insertEvalRun` recomputes the summary from
   supplied `passed` flags but never proves the scenarios were executed, and suite
   publication does not validate structure or `contentHash`. A caller reaching the store
   directly could publish an empty suite, invent consistent results, obtain a matching
   approval and promote. The UI never does this, but "the store is authoritative" is
   therefore not yet fully true for eval evidence. The fix is to execute base and candidate
   inside the store command rather than accept a run.
2. **Role enforcement is only in React.** `can()` gates the UI; store semantics never
   consult `actor.role`. Anything calling the store directly bypasses every capability.
3. **Promotion's post-swap bookkeeping swallows failures.** After the deployment ships,
   `updatePatch` and `setClusterStatus` are awaited but their results ignored, so a
   conflict there leaves version, patch and cluster disagreeing while the action reports
   success.
4. **"Withdraw — I don't know yet" cannot work for an already-provided fact.**
   `openPolicyTask` rejects provided inputs until retracted, and no retract action is
   exposed. UNKNOWN is also still styled as a warning rather than the neutral, complete
   decision the product says it is.
5. **Bootstrap can report ready after a partial failure** — per-item failures are not
   collected into the status.
6. **The end-to-end test proves the domain, not the wiring.** It drives the core and the
   reference store directly, bypassing `WorkspaceActions` and every surface — which is
   precisely where the eval-index bug lived. Its header now says so.

The honest summary: the domain model and its safety properties are solid and executed. The
seam between that model and the React application has had one serious bug found in it and
is the least-verified part of the system.
