import type { NodeKind } from "./domain";

export type Severity = "error" | "warning" | "info";

export interface Diagnostic {
  code: string;
  severity: Severity;
  message: string;
  nodeIds: string[];
}

export interface AnalysisNode {
  id: string;
  label: string;
  kind: NodeKind;
}

export interface AnalysisEdge {
  from_node_id: string;
  to_node_id: string;
  condition_type: string;
  relation: string;
}

const REQUIREMENT_KINDS: NodeKind[] = ["world_trigger", "clue", "deduction"];

export function computeReachable(
  nodes: AnalysisNode[],
  edges: AnalysisEdge[],
): Set<string> {
  const requireEdges = edges.filter((e) => e.relation === "requires");
  const candidates = nodes.filter((n) => REQUIREMENT_KINDS.includes(n.kind));
  const reachable = new Set<string>();

  let changed = true;
  while (changed) {
    changed = false;

    for (const node of candidates) {
      if (reachable.has(node.id)) continue;

      const incoming = requireEdges.filter((e) => e.to_node_id === node.id);
      const hard = incoming.filter((e) => e.condition_type !== "one_of_many");
      const oneOf = incoming.filter((e) => e.condition_type === "one_of_many");

      const hardMet = hard.every((e) => reachable.has(e.from_node_id));
      const oneOfMet =
        oneOf.length === 0 || oneOf.some((e) => reachable.has(e.from_node_id));

      if (hardMet && oneOfMet) {
        reachable.add(node.id);
        changed = true;
      }
    }
  }

  return reachable;
}

const SEVERITY_ORDER: Record<Severity, number> = {
  error: 0,
  warning: 1,
  info: 2,
};

export function analyzeNarrative(
  nodes: AnalysisNode[],
  edges: AnalysisEdge[],
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  const incoming = (id: string, relation: string) =>
    edges.filter((e) => e.to_node_id === id && e.relation === relation);
  const outgoing = (id: string, relation: string) =>
    edges.filter((e) => e.from_node_id === id && e.relation === relation);

  // 1. Reachability (also catches cycles).
  const reachable = computeReachable(nodes, edges);
  for (const node of nodes) {
    if (REQUIREMENT_KINDS.includes(node.kind) && !reachable.has(node.id)) {
      diagnostics.push({
        code: "unreachable",
        severity: "error",
        message: `"${node.label}" can never become available. A prerequisite is unobtainable or sits in a cycle.`,
        nodeIds: [node.id],
      });
    }
  }

  for (const node of nodes) {
    switch (node.kind) {
      case "deduction": {
        if (incoming(node.id, "requires").length === 0) {
          diagnostics.push({
            code: "deduction_unsupported",
            severity: "warning",
            message: `Deduction "${node.label}" requires no clues, so the player can reach it without evidence.`,
            nodeIds: [node.id],
          });
        }
        if (outgoing(node.id, "belongs_to").length === 0) {
          diagnostics.push({
            code: "deduction_no_arc",
            severity: "info",
            message: `Deduction "${node.label}" belongs to no arc.`,
            nodeIds: [node.id],
          });
        }
        break;
      }
      case "clue": {
        const usedAsPrereq = outgoing(node.id, "requires").length > 0;
        const mentionsEntity = outgoing(node.id, "references").length > 0;
        if (!usedAsPrereq && !mentionsEntity) {
          diagnostics.push({
            code: "clue_unused",
            severity: "warning",
            message: `Clue "${node.label}" is not required by anything and references no entity.`,
            nodeIds: [node.id],
          });
        }
        break;
      }
      case "entity": {
        if (incoming(node.id, "references").length === 0) {
          diagnostics.push({
            code: "entity_unmentioned",
            severity: "warning",
            message: `Entity "${node.label}" is never introduced: no clue references it.`,
            nodeIds: [node.id],
          });
        }
        if (outgoing(node.id, "belongs_to").length === 0) {
          diagnostics.push({
            code: "entity_no_arc",
            severity: "info",
            message: `Entity "${node.label}" belongs to no arc.`,
            nodeIds: [node.id],
          });
        }
        break;
      }
      case "arc": {
        if (incoming(node.id, "belongs_to").length === 0) {
          diagnostics.push({
            code: "arc_empty",
            severity: "warning",
            message: `Arc "${node.label}" has no entities or deductions.`,
            nodeIds: [node.id],
          });
        }
        break;
      }
      default:
        break;
    }
  }

  return diagnostics.sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      a.code.localeCompare(b.code),
  );
}
