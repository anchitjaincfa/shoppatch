'use client';

/**
 * THE SEAM, REACT SIDE. One context implements `WorkspaceContextValue` (see ./contract.ts).
 * Every feature surface consumes this hook and nothing else — no surface imports a store
 * adapter, and no surface calls a core command directly. That is what keeps the demo backend
 * and a future Postgres backend interchangeable at exactly one place.
 *
 * ── WHAT IS AND IS NOT IN THIS FILE ──────────────────────────────────────────
 *
 * Nothing here decides anything about the domain. Every action body, every selector, the
 * snapshot loader and the seeding decision live in ./controller.ts, which imports no React
 * and can therefore be driven headlessly — see tests/wiring/loop.test.ts, which runs the
 * whole loop through it over a real IndexedDB store. They used to live in this component's
 * closure, where the only way to invoke one was to render the app, so nothing ever tested
 * them; that is exactly where a real bug (the eval runner handed the BASE search index) was
 * found. Read ./controller.ts for the four decisions the seam encodes — patch revisions
 * being load-bearing, in particular.
 *
 * What is left here is React: state, effects, status, busy/lastError, and the actor.
 *
 * ── STALE ASYNC STATE ────────────────────────────────────────────────────────
 *
 * Switching actor rebuilds the store (the actor is part of the store context — it stamps
 * every audit row), so an in-flight load belonging to the PREVIOUS actor can land after the
 * new one's, and an unmounted provider can still have work in flight. Every state write from
 * an async completion is therefore gated on a generation token, bumped on actor change and
 * on unmount. A late result is DROPPED, never merged: rendering the previous actor's
 * snapshot under the new actor's identity would misattribute everything on screen.
 */

import * as React from 'react';
import { IdFactory } from '@/core/ids';
import { ACTORS, ACTOR_IDS, buildSeed } from '@/core/seed';
import type { Actor, ActorId, FactKey, FactValue, OpResult, Provenance } from '@/core/types';
import { IndexedDbWorkspaceStore, defaultDatabaseName } from '@/store/indexeddb';
import {
  ROLE_CAPABILITIES,
  createSelectors,
  createWorkspaceClock,
  createWorkspaceController,
  roleCan,
  type LoadedWorkspace,
  type WorkspaceController,
  type WorkspaceObserver,
} from './controller';
import type {
  WorkspaceActions,
  WorkspaceContextValue,
  WorkspaceStatus,
} from './contract';

// Re-exported from their one definition in ./controller.ts, so surfaces that already import
// them from here keep working and there is still exactly one role→capability table.
export { ROLE_CAPABILITIES, roleCan };

/** The actor the demo opens as: the agency admin, who can drive the whole loop end to end. */
export const DEFAULT_ACTOR_ID: ActorId = ACTOR_IDS.agencyAdmin;

/** Every actor the seed ships, one per role — the roster a role switcher would offer. */
export const DEMO_ACTORS: readonly Actor[] = ACTORS;

// ═══════════════════════════ construction ═══════════════════════════

/**
 * Builds the store and the controller for one actor.
 *
 * The database name is the adapter's own `defaultDatabaseName(context)` — workspace ID + bot
 * id + schema version. This file used to build it from the workspace SLUG instead, which is
 * wrong twice over: a slug is renameable, so renaming a workspace would silently strand
 * every row it owns in an orphaned database, and a slug is not the tenancy key, so two
 * workspaces that ever shared one would share storage. The adapter states the rule; this
 * file has no business restating it differently.
 */
function createController(actor: Actor, observer: WorkspaceObserver): WorkspaceController {
  const seed = buildSeed();
  const clock = createWorkspaceClock();
  const ids = new IdFactory(clock.now);
  const context = { workspaceId: seed.workspace.id, botId: seed.bot.id, actor };

  const store = new IndexedDbWorkspaceStore({
    context,
    seed: { workspace: seed.workspace, bot: seed.bot, primaryVersion: seed.version },
    clock: clock.now,
    ids,
    databaseName: defaultDatabaseName(context),
  });

  return createWorkspaceController({ store, seed, ids, clock, observer });
}

/**
 * What the actions do before a controller exists — i.e. during SSR and the first client
 * render. Same shape as any other failure: a rendered refusal, never a throw.
 */
function unavailable(): Extract<OpResult<never>, { ok: false }> {
  return {
    ok: false,
    code: 'precondition_failed',
    message: 'The workspace is still loading.',
  };
}

/**
 * A stable `WorkspaceActions` that resolves the live controller per call. Stable because the
 * object identity is part of the context value, and because the controller behind it is
 * replaced whenever the actor changes.
 */
function delegatingActions(
  controllerOf: () => WorkspaceController | null,
  onUnavailable: (error: { code: string; message: string }) => void
): WorkspaceActions {
  function forward<T>(run: (c: WorkspaceController) => Promise<OpResult<T>>): Promise<OpResult<T>> {
    const controller = controllerOf();
    if (!controller) {
      const result = unavailable();
      onUnavailable({ code: result.code, message: result.message });
      return Promise.resolve(result);
    }
    return run(controller);
  }

  return {
    sendChat: (input) => forward((c) => c.actions.sendChat(input)),
    startConversation: (opts) => forward((c) => c.actions.startConversation(opts)),
    runAnalysis: () => forward((c) => c.actions.runAnalysis()),
    dismissCluster: (id) => forward((c) => c.actions.dismissCluster(id)),
    draftPatch: (id) => forward((c) => c.actions.draftPatch(id)),
    provideFact: (input) => forward((c) => c.actions.provideFact(input)),
    markFactUnknown: (input) => forward((c) => c.actions.markFactUnknown(input)),
    compileCandidate: (id) => forward((c) => c.actions.compileCandidate(id)),
    runEval: (id) => forward((c) => c.actions.runEval(id)),
    approvePatch: (input) => forward((c) => c.actions.approvePatch(input)),
    previewCandidate: (id) => forward((c) => c.actions.previewCandidate(id)),
    stageCandidate: (input) => forward((c) => c.actions.stageCandidate(input)),
    promote: (input) => forward((c) => c.actions.promote(input)),
    rollbackTo: (id) => forward((c) => c.actions.rollbackTo(id)),
    revokeFact: (id) => forward((c) => c.actions.revokeFact(id)),
    resetDemo: async () => {
      const controller = controllerOf();
      if (!controller) return;
      await controller.actions.resetDemo();
    },
  };
}

// ═══════════════════════════ context ═══════════════════════════

const WorkspaceContext = React.createContext<WorkspaceContextValue | null>(null);

/** Role switching is deliberately NOT part of the frozen contract, so it has its own channel. */
export interface ActorControl {
  actor: Actor;
  actors: readonly Actor[];
  setActorId(id: ActorId): void;
}

const ActorContext = React.createContext<ActorControl | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const value = React.useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used inside <WorkspaceProvider>');
  return value;
}

/** For a role switcher. Returns null outside the provider so chrome can render without one. */
export function useActorControl(): ActorControl | null {
  return React.useContext(ActorContext);
}

// ═══════════════════════════ the provider ═══════════════════════════

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  // `loading` on the server AND on the first client render: IndexedDB does not exist during
  // SSR, so nothing may touch storage before the mount effect runs.
  const [status, setStatus] = React.useState<WorkspaceStatus>({ phase: 'loading' });
  const [loaded, setLoaded] = React.useState<LoadedWorkspace | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [lastError, setLastError] = React.useState<{ code: string; message: string } | null>(null);
  const [actorId, setActorIdState] = React.useState<ActorId>(DEFAULT_ACTOR_ID);

  const actor = React.useMemo<Actor>(
    () => DEMO_ACTORS.find((a) => a.id === actorId) ?? DEMO_ACTORS[0],
    [actorId]
  );

  const controllerRef = React.useRef<WorkspaceController | null>(null);
  /**
   * The cancellation token. Bumped when the actor changes and on unmount. Every async
   * completion captured the generation it started under and compares it against this before
   * touching state, so neither a slow load for a replaced actor nor anything still in flight
   * after unmount can write.
   */
  const generationRef = React.useRef(0);

  // ── mount / actor change: open the store, seed if incomplete, read a snapshot ──
  React.useEffect(() => {
    const generation = ++generationRef.current;
    const live = () => generationRef.current === generation;

    if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
      setStatus({
        phase: 'error',
        message:
          'This browser has no IndexedDB, which the local demo workspace stores its data in. ' +
          'Private-browsing modes in some browsers disable it.',
      });
      return;
    }

    // Every callback is gated: this observer belongs to THIS generation's controller, and a
    // superseded controller must not be able to move the screen.
    const observer: WorkspaceObserver = {
      onBusyChange: (next) => {
        if (live()) setBusy(next);
      },
      onError: (error) => {
        if (live()) setLastError(error);
      },
      onSnapshot: (next) => {
        if (live()) setLoaded(next);
      },
      onStatus: (next) => {
        if (live()) setStatus(next);
      },
    };

    const controller = createController(actor, observer);
    controllerRef.current = controller;

    void (async () => {
      const result = await controller.initialize();
      if (!live()) return;
      if (!result.ok) {
        // A half-seeded workspace that renders as healthy is worse than an honest error:
        // every count on every screen would be understated with nothing saying so.
        setStatus({ phase: 'error', message: result.message });
        return;
      }
      setLoaded(result.loaded);
      setStatus({ phase: 'ready' });
    })();

    return () => {
      generationRef.current += 1;
      if (controllerRef.current === controller) controllerRef.current = null;
    };
    // The actor is part of the store's context (it stamps every audit row), so switching
    // actor rebuilds the store and the controller. The data is already seeded by then, so
    // `initialize` finds a complete corpus and only re-reads it. `status` is deliberately
    // NOT reset to 'loading' on a switch — the previous snapshot is the same workspace's
    // data, and blanking every surface for one re-read reads as a failure. `select` and
    // `can()` follow the new actor immediately; only `data.actor` lags, by one load.
  }, [actor]);

  const actions = React.useMemo<WorkspaceActions>(
    () =>
      delegatingActions(
        () => controllerRef.current,
        (error) => setLastError(error)
      ),
    []
  );

  // Pinned to the snapshot React is RENDERING, not to whatever the controller last read, so
  // a selector can never describe a state the surface around it is not showing.
  const select = React.useMemo(() => createSelectors(() => loaded, actor), [loaded, actor]);

  const clearError = React.useCallback(() => setLastError(null), []);

  const value = React.useMemo<WorkspaceContextValue>(
    () => ({
      status,
      data: status.phase === 'ready' ? (loaded?.snapshot ?? null) : null,
      actions,
      select,
      busy,
      lastError,
      clearError,
    }),
    [status, loaded, actions, select, busy, lastError, clearError]
  );

  const actorControl = React.useMemo<ActorControl>(
    () => ({ actor, actors: DEMO_ACTORS, setActorId: setActorIdState }),
    [actor]
  );

  return (
    <WorkspaceContext.Provider value={value}>
      <ActorContext.Provider value={actorControl}>{children}</ActorContext.Provider>
    </WorkspaceContext.Provider>
  );
}

export type { FactValue, Provenance, FactKey, Actor, ActorId };
