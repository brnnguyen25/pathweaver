export interface ExportNode {
  id: string;
  label: string;
  kind: string;
  type: string;
  description: string;
  prerequisites: { nodeId: string; condition: string }[];
  properties: Record<string, unknown>;
}

export interface ExportRelation {
  type: string;
  from: string;
  to: string;
}

export interface ExportSchema {
  questlineName: string;
  exportedAt: string;
  nodes: ExportNode[];
  relations: ExportRelation[];
}

interface DbNode {
  id: string;
  label: string;
  kind: string;
  node_type: string;
  description: string;
  properties: Record<string, unknown>;
}

interface DbEdge {
  from_node_id: string;
  to_node_id: string;
  condition_type: string;
  relation: string;
}

export function buildExportSchema(
  nodes: DbNode[],
  edges: DbEdge[],
  questlineName = "Pathweaver Export",
): ExportSchema {
  const requireEdges = edges.filter((e) => e.relation === "requires");
  const otherEdges = edges.filter((e) => e.relation !== "requires");

  const exportNodes: ExportNode[] = nodes.map((node) => ({
    id: node.id,
    label: node.label,
    kind: node.kind,
    type: node.node_type,
    description: node.description,
    prerequisites: requireEdges
      .filter((edge) => edge.to_node_id === node.id)
      .map((edge) => ({
        nodeId: edge.from_node_id,
        condition: edge.condition_type,
      })),
    properties: node.properties,
  }));

  const relations: ExportRelation[] = otherEdges.map((edge) => ({
    type: edge.relation,
    from: edge.from_node_id,
    to: edge.to_node_id,
  }));

  return {
    questlineName,
    exportedAt: new Date().toISOString(),
    nodes: exportNodes,
    relations,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function exportSchemaToXml(schema: ExportSchema): string {
  const nodesXml = schema.nodes
    .map((node) => {
      const prerequisitesXml = node.prerequisites
        .map(
          (p) =>
            `        <Prerequisite nodeId="${escapeXml(p.nodeId)}" condition="${escapeXml(p.condition)}" />`,
        )
        .join("\n");

      return `    <Node id="${escapeXml(node.id)}" kind="${escapeXml(node.kind)}" type="${escapeXml(node.type)}">
      <Label>${escapeXml(node.label)}</Label>
      <Description>${escapeXml(node.description)}</Description>
      <Prerequisites>
${prerequisitesXml}
      </Prerequisites>
    </Node>`;
    })
    .join("\n");

  const relationsXml = schema.relations
    .map(
      (r) =>
        `    <Relation type="${escapeXml(r.type)}" from="${escapeXml(r.from)}" to="${escapeXml(r.to)}" />`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<Questline name="${escapeXml(schema.questlineName)}" exportedAt="${escapeXml(schema.exportedAt)}">
  <Nodes>
${nodesXml}
  </Nodes>
  <Relations>
${relationsXml}
  </Relations>
</Questline>`;
}
