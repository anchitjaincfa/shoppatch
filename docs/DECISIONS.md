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
