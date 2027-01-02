import { MarkerType, type Edge } from "reactflow";
import type { ApiEdge } from "./api";
export type DiagnosticSeverity = "error" | "warning" | "info";

// Keep these lists in sync with backend/src/graph/domain.ts.
// The backend is the authority; it rejects anything not in its own rules.
export const NODE_KINDS = [
  "world_trigger",
  "clue",
  "deduction",
  "entity",
  "arc",
] as const;
export type NodeKind = (typeof NODE_KINDS)[number];

export const EDGE_RELATIONS = [
  "requires",
  "despawns",
  "alters",
  "references",
  "belongs_to",
] as const;
export type EdgeRelation = (typeof EDGE_RELATIONS)[number];

export interface NodeData {
  label: string;
  nodeType: string;
  kind: NodeKind;
  description: string;
  flag?: DiagnosticSeverity;
  step?: number;
}

export const KIND_META: Record<
  NodeKind,
  { label: string; glyph: string; accent: string; descriptionLabel: string }
> = {
  world_trigger: {
    label: "World trigger",
    glyph: "◆",
    accent: "var(--ember)",
    descriptionLabel: "Notes",
  },
  clue: {
    label: "Clue",
    glyph: "✦",
    accent: "var(--threadgold)",
    descriptionLabel: "Clue text (what the player reads or hears)",
  },
  deduction: {
    label: "Deduction",
    glyph: "◈",
    accent: "var(--verdigris)",
    descriptionLabel: "The mystery being solved",
  },
  entity: {
    label: "Entity",
    glyph: "●",
    accent: "#8A8372",
    descriptionLabel: "Notes on this person, place, or concept",
  },
  arc: {
    label: "Arc",
    glyph: "≡",
    accent: "#C9BFA6",
    descriptionLabel: "Summary of the narrative thread",
  },
};

export const RELATION_META: Record<
  EdgeRelation,
  {
    name: string;
    edgeLabel?: string;
    stroke: string;
    dash?: string;
    lineStyle: "solid" | "dashed" | "dotted";
  }
> = {
  requires: { name: "Requires", stroke: "#B9B09A", lineStyle: "solid" },
  despawns: {
    name: "Despawns",
    edgeLabel: "despawns",
    stroke: "#D9695F",
    dash: "6 4",
    lineStyle: "dashed",
  },
  alters: {
    name: "Alters",
    edgeLabel: "alters",
    stroke: "#E0A93B",
    dash: "10 3 2 3",
    lineStyle: "dashed",
  },
  references: {
    name: "References",
    edgeLabel: "references",
    stroke: "#6FA896",
    dash: "2 4",
    lineStyle: "dotted",
  },
  belongs_to: {
    name: "Belongs to",
    edgeLabel: "belongs to",
    stroke: "#B8912F",
    lineStyle: "solid",
  },
};

export function toFlowEdge(e: ApiEdge): Edge {
  const meta = RELATION_META[e.relation] ?? RELATION_META.requires;
  return {
    id: e.id,
    source: e.from_node_id,
    target: e.to_node_id,
    label: meta.edgeLabel,
    animated: e.relation === "requires" && e.condition_type === "one_of_many",
    style: { stroke: meta.stroke, strokeDasharray: meta.dash },
    markerEnd: { type: MarkerType.ArrowClosed, color: meta.stroke },
    labelStyle: { fill: meta.stroke, fontSize: 11 },
    labelBgStyle: { fill: "#14121A" },
  };
}
export const FLAG_COLORS: Record<DiagnosticSeverity, string> = {
  error: "#D9695F",
  warning: "#E0A93B",
  info: "#6FA896",
};
