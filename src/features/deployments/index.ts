/**
 * The Deployments surface: a release console over the immutable version graph.
 *
 * Public entry point is `DeploymentsScreen`. Everything else is exported because the Overview
 * strip summarises the same deployment state and must draw it with the same vocabulary.
 */

export { DeploymentsScreen } from './DeploymentsScreen';
export {
  CommandBadge,
  DesignNote,
  HashChip,
  PostureBadge,
  SeedingNotice,
  WorkspaceErrorNotice,
  WrappingTitle,
  commandSentence,
  postureSentence,
} from './atoms';
export {
  actorName,
  buildLineage,
  candidateVersionId,
  versionById,
  versionLabel,
  type LineageNode,
} from './lib/model';
