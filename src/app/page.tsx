import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  CircleDashed,
  Cpu,
  Database,
  EyeOff,
  FlaskConical,
  GitPullRequest,
  Layers,
  Library,
  Lock,
  Radar,
  Rocket,
  ShieldCheck,
  Undo2,
  UserCheck,
} from 'lucide-react';
import { ProvenanceBadge } from '@/components/shell/ProvenanceBadge';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { Wordmark } from '@/components/shell/Wordmark';
import { buttonStyles } from '@/components/ui/button-styles';

const TAGLINE = 'Anyone can ship a chatbot. ShopPatch teaches it to sell.';
const POSITIONING =
  'ShopPatch turns repeated customer-chat failures into approved, tested, reversible knowledge updates.';

export const metadata: Metadata = {
  title: { absolute: 'ShopPatch — anyone can ship a chatbot. ShopPatch teaches it to sell.' },
  description: POSITIONING,
  alternates: { canonical: '/' },
};

/* ────────────────────────────── content ────────────────────────────── */

const LOOP = [
  {
    icon: Radar,
    name: 'Detect',
    short: 'Catch the miss',
    body: 'Every turn the bot abstains, hedges or answers without a citation is recorded with a reason code — not a thumbs-down, a reason.',
  },
  {
    icon: Layers,
    name: 'Cluster',
    short: 'Group the pattern',
    body: 'Identical misses across different shoppers collapse into one cluster, so you fix a pattern instead of a ticket.',
  },
  {
    icon: UserCheck,
    name: 'Authorize',
    short: 'Merchant attests',
    body: 'A human answers the underlying policy question once. That answer becomes an attested fact with a source and a timestamp.',
  },
  {
    icon: Library,
    name: 'Compile',
    short: 'Build the answer',
    body: 'The article is compiled from approved copy plus pinned facts. Nothing is written freehand, so nothing can drift.',
  },
  {
    icon: FlaskConical,
    name: 'Test',
    short: 'Prove no regression',
    body: 'The candidate is replayed against the whole scenario suite. If an old answer breaks, the patch stops here.',
  },
  {
    icon: Rocket,
    name: 'Promote',
    short: 'Ship behind a check',
    body: 'Promotion runs preflight and a compare-and-swap in one transaction, so a fact cannot be revoked mid-flight.',
  },
  {
    icon: Undo2,
    name: 'Roll back',
    short: 'Undo in one action',
    body: 'Versions are immutable, so reverting is a pointer move to a version that already passed its tests.',
  },
] as const;

const PROBLEM = [
  {
    icon: EyeOff,
    title: 'Bots fail quietly',
    body: 'A shopper asks whether you ship to Canada. The bot says something vague and polite, the shopper leaves, and the transcript looks fine. Nothing errored. Nothing alerted. There is no red line on any dashboard for "answered plausibly and lost the sale".',
  },
  {
    icon: Radar,
    title: 'Nobody notices',
    body: 'The same gap fires forty times a week across forty different phrasings, so it never looks like a pattern. CSAT does not move enough to argue with. The people who could answer the question are never asked it.',
  },
  {
    icon: CircleDashed,
    title: 'Nothing changes',
    body: 'When someone does act, the fix is a paragraph pasted into a prompt or a macro. Untested, unversioned, unattributed — and impossible to reverse safely once three more edits have landed on top of it.',
  },
] as const;

const TRUST = [
  {
    icon: Cpu,
    kicker: 'Deterministic',
    title: 'No LLM in the decision path',
    body: 'Retrieval, slot extraction, rendering, guardrails and assertions are ordinary code with pinned engine versions. Run the same input twice and you get the same output twice — which is what makes a regression test mean anything.',
    proof: 'Every number in the demo is computed in your browser, from the local store, at the moment you look at it.',
  },
  {
    icon: Lock,
    kicker: 'Separation of powers',
    title: 'Shoppers ask; merchants authorize',
    body: 'Customer chat is a read-only surface. A shopper can surface a gap, but only an attested merchant fact — with a source and an actor on it — can become policy the bot is allowed to state.',
    proof: 'Customer chat can never write policy. There is no code path from a shopper message to an approved fact.',
  },
  {
    icon: ShieldCheck,
    kicker: 'Reversibility',
    title: 'Nothing ships without passing tests',
    body: 'A patch cannot reach promotion until it has an evaluation run against the current suite. A failed assertion blocks the promotion outright, with the failing scenario named.',
    proof: 'Anything that shipped can be rolled back to the previous immutable version in a single action.',
  },
] as const;

const IS = [
  'A working execution engine. The retrieval, compilation, evaluation and deployment logic in the demo is the real implementation, not a mock-up.',
  'Running entirely in your browser. The workspace lives in local storage on this device; there is no account and no server round-trip for your data.',
  'Operating over a labelled scenario dataset — a synthetic storefront, catalogue and set of shopper transcripts, marked Scenario everywhere it appears.',
  'Honest about its own tiers. Every figure carries Executed, Scenario or Planned, and those words mean exactly what the badge says they mean.',
] as const;

const ISNT = [
  'Not connected to a real store. No Shopify, no helpdesk, no live chat widget. The write-back adapters for those are Planned, and the capability matrix says so plainly.',
  'Not making revenue claims. You will not find a lift percentage, a recovered-cart figure or an ROI calculator here, because nothing in this build has been measured against real traffic.',
  'Not an AI writing assistant. It does not generate answers. It compiles them from copy a human approved and facts a merchant attested.',
  'Not multi-tenant yet. One workspace, one bot, one fixed configuration — client isolation and role separation are designed, not built.',
] as const;

/* ────────────────────────────── page ────────────────────────────── */

export default function LandingPage() {
  return (
    <div className="flex min-h-dvh w-full flex-col overflow-x-hidden bg-canvas">
      <SiteHeader />
      <main id="main" className="flex-1">
        <Hero />
        <Problem />
        <TheLoop />
        <Trust />
        <DemoHonesty />
        <Agency />
      </main>
      <SiteFooter />
    </div>
  );
}

/* ────────────────────────────── header ────────────────────────────── */

function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link
          href="/"
          aria-label="ShopPatch home"
          className="rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
        >
          <Wordmark />
        </Link>

        <nav aria-label="Primary" className="ml-auto flex items-center gap-1 sm:gap-2">
          <Link
            href="/capabilities"
            className="hidden rounded-md px-2.5 py-1.5 text-[0.8125rem] font-medium text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:inline-flex"
          >
            Capability matrix
          </Link>
          <ThemeToggle />
          <Link href="/overview" className={buttonStyles('primary', 'sm')}>
            Open the live demo
          </Link>
        </nav>
      </div>
    </header>
  );
}

/* ────────────────────────────── hero ────────────────────────────── */

function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-line">
      {/* Decorative: a faint measured grid. Precision, not decoration for its own sake. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.55]"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--line) 1px, transparent 1px), linear-gradient(to bottom, var(--line) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
          maskImage: 'radial-gradient(ellipse 80% 60% at 50% 0%, black 30%, transparent 78%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 80% 60% at 50% 0%, black 30%, transparent 78%)',
        }}
      />

      <div className="relative mx-auto w-full max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pb-20 sm:pt-20 lg:pb-24 lg:pt-24">
        <div className="flex max-w-3xl flex-col items-start gap-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-surface px-3 py-1 text-xs font-medium text-ink-muted shadow-xs">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-ok" />
            Deterministic engine · no LLM in the decision path
          </span>

          <h1 className="text-[clamp(2rem,5.2vw,3.4rem)] font-semibold leading-[1.06] tracking-[-0.03em] text-ink">
            Anyone can ship a chatbot.
            <br className="hidden sm:block" />{' '}
            <span className="text-accent">ShopPatch teaches it to sell.</span>
          </h1>

          <p className="max-w-2xl text-[1.0625rem] leading-relaxed text-ink-muted sm:text-lg">
            {POSITIONING}
          </p>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/overview"
              className={buttonStyles('primary', 'lg', 'w-full sm:w-auto')}
            >
              Open the live demo
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <Link
              href="/capabilities"
              className={buttonStyles('secondary', 'lg', 'w-full sm:w-auto')}
            >
              See the capability matrix
            </Link>
          </div>

          <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-[0.8125rem] text-ink-subtle">
            <li className="inline-flex items-center gap-1.5">
              <Cpu aria-hidden="true" className="size-3.5 text-ok" />
              Computed in your browser
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Database aria-hidden="true" className="size-3.5 text-warn" />
              Labelled scenario data
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Lock aria-hidden="true" className="size-3.5 text-ink-subtle" />
              No account, no store connection
            </li>
          </ul>
        </div>

        <FailureVignette />
      </div>
    </section>
  );
}

/**
 * A concrete example of the thing the product exists to fix. Static markup —
 * it is an illustration of a transcript, and it says so.
 */
function FailureVignette() {
  return (
    <figure className="mt-12 w-full max-w-3xl rounded-2xl border border-line bg-surface shadow-md sm:mt-14">
      <figcaption className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5 text-xs text-ink-subtle sm:px-5">
        <span className="font-medium text-ink-muted">The failure ShopPatch is built to catch</span>
        <span aria-hidden="true" className="opacity-40">
          ·
        </span>
        <span>Illustration</span>
        <ProvenanceBadge tier="scenario" className="ml-auto" tooltipSide="left" />
      </figcaption>

      <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
        <p className="max-w-[85%] self-start rounded-2xl rounded-bl-sm border border-line bg-surface-2 px-3.5 py-2.5 text-sm leading-relaxed text-ink">
          Do you ship to Canada, and how long does it take?
        </p>
        <div className="max-w-[85%] self-end">
          <p className="rounded-2xl rounded-br-sm border border-danger-line bg-danger-soft px-3.5 py-2.5 text-sm leading-relaxed text-ink">
            Great question! Shipping times can vary depending on your location. Let me know if
            there&rsquo;s anything else I can help with.
          </p>
          <p className="mt-1.5 flex items-center justify-end gap-1.5 text-[0.6875rem] text-danger-ink">
            <CircleDashed aria-hidden="true" className="size-3" />
            Abstained · no attested fact for <code className="font-mono">shipping.countries</code>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/60 px-4 py-3 text-xs text-ink-muted sm:px-5">
        <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 text-ink-subtle" />
        <span>
          That turn is a recorded gap with a reason code — the raw material for a patch, not a lost
          conversation.
        </span>
      </div>
    </figure>
  );
}

/* ────────────────────────────── problem ────────────────────────────── */

function Problem() {
  return (
    <Section
      id="problem"
      eyebrow="The problem"
      title="Chatbots do not fail loudly. They fail politely."
      lede="Outages get fixed because they are visible. A bot that answers plausibly and unhelpfully is invisible by construction — and that is where the money goes."
    >
      <div className="grid gap-4 md:grid-cols-3">
        {PROBLEM.map((p) => (
          <article
            key={p.title}
            className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 shadow-xs"
          >
            <span
              aria-hidden="true"
              className="flex size-9 items-center justify-center rounded-lg border border-line bg-surface-2 text-ink-muted"
            >
              <p.icon className="size-[1.05rem]" />
            </span>
            <h3 className="text-base font-semibold tracking-tight text-ink">{p.title}</h3>
            <p className="text-sm leading-relaxed text-ink-muted">{p.body}</p>
          </article>
        ))}
      </div>

      <p className="mt-6 max-w-3xl border-l-2 border-accent pl-4 text-[0.9375rem] leading-relaxed text-ink">
        Three failures compound into one: the miss is never seen, so it is never counted, so it is
        never fixed. ShopPatch closes that gap by making each step a record instead of an opinion.
      </p>
    </Section>
  );
}

/* ────────────────────────────── the loop ────────────────────────────── */

function TheLoop() {
  return (
    <Section
      id="loop"
      tone="raised"
      eyebrow="The loop"
      title="Detect · Cluster · Authorize · Compile · Test · Promote · Roll back"
      lede="Seven steps, each one a durable record. The loop is the product: a gap that gets fixed leaves an audit trail from the shopper's sentence all the way to the version pointer."
    >
      <ol className="relative flex flex-col gap-5 lg:grid lg:grid-cols-7 lg:gap-x-3 lg:gap-y-0">
        {/* Vertical rail (small screens) */}
        <span
          aria-hidden="true"
          className="absolute bottom-6 left-[1.1875rem] top-6 w-px bg-line lg:hidden"
        />
        {/* Horizontal rail (large screens) */}
        <span
          aria-hidden="true"
          className="absolute left-[7.14%] right-[7.14%] top-[1.1875rem] hidden h-px bg-line lg:block"
        />

        {LOOP.map((step, i) => (
          <li
            key={step.name}
            className="relative flex min-w-0 items-start gap-4 lg:flex-col lg:items-start lg:gap-3"
          >
            <span
              aria-hidden="true"
              className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-accent shadow-xs"
            >
              <step.icon className="size-[1.05rem]" />
            </span>
            <div className="flex min-w-0 flex-col gap-1 pb-1">
              <p className="flex items-baseline gap-2">
                <span className="tabular text-[0.6875rem] font-semibold text-ink-subtle">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="text-sm font-semibold tracking-tight text-ink">{step.name}</span>
              </p>
              <p className="text-[0.8125rem] font-medium text-ink-muted lg:text-xs">
                {step.short}
              </p>
              <p className="max-w-md text-[0.8125rem] leading-relaxed text-ink-subtle lg:hidden">
                {step.body}
              </p>
            </div>
          </li>
        ))}
      </ol>

      {/* Reversibility: the loop closes. Pure CSS, no distortion at any width. */}
      <div className="relative mt-6 hidden lg:block">
        <div className="h-10 rounded-b-2xl border-x border-b border-dashed border-line-strong" />
        <span
          aria-hidden="true"
          className="absolute -top-1 left-0 flex size-5 -translate-x-1/2 items-center justify-center rounded-full border border-line-strong bg-surface-2 text-ink-subtle"
        >
          <ArrowLeft className="size-3" />
        </span>
        <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 bg-surface-2 px-3 text-xs text-ink-muted">
          Every promotion is reversible — rollback restores a version that already passed its tests.
        </span>
      </div>

      {/* Full step descriptions, for the wide layout where the visual keeps them short. */}
      <dl className="mt-14 hidden gap-x-8 gap-y-5 lg:grid lg:grid-cols-2 xl:gap-x-12">
        {LOOP.map((step, i) => (
          <div key={step.name} className="flex gap-3">
            <span className="tabular pt-0.5 text-[0.6875rem] font-semibold text-ink-subtle">
              {String(i + 1).padStart(2, '0')}
            </span>
            <div className="min-w-0">
              <dt className="text-sm font-semibold text-ink">{step.name}</dt>
              <dd className="mt-0.5 text-[0.8125rem] leading-relaxed text-ink-muted">
                {step.body}
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </Section>
  );
}

/* ────────────────────────────── trust ────────────────────────────── */

function Trust() {
  return (
    <Section
      id="trust"
      eyebrow="Why you can trust it"
      title="Three properties, each one checkable rather than asserted."
      lede="This is an operations tool for something customer-facing. It earns its place by being boring in exactly the right ways."
    >
      <div className="grid gap-4 md:grid-cols-3">
        {TRUST.map((t) => (
          <article
            key={t.title}
            className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 shadow-xs"
          >
            <span
              aria-hidden="true"
              className="flex size-9 items-center justify-center rounded-lg border border-accent-line bg-accent-soft text-accent"
            >
              <t.icon className="size-[1.05rem]" />
            </span>
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-ink-subtle">
              {t.kicker}
            </p>
            <h3 className="text-base font-semibold leading-snug tracking-tight text-ink">
              {t.title}
            </h3>
            <p className="text-sm leading-relaxed text-ink-muted">{t.body}</p>
            <p className="mt-auto flex items-start gap-2 border-t border-line pt-3 text-[0.8125rem] leading-relaxed text-ink">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-ok" />
              <span>{t.proof}</span>
            </p>
          </article>
        ))}
      </div>
    </Section>
  );
}

/* ────────────────────────────── honesty ────────────────────────────── */

function DemoHonesty() {
  return (
    <Section
      id="demo"
      tone="raised"
      eyebrow="What this demo is and isn't"
      title="Read this before you click through. It is shorter than a disclaimer and more useful."
      lede="Most product demos blur the line between what runs and what is drawn. We would rather draw the line ourselves, in writing, and then hold to it on every screen."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4 rounded-xl border border-ok-line bg-ok-soft/40 p-5">
          <div className="flex items-center gap-2">
            <Cpu aria-hidden="true" className="size-4 text-ok" />
            <h3 className="text-sm font-semibold uppercase tracking-[0.06em] text-ink">
              What it is
            </h3>
          </div>
          <ul className="flex flex-col gap-3">
            {IS.map((line) => (
              <li key={line} className="flex gap-2.5 text-sm leading-relaxed text-ink-muted">
                <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ok" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5">
          <div className="flex items-center gap-2">
            <CircleDashed aria-hidden="true" className="size-4 text-ink-subtle" />
            <h3 className="text-sm font-semibold uppercase tracking-[0.06em] text-ink">
              What it is not
            </h3>
          </div>
          <ul className="flex flex-col gap-3">
            {ISNT.map((line) => (
              <li key={line} className="flex gap-2.5 text-sm leading-relaxed text-ink-muted">
                <CircleDashed aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-subtle" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <ProvenanceBadge tier="executed" size="md" />
          <ProvenanceBadge tier="scenario" size="md" />
          <ProvenanceBadge tier="planned" size="md" />
        </div>
        <p className="min-w-0 flex-1 text-sm leading-relaxed text-ink-muted">
          These three labels appear on every figure in the product. Hover any of them to read the
          exact definition — the same definition, everywhere, with no softer version for the
          marketing pages.
        </p>
        <Link href="/capabilities" className={buttonStyles('secondary', 'md', 'shrink-0')}>
          Capability matrix
        </Link>
      </div>
    </Section>
  );
}

/* ────────────────────────────── agency ────────────────────────────── */

function Agency() {
  return (
    <Section
      id="agency"
      eyebrow="For agencies and operators"
      title="One engine, a portfolio of storefronts."
      lede="ShopPatch is built the way an agency actually works: the same deterministic loop applied across many merchants, with the economics tied to work performed rather than seats occupied."
    >
      <div className="grid gap-4 md:grid-cols-3">
        <article className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 shadow-xs">
          <Boxes aria-hidden="true" className="size-5 text-accent" />
          <h3 className="text-base font-semibold tracking-tight text-ink">Portfolio, not projects</h3>
          <p className="text-sm leading-relaxed text-ink-muted">
            Each merchant is an isolated workspace with its own facts, versions and audit trail. The
            engine, the assertion library and the suite conventions are shared — so the tenth
            storefront costs a fraction of the first.
          </p>
        </article>

        <article className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 shadow-xs">
          <GitPullRequest aria-hidden="true" className="size-5 text-accent" />
          <h3 className="text-base font-semibold tracking-tight text-ink">Usage-based economics</h3>
          <p className="text-sm leading-relaxed text-ink-muted">
            Billing follows the four events that represent real work: conversations analysed, gaps
            clustered, evaluation runs executed and patches promoted. No per-seat tax on inviting
            the person who actually knows the return policy.
          </p>
        </article>

        <article className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 shadow-xs">
          <ShieldCheck aria-hidden="true" className="size-5 text-accent" />
          <h3 className="text-base font-semibold tracking-tight text-ink">Defensible by record</h3>
          <p className="text-sm leading-relaxed text-ink-muted">
            When a client asks what changed and why, the answer is a record: the cluster that
            triggered it, the fact that authorized it, the run that cleared it and the actor who
            approved it. That is the deliverable.
          </p>
        </article>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-2 px-5 py-4">
        <ProvenanceBadge tier="planned" size="md" />
        <p className="min-w-0 flex-1 text-sm leading-relaxed text-ink-muted">
          Multi-workspace management, per-client roles and metered billing are designed and modelled
          in the type system, but they are not built in this demo. The capability matrix lists every
          one of them.
        </p>
      </div>
    </Section>
  );
}

/* ────────────────────────────── shared bits ────────────────────────────── */

function Section({
  id,
  eyebrow,
  title,
  lede,
  tone = 'plain',
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  lede?: string;
  tone?: 'plain' | 'raised';
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={
        tone === 'raised'
          ? 'border-b border-line bg-surface-2'
          : 'border-b border-line bg-canvas'
      }
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 sm:py-16 lg:py-20">
        <div className="mb-8 flex max-w-3xl flex-col gap-3 sm:mb-10">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-accent">
            {eyebrow}
          </p>
          <h2
            id={`${id}-title`}
            className="text-[clamp(1.5rem,3vw,2.1rem)] font-semibold leading-[1.15] tracking-[-0.025em] text-ink"
          >
            {title}
          </h2>
          {lede ? <p className="text-[0.9375rem] leading-relaxed text-ink-muted">{lede}</p> : null}
        </div>
        {children}
      </div>
    </section>
  );
}

function SiteFooter() {
  return (
    <footer className="bg-canvas">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex flex-col gap-10 md:flex-row md:items-start md:justify-between">
          <div className="flex max-w-sm flex-col gap-3">
            <Wordmark size="lg" />
            <p className="text-sm leading-relaxed text-ink-muted">{TAGLINE}</p>
            <p className="text-[0.8125rem] leading-relaxed text-ink-subtle">{POSITIONING}</p>
          </div>

          <nav aria-label="Footer" className="grid gap-8 sm:grid-cols-2">
            <div className="flex flex-col gap-2.5">
              <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-ink-subtle">
                Product
              </p>
              <FooterLink href="/overview">Open the live demo</FooterLink>
              <FooterLink href="/conversations">Conversations</FooterLink>
              <FooterLink href="/patches">Patches</FooterLink>
              <FooterLink href="/deployments">Deployments</FooterLink>
            </div>
            <div className="flex flex-col gap-2.5">
              <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-ink-subtle">
                Honesty
              </p>
              <FooterLink href="/capabilities">Capability matrix</FooterLink>
              <FooterLink href="#demo">What this demo is and isn&rsquo;t</FooterLink>
              <FooterLink href="#loop">How the loop works</FooterLink>
              <FooterLink href="#trust">Why you can trust it</FooterLink>
            </div>
          </nav>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-line pt-6 text-xs text-ink-subtle sm:flex-row sm:items-center sm:justify-between">
          <p>
            Demo data is synthetic and labelled. No store is connected, and no revenue claims are
            made anywhere in this build.
          </p>
          <p className="shrink-0">ShopPatch · deterministic knowledge operations</p>
        </div>
      </div>
    </footer>
  );
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="w-fit rounded text-sm text-ink-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {children}
    </Link>
  );
}
