import {
  computeReachable,
  type AnalysisEdge,
  type AnalysisNode,
} from "./analysis";

export interface DeadlockStep {
  id: string;
  label: string;
}

export interface Deadlock {
  goalId: string;
  goalLabel: string;
  goalKind: "world_trigger" | "deduction";
  /** Triggers fired, in order, up to and including the point of no return. */
  sequence: DeadlockStep[];
  /** The last trigger in the sequence: the move that doomed the goal. */
  culpritId: string;
  /** Clues the culprit despawned that the player did not yet hold. */
  lostClueIds: string[];
  message: string;
}

export interface DeadlockResult {
  deadlocks: Deadlock[];
  statesExplored: number;
  truncated: boolean;
}

export interface DeadlockOptions {
  maxStates?: number;
}

interface State {
  fired: Set<string>;
  known: Set<string>;
  parent: number;
  via: string | null;
  next: number[];
  /** True if a successor was dropped because of the state cap. */
  incomplete: boolean;
}

export function findDeadlocks(
  nodes: AnalysisNode[],
  edges: AnalysisEdge[],
  options: DeadlockOptions = {},
): DeadlockResult {
  const maxStates = options.maxStates ?? 50_000;

  const labelOf = new Map(nodes.map((n) => [n.id, n.label]));
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const triggers = nodes.filter((n) => n.kind === "world_trigger");
  const deductions = nodes.filter((n) => n.kind === "deduction");
  const collectables = nodes.filter(
    (n) => n.kind === "clue" || n.kind === "deduction",
  );
  const clueIds = new Set(
    nodes.filter((n) => n.kind === "clue").map((n) => n.id),
  );

  const incomingReq = new Map<string, AnalysisEdge[]>();
  const despawnedBy = new Map<string, string[]>(); // clue -> triggers that despawn it
  const despawnsOf = new Map<string, string[]>(); // trigger -> clues it despawns

  for (const e of edges) {
    if (e.relation === "requires") {
      const list = incomingReq.get(e.to_node_id) ?? [];
      list.push(e);
      incomingReq.set(e.to_node_id, list);
    } else if (e.relation === "despawns") {
      despawnedBy.set(e.to_node_id, [
        ...(despawnedBy.get(e.to_node_id) ?? []),
        e.from_node_id,
      ]);
      despawnsOf.set(e.from_node_id, [
        ...(despawnsOf.get(e.from_node_id) ?? []),
        e.to_node_id,
      ]);
    }
  }

  function satisfied(
    id: string,
    fired: Set<string>,
    known: Set<string>,
  ): boolean {
    const incoming = incomingReq.get(id) ?? [];
    const have = (source: string) => fired.has(source) || known.has(source);
    const hard = incoming.filter((e) => e.condition_type !== "one_of_many");
    const oneOf = incoming.filter((e) => e.condition_type === "one_of_many");
    return (
      hard.every((e) => have(e.from_node_id)) &&
      (oneOf.length === 0 || oneOf.some((e) => have(e.from_node_id)))
    );
  }

  /** Adds everything currently collectable to `known` (mutates it). */
  function collect(fired: Set<string>, known: Set<string>): void {
    let changed = true;
    while (changed) {
      changed = false;
      for (const node of collectables) {
        if (known.has(node.id)) continue;
        if (
          clueIds.has(node.id) &&
          (despawnedBy.get(node.id) ?? []).some((t) => fired.has(t))
        ) {
          continue;
        }
        if (satisfied(node.id, fired, known)) {
          known.add(node.id);
          changed = true;
        }
      }
    }
  }

  function keyOf(fired: Set<string>, known: Set<string>): string {
    const ids = (s: Set<string>) =>
      [...s]
        .map((id) => index.get(id) as number)
        .sort((a, b) => a - b)
        .join(",");
    return `${ids(fired)}|${ids(known)}`;
  }

  // ---- Breadth-first search over (fired, known) states ----
  const initialKnown = new Set<string>();
  collect(new Set(), initialKnown);

  const states: State[] = [
    {
      fired: new Set(),
      known: initialKnown,
      parent: -1,
      via: null,
      next: [],
      incomplete: false,
    },
  ];
  const seen = new Map<string, number>([
    [keyOf(states[0].fired, states[0].known), 0],
  ]);
  let truncated = false;

  for (let i = 0; i < states.length; i++) {
    const state = states[i];

    for (const trigger of triggers) {
      if (state.fired.has(trigger.id)) continue;
      if (!satisfied(trigger.id, state.fired, state.known)) continue;

      const fired = new Set(state.fired).add(trigger.id);
      const known = new Set(state.known);
      collect(fired, known);

      const key = keyOf(fired, known);
      const existing = seen.get(key);
      if (existing !== undefined) {
        state.next.push(existing);
        continue;
      }

      if (states.length >= maxStates) {
        truncated = true;
        state.incomplete = true;
        continue;
      }

      const newIndex = states.length;
      seen.set(key, newIndex);
      states.push({
        fired,
        known,
        parent: i,
        via: trigger.id,
        next: [],
        incomplete: false,
      });
      state.next.push(newIndex);
    }
  }

  // Reverse edges, for walking backwards from the states that achieve a goal.
  const previous: number[][] = states.map(() => []);
  states.forEach((s, i) => s.next.forEach((j) => previous[j].push(i)));

  // ---- Find doomed states for every goal ----
  const goals = [
    ...triggers.map((node) => ({ node, kind: "world_trigger" as const })),
    ...deductions.map((node) => ({ node, kind: "deduction" as const })),
  ];

  const deadlocks: Deadlock[] = [];

  for (const goal of goals) {
    const achieved = (s: State) =>
      goal.kind === "world_trigger"
        ? s.fired.has(goal.node.id)
        : s.known.has(goal.node.id);

    if (!states.some(achieved)) continue; // never achievable: Module 19's territory

    const good = new Array<boolean>(states.length).fill(false);
    const stack: number[] = [];
    states.forEach((s, i) => {
      // Incomplete states might still reach the goal, so never call them doomed.
      if (achieved(s) || s.incomplete) {
        good[i] = true;
        stack.push(i);
      }
    });
    while (stack.length > 0) {
      const j = stack.pop() as number;
      for (const p of previous[j]) {
        if (!good[p]) {
          good[p] = true;
          stack.push(p);
        }
      }
    }

    const badIndex = good.findIndex((g) => !g);
    if (badIndex === -1) continue;

    // Rebuild the shortest path to the first doomed state.
    const path: string[] = [];
    let cursor = badIndex;
    while (states[cursor].parent !== -1) {
      path.push(states[cursor].via as string);
      cursor = states[cursor].parent;
    }
    path.reverse();

    const culpritId = path[path.length - 1];
    const parentKnown = states[states[badIndex].parent].known;
    const lostClueIds = (despawnsOf.get(culpritId) ?? []).filter(
      (c) => !parentKnown.has(c),
    );

    const sequence = path.map((id) => ({ id, label: labelOf.get(id) ?? id }));
    const verb =
      goal.kind === "world_trigger"
        ? "can never happen"
        : "can never be deduced";

    deadlocks.push({
      goalId: goal.node.id,
      goalLabel: goal.node.label,
      goalKind: goal.kind,
      sequence,
      culpritId,
      lostClueIds,
      message: `After ${sequence.map((s) => `"${s.label}"`).join(" → ")}, "${goal.node.label}" ${verb}.`,
    });
  }

  deadlocks.sort(
    (a, b) =>
      a.sequence.length - b.sequence.length ||
      a.goalLabel.localeCompare(b.goalLabel),
  );

  return { deadlocks, statesExplored: states.length, truncated };
}

// ---------------------------------------------------------------------------
// Single points of failure
// ---------------------------------------------------------------------------

export interface SinglePointOfFailure {
  deductionId: string;
  deductionLabel: string;
  criticalNodeIds: string[];
  criticalNodeLabels: string[];
}

/**
 * For each deduction, finds the clues and triggers whose removal alone
 * makes that deduction impossible. Uses the static reachability from Module 19.
 */
export function findSinglePointsOfFailure(
  nodes: AnalysisNode[],
  edges: AnalysisEdge[],
): SinglePointOfFailure[] {
  const baseline = computeReachable(nodes, edges);
  const candidates = nodes.filter(
    (n) => n.kind === "clue" || n.kind === "world_trigger",
  );
  const results: SinglePointOfFailure[] = [];

  for (const deduction of nodes.filter((n) => n.kind === "deduction")) {
    if (!baseline.has(deduction.id)) continue; // already unreachable: Module 19 reports it

    const critical = candidates.filter((candidate) => {
      const without = nodes.filter((n) => n.id !== candidate.id);
      return !computeReachable(without, edges).has(deduction.id);
    });

    if (critical.length > 0) {
      results.push({
        deductionId: deduction.id,
        deductionLabel: deduction.label,
        criticalNodeIds: critical.map((n) => n.id),
        criticalNodeLabels: critical.map((n) => n.label),
      });
    }
  }

  return results;
}
