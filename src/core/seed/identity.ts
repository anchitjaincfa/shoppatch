/**
 * Tenancy and people for the seed workspace.
 *
 * Northwind Supply is a fictional independent running/outdoor retailer in Bend, Oregon.
 * The agency operating the workspace is "Foothill Digital", which is also the owner of the
 * portfolio view in portfolio.ts.
 *
 * `dataOrigin: 'scenario_seed'` is not decoration — the UI surfaces it so nobody ever
 * mistakes this corpus for observed production traffic.
 */

import { actorId, botId, workspaceId } from '@/core/ids';
import type { Actor, ActorId, Bot, BotId, Workspace, WorkspaceId } from '@/core/types';
import { at } from './clock';

export const AGENCY_ID = 'agency_foothill_digital';

export const WORKSPACE_ID: WorkspaceId = workspaceId('ws_northwind_supply');
export const BOT_ID: BotId = botId('bot_northwind_concierge');

export const ACTOR_IDS = {
  agencyOwner: actorId('act_priya_raghunathan'),
  agencyAdmin: actorId('act_marcus_bell'),
  analyst: actorId('act_dana_okafor'),
  clientAdmin: actorId('act_jules_hartline'),
  clientViewer: actorId('act_sam_veyra'),
} as const;

/** One actor per Role, so every permission path in the UI has a body behind it. */
export const ACTORS: Actor[] = [
  { id: ACTOR_IDS.agencyOwner, displayName: 'Priya Raghunathan', role: 'agency_owner' },
  { id: ACTOR_IDS.agencyAdmin, displayName: 'Marcus Bell', role: 'agency_admin' },
  { id: ACTOR_IDS.analyst, displayName: 'Dana Okafor', role: 'analyst' },
  { id: ACTOR_IDS.clientAdmin, displayName: 'Jules Hartline', role: 'client_admin' },
  { id: ACTOR_IDS.clientViewer, displayName: 'Sam Veyra', role: 'client_viewer' },
];

export const WORKSPACE: Workspace = {
  id: WORKSPACE_ID,
  agencyId: AGENCY_ID,
  name: 'Northwind Supply',
  slug: 'northwind-supply',
  dataOrigin: 'scenario_seed',
  createdAt: at(58, 9, 12),
};

export const BOT: Bot = {
  id: BOT_ID,
  workspaceId: WORKSPACE_ID,
  name: 'Northwind Shop Assistant',
  runtimeType: 'shoppatch_deterministic',
  createdAt: at(57, 15, 40),
};

export const ACTOR_BY_ID: ReadonlyMap<ActorId, Actor> = new Map(
  ACTORS.map((a) => [a.id, a] as const)
);
