import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeNarrative,
  type AnalysisEdge,
  type AnalysisNode,
} from "./analysis";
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

function codes(diags: { code: string }[]): string[] {
  return diags.map((d) => d.code);
}

test("a well-formed mystery produces no errors or warnings", () => {
  const nodes = [
    n("clue", "clue"),
    n("hermit", "entity"),
    n("deduction", "deduction"),
    n("arc", "arc"),
  ];
  const edges = [
    e("clue", "hermit", "references"),
    e("clue", "deduction"),
    e("hermit", "arc", "belongs_to"),
    e("deduction", "arc", "belongs_to"),
  ];
  assert.deepEqual(analyzeNarrative(nodes, edges), []);
});

test("a requires cycle makes both nodes unreachable", () => {
  const nodes = [n("a", "world_trigger"), n("b", "world_trigger")];
  const edges = [e("a", "b"), e("b", "a")];
  const result = analyzeNarrative(nodes, edges);
  assert.deepEqual(codes(result), ["unreachable", "unreachable"]);
  assert.equal(result[0].severity, "error");
});

test("a node downstream of a cycle is also unreachable", () => {
  const nodes = [
    n("a", "world_trigger"),
    n("b", "world_trigger"),
    n("c", "world_trigger"),
  ];
  const edges = [e("a", "b"), e("b", "a"), e("b", "c")];
  const ids = analyzeNarrative(nodes, edges)
    .flatMap((d) => d.nodeIds)
    .sort();
  assert.deepEqual(ids, ["a", "b", "c"]);
});

test("one-of-many is satisfied when any source is reachable", () => {
  const nodes = [
    n("root", "world_trigger"),
    n("x", "world_trigger"),
    n("y", "world_trigger"),
  ];
  const edges = [
    e("x", "y", "requires", "one_of_many"),
    e("root", "y", "requires", "one_of_many"),
  ];
  // x is a root as well, so y is reachable either way.
  assert.deepEqual(codes(analyzeNarrative(nodes, edges)), []);
});

test("one-of-many with only unreachable sources is unreachable", () => {
  const nodes = [
    n("a", "world_trigger"),
    n("b", "world_trigger"),
    n("y", "world_trigger"),
  ];
  const edges = [
    e("a", "b"),
    e("b", "a"),
    e("a", "y", "requires", "one_of_many"),
  ];
  const unreachable = analyzeNarrative(nodes, edges)
    .filter((d) => d.code === "unreachable")
    .flatMap((d) => d.nodeIds)
    .sort();
  assert.deepEqual(unreachable, ["a", "b", "y"]);
});

test("a deduction with no requirements is flagged", () => {
  const nodes = [n("d", "deduction"), n("arc", "arc")];
  const edges = [e("d", "arc", "belongs_to")];
  assert.ok(
    codes(analyzeNarrative(nodes, edges)).includes("deduction_unsupported"),
  );
});

test("an unused clue is flagged, but a clue that references an entity is not", () => {
  const nodes = [
    n("lonely", "clue"),
    n("useful", "clue"),
    n("e", "entity"),
    n("arc", "arc"),
  ];
  const edges = [e("useful", "e", "references"), e("e", "arc", "belongs_to")];
  const unused = analyzeNarrative(nodes, edges)
    .filter((d) => d.code === "clue_unused")
    .flatMap((d) => d.nodeIds);
  assert.deepEqual(unused, ["lonely"]);
});

test("an entity no clue references is flagged", () => {
  const nodes = [n("e", "entity"), n("arc", "arc")];
  const edges = [e("e", "arc", "belongs_to")];
  assert.ok(
    codes(analyzeNarrative(nodes, edges)).includes("entity_unmentioned"),
  );
});

test("an empty arc is flagged, and entities with no arc get an info", () => {
  const nodes = [n("arc", "arc"), n("c", "clue"), n("e", "entity")];
  const edges = [e("c", "e", "references")];
  const result = codes(analyzeNarrative(nodes, edges));
  assert.ok(result.includes("arc_empty"));
  assert.ok(result.includes("entity_no_arc"));
});

test("results are sorted with errors first", () => {
  const nodes = [
    n("a", "world_trigger"),
    n("b", "world_trigger"),
    n("arc", "arc"),
  ];
  const edges = [e("a", "b"), e("b", "a")];
  const result = analyzeNarrative(nodes, edges);
  assert.equal(result[0].severity, "error");
  assert.equal(result[result.length - 1].code, "arc_empty");
});
