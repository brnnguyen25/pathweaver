import test from "node:test";
import assert from "node:assert/strict";
import type { AnalysisEdge, AnalysisNode } from "./analysis";
import { findDeadlocks, findSinglePointsOfFailure } from "./deadlock";
import type { NodeKind } from "./domain";

function n(id: string, kind: NodeKind): AnalysisNode {
  return { id, label: id, kind };
}

function e(
  from: string,
  to: string,
  relation = "requires",
  condition = "hard_requirement",
): AnalysisEdge {
  return {
    from_node_id: from,
    to_node_id: to,
    condition_type: condition,
    relation,
  };
}

// The manor scenario: the Letter appears after Enter, Burn destroys it.
function manorGraph() {
  const nodes = [
    n("Enter", "world_trigger"),
    n("Burn", "world_trigger"),
    n("Letter", "clue"),
    n("Culprit", "deduction"),
  ];
  const edges = [
    e("Enter", "Letter"), // Letter appears once Enter has fired
    e("Burn", "Letter", "despawns"), // Burn destroys the Letter
    e("Letter", "Culprit"), // the deduction needs the Letter
  ];
  return { nodes, edges };
}

test("finds the burn-before-enter deadlock with the shortest counterexample", () => {
  const { nodes, edges } = manorGraph();
  const result = findDeadlocks(nodes, edges);

  assert.equal(result.deadlocks.length, 1);
  const d = result.deadlocks[0];
  assert.equal(d.goalId, "Culprit");
  assert.deepEqual(
    d.sequence.map((s) => s.id),
    ["Burn"],
  );
  assert.equal(d.culpritId, "Burn");
  assert.deepEqual(d.lostClueIds, ["Letter"]);
  assert.equal(result.truncated, false);
});

test("making Burn require Enter removes the deadlock", () => {
  const { nodes, edges } = manorGraph();
  edges.push(e("Enter", "Burn"));
  assert.deepEqual(findDeadlocks(nodes, edges).deadlocks, []);
});

test("removing the despawn edge removes the deadlock", () => {
  const { nodes, edges } = manorGraph();
  const safe = edges.filter((x) => x.relation !== "despawns");
  assert.deepEqual(findDeadlocks(nodes, safe).deadlocks, []);
});

test("a clue the player already holds survives being despawned", () => {
  // Letter has no prerequisites, so it is collected immediately.
  const nodes = [
    n("Burn", "world_trigger"),
    n("Letter", "clue"),
    n("Culprit", "deduction"),
  ];
  const edges = [e("Burn", "Letter", "despawns"), e("Letter", "Culprit")];
  assert.deepEqual(findDeadlocks(nodes, edges).deadlocks, []);
});

test("an alternative source for the clue prevents the deadlock", () => {
  const { nodes, edges } = manorGraph();
  nodes.push(n("Copy", "clue"));
  // Culprit can now be reached through the Letter OR the Copy (one-of-many).
  const rebuilt = edges.filter(
    (x) => !(x.from_node_id === "Letter" && x.to_node_id === "Culprit"),
  );
  rebuilt.push(e("Letter", "Culprit", "requires", "one_of_many"));
  rebuilt.push(e("Copy", "Culprit", "requires", "one_of_many"));
  assert.deepEqual(findDeadlocks(nodes, rebuilt).deadlocks, []);
});

test("detects a trigger that becomes impossible", () => {
  const nodes = [
    n("Visit", "world_trigger"),
    n("Burn", "world_trigger"),
    n("OpenVault", "world_trigger"),
    n("Key", "clue"),
  ];
  const edges = [
    e("Visit", "Key"), // Key appears after Visit
    e("Burn", "Key", "despawns"),
    e("Key", "OpenVault"), // the vault needs the key
  ];
  const result = findDeadlocks(nodes, edges);
  assert.equal(result.deadlocks.length, 1);
  assert.equal(result.deadlocks[0].goalId, "OpenVault");
  assert.equal(result.deadlocks[0].goalKind, "world_trigger");
  assert.deepEqual(
    result.deadlocks[0].sequence.map((s) => s.id),
    ["Burn"],
  );
});

test("independent triggers produce every subset as a state", () => {
  const nodes = [n("A", "world_trigger"), n("B", "world_trigger")];
  const result = findDeadlocks(nodes, []);
  assert.equal(result.statesExplored, 4); // {}, {A}, {B}, {A,B}
  assert.deepEqual(result.deadlocks, []);
});

test("hitting the state cap sets truncated and never invents deadlocks", () => {
  const { nodes, edges } = manorGraph();
  const result = findDeadlocks(nodes, edges, { maxStates: 1 });
  assert.equal(result.truncated, true);
  assert.deepEqual(result.deadlocks, []);
});

test("hard requirements are each single points of failure", () => {
  const nodes = [n("C1", "clue"), n("C2", "clue"), n("D", "deduction")];
  const edges = [e("C1", "D"), e("C2", "D")];
  const result = findSinglePointsOfFailure(nodes, edges);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].criticalNodeIds.sort(), ["C1", "C2"]);
});

test("one-of-many alternatives are not single points of failure", () => {
  const nodes = [n("C1", "clue"), n("C2", "clue"), n("D", "deduction")];
  const edges = [
    e("C1", "D", "requires", "one_of_many"),
    e("C2", "D", "requires", "one_of_many"),
  ];
  assert.deepEqual(findSinglePointsOfFailure(nodes, edges), []);
});

test("an upstream trigger is a single point of failure too", () => {
  const { nodes, edges } = manorGraph();
  const result = findSinglePointsOfFailure(nodes, edges);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].criticalNodeIds.sort(), ["Enter", "Letter"]);
});
