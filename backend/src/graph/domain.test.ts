import test from "node:test";
import assert from "node:assert/strict";
import { checkEdgeKinds, isEdgeRelation, isNodeKind } from "./domain";

test("a clue can reference an entity", () => {
  assert.equal(checkEdgeKinds("references", "clue", "entity"), null);
});

test("an entity cannot reference a clue", () => {
  assert.notEqual(checkEdgeKinds("references", "entity", "clue"), null);
});

test("only world triggers can despawn a clue", () => {
  assert.equal(checkEdgeKinds("despawns", "world_trigger", "clue"), null);
  assert.notEqual(checkEdgeKinds("despawns", "clue", "clue"), null);
});

test("a clue can be required by a deduction", () => {
  assert.equal(checkEdgeKinds("requires", "clue", "deduction"), null);
});

test("entities and deductions can belong to an arc, clues cannot", () => {
  assert.equal(checkEdgeKinds("belongs_to", "entity", "arc"), null);
  assert.equal(checkEdgeKinds("belongs_to", "deduction", "arc"), null);
  assert.notEqual(checkEdgeKinds("belongs_to", "clue", "arc"), null);
});

test("type guards reject unknown values", () => {
  assert.equal(isNodeKind("clue"), true);
  assert.equal(isNodeKind("banana"), false);
  assert.equal(isEdgeRelation("requires"), true);
  assert.equal(isEdgeRelation(42), false);
});