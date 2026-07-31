/**
 * The Overview surface: what is deployed, what is broken, what to do next.
 *
 * Public entry point is `OverviewScreen`. The view model is exported because it is the single
 * place any Overview figure is derived, and a future surface that needs the same numbers must
 * reuse it rather than recount them.
 */

export { OverviewScreen } from './OverviewScreen';
export {
  buildOverview,
  summariseTrend,
  type AttentionItem,
  type ConversationCounts,
  type OverviewModel,
  type SuiteStanding,
  type TrendSummary,
} from './lib/view-model';
