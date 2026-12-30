import {
  checkEdgeKinds,
  isEdgeRelation,
  isNodeKind,
  type EdgeRelation,
  type NodeKind,
} from "./domain";

export interface ImportNode {
  id: string;
  label: string;
  kind?: string;
  type?: string;
  description?: string;
  prerequisites: { nodeId: string; condition: string }[];
  properties?: Record<string, unknown>;
}

export interface ImportRelation {
  type: string;
  from: string;
  to: string;
}

export interface ResolvedNodeInsert {
  originalId: string;
  label: string;
  kind: NodeKind;
  node_type: string;
  description: string;
  properties: Record<string, unknown>;
}

export interface ResolvedEdgeInsert {
  fromOriginalId: string;
  toOriginalId: string;
  condition_type: string;
  relation: EdgeRelation;
}

const VALID_TYPES = [
  "required",
  "optional",
  "mutually_exclusive",
  "time_sensitive",
];

export function validateImportNodes(nodes: unknown): nodes is ImportNode[] {
  if (!Array.isArray(nodes) || nodes.length === 0) return false;

  return nodes.every(
    (n) =>
      typeof n === "object" &&
      n !== null &&
      typeof (n as ImportNode).id === "string" &&
      typeof (n as ImportNode).label === "string" &&
      Array.isArray((n as ImportNode).prerequisites),
  );
}

export function resolveNodesForInsert(
  nodes: ImportNode[],
): ResolvedNodeInsert[] {
  return nodes.map((n) => ({
    originalId: n.id,
    label: n.label,
    kind: isNodeKind(n.kind) ? n.kind : "world_trigger",
    node_type: VALID_TYPES.includes(n.type ?? "") ? n.type! : "required",
    description: typeof n.description === "string" ? n.description : "",
    properties: n.properties ?? {},
  }));
}

export function resolveEdgesForInsert(
  nodes: ImportNode[],
  relations: unknown[] = [],
): ResolvedEdgeInsert[] {
  const kindById = new Map<string, NodeKind>(
    nodes.map((n) => [n.id, isNodeKind(n.kind) ? n.kind : "world_trigger"]),
  );
  const edges: ResolvedEdgeInsert[] = [];

  // An edge is dropped (not an error) if it points at an unknown node or breaks
  // the relation rules, since hand-edited files are realistic input.
  function push(
    relation: EdgeRelation,
    from: string,
    to: string,
    conditionType: string,
  ) {
    const fromKind = kindById.get(from);
    const toKind = kindById.get(to);
    if (!fromKind || !toKind) return;
    if (checkEdgeKinds(relation, fromKind, toKind) !== null) return;
    edges.push({
      fromOriginalId: from,
      toOriginalId: to,
      condition_type: conditionType,
      relation,
    });
  }

  for (const node of nodes) {
    for (const prereq of node.prerequisites) {
      push(
        "requires",
        prereq.nodeId,
        node.id,
        prereq.condition === "one_of_many" ? "one_of_many" : "hard_requirement",
      );
    }
  }

  for (const rel of relations) {
    if (typeof rel !== "object" || rel === null) continue;
    const r = rel as ImportRelation;
    if (isEdgeRelation(r.type)) {
      push(r.type, r.from, r.to, "hard_requirement");
    }
  }

  return edges;
}
