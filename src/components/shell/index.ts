/**
 * Workspace chrome and shared layout helpers.
 *
 * Feature teams: import `NAV` from here (or from './nav') rather than typing
 * route strings, and label every number you render with a `ProvenanceBadge`.
 */

export { AppShell, type AppShellProps } from './AppShell';
export { KeyValueList, type KeyValueItem, type KeyValueListProps } from './KeyValueList';
export { PageHeader, type PageHeaderProps } from './PageHeader';
export {
  PROVENANCE,
  ProvenanceBadge,
  ProvenanceNote,
  type ProvenanceBadgeProps,
  type ProvenanceMeta,
  type ProvenanceTier,
} from './ProvenanceBadge';
export { SectionCard, type SectionCardProps } from './SectionCard';
export { ThemeToggle } from './ThemeToggle';
export { TopBar, DEFAULT_WORKSPACES, type TopBarProps, type WorkspaceOption } from './TopBar';
export { TraceRow, type TraceRowProps, type TraceStatus } from './TraceRow';
export { LogoMark, Wordmark, type LogoMarkProps, type WordmarkProps } from './Wordmark';
export {
  NAV,
  SECONDARY_NAV,
  activeNavItem,
  type NavHref,
  type NavItem,
  type SecondaryNavItem,
} from './nav';
export {
  NO_FLASH_THEME_SCRIPT,
  THEME_STORAGE_KEY,
  applyTheme,
  readStoredTheme,
  systemTheme,
  type ThemeChoice,
} from './theme';
