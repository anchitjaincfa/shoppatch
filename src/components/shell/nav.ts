import type { LucideIcon } from 'lucide-react';
import {
  FlaskConical,
  GitPullRequest,
  Grid3x3,
  Library,
  MessagesSquare,
  Radar,
  Rocket,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** One line, used for tooltips, the mobile menu and the sitemap. */
  description: string;
}

/**
 * The workspace destinations — the single source of truth for routing.
 *
 * Feature teams MUST import this rather than re-typing route strings; the order
 * here is the order of the loop itself (observe → cluster → author → ground →
 * verify → ship), and the sidebar renders it verbatim.
 */
export const NAV: readonly NavItem[] = [
  {
    href: '/overview',
    label: 'Overview',
    icon: Radar,
    description: 'What the bot is failing at right now, and what is queued to fix it.',
  },
  {
    href: '/conversations',
    label: 'Conversations',
    icon: MessagesSquare,
    description: 'Replayed scenario transcripts with the decision trace behind every reply.',
  },
  {
    href: '/patches',
    label: 'Patches',
    icon: GitPullRequest,
    description: 'Proposed knowledge changes awaiting facts, evaluation and approval.',
  },
  {
    href: '/knowledge',
    label: 'Knowledge',
    icon: Library,
    description: 'Attested policy facts, approved copy and the articles compiled from them.',
  },
  {
    href: '/tests',
    label: 'Tests',
    icon: FlaskConical,
    description: 'Regression suites and scenario runs that gate every promotion.',
  },
  {
    href: '/deployments',
    label: 'Deployments',
    icon: Rocket,
    description: 'Versions, canaries, promotions and one-click rollback.',
  },
] as const;

export interface SecondaryNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  description: string;
}

/** Deliberately separated from primary nav — reference material, not a destination. */
export const SECONDARY_NAV: readonly SecondaryNavItem[] = [
  {
    href: '/capabilities',
    label: 'Capability matrix',
    icon: Grid3x3,
    description: 'Exactly which write-back targets are executed today and which are planned.',
  },
] as const;

export type NavHref = (typeof NAV)[number]['href'];

/** Resolve the nav entry that owns a pathname (handles nested routes). */
export function activeNavItem(pathname: string): NavItem | undefined {
  return NAV.find((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));
}
