export const NODE_KINDS = ["world_trigger", "clue", "deduction", "entity", "arc"] as const;
export type NodeKind = (typeof NODE_KINDS)[number];

export const EDGE_RELATIONS = ["requires", "despawns", "alters", "references", "belongs_to"] as const;
export type EdgeRelation = (typeof EDGE_RELATIONS)[number];

interface RelationRule {
  from: readonly NodeKind[];
  to: readonly NodeKind[];
}

export const RELATION_RULES: Record<EdgeRelation, RelationRule> = {
  requires: {
    from: ["world_trigger", "clue", "deduction"],
    to: ["world_trigger", "clue", "deduction"],
  },
  despawns: { from: ["world_trigger"], to: ["clue"] },
  alters: { from: ["world_trigger"], to: ["clue"] },
  references: { from: ["clue"], to: ["entity"] },
  belongs_to: { from: ["entity", "deduction"], to: ["arc"] },
};

export function isNodeKind(value: unknown): value is NodeKind {
  return typeof value === "string" && (NODE_KINDS as readonly string[]).includes(value);
}

export function isEdgeRelation(value: unknown): value is EdgeRelation {
  return typeof value === "string" && (EDGE_RELATIONS as readonly string[]).includes(value);
}

/** Returns an error message if the edge breaks the rules, or null if it is legal. */
export function checkEdgeKinds(
  relation: EdgeRelation,
  fromKind: NodeKind,
  toKind: NodeKind
): string | null {
  const rule = RELATION_RULES[relation];
  if (!rule.from.includes(fromKind)) {
    return `A "${relation}" connection cannot start from a ${fromKind}`;
  }
  if (!rule.to.includes(toKind)) {
    return `A "${relation}" connection cannot point to a ${toKind}`;
  }
  return null;
}