import { Request, Response } from "express";
import { pool } from "../db";
import { checkEdgeKinds, isEdgeRelation, type NodeKind } from "../graph/domain";

export async function getAllEdges(req: Request, res: Response) {
  const { questlineId } = req.params;
  try {
    const result = await pool.query(
      "SELECT * FROM edges WHERE questline_id = $1 ORDER BY created_at",
      [questlineId],
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch edges" });
  }
}
export async function createEdge(req: Request, res: Response) {
  const { questlineId } = req.params;
  const { from_node_id, to_node_id, condition_type, relation } = req.body;

  if (!from_node_id || !to_node_id) {
    return res.status(400).json({ error: "from_node_id and to_node_id are required" });
  }
  if (from_node_id === to_node_id) {
    return res.status(400).json({ error: "A node cannot connect to itself" });
  }

  const edgeRelation = relation === undefined ? "requires" : relation;
  if (!isEdgeRelation(edgeRelation)) {
    return res.status(400).json({ error: `Unknown relation: ${relation}` });
  }

  const type = condition_type === "one_of_many" ? "one_of_many" : "hard_requirement";

  try {
    // Both nodes must belong to this questline, and we need their kinds
    // to check the relation rules.
    const nodeCheck = await pool.query(
      "SELECT id, kind FROM nodes WHERE id = ANY($1::uuid[]) AND questline_id = $2",
      [[from_node_id, to_node_id], questlineId]
    );

    if (nodeCheck.rows.length !== 2) {
      return res.status(400).json({ error: "Both nodes must belong to this questline" });
    }

    const kindById = new Map<string, NodeKind>(
      nodeCheck.rows.map((row) => [row.id, row.kind as NodeKind])
    );
    const ruleError = checkEdgeKinds(
      edgeRelation,
      kindById.get(from_node_id)!,
      kindById.get(to_node_id)!
    );
    if (ruleError) {
      return res.status(400).json({ error: ruleError });
    }

    const result = await pool.query(
      `INSERT INTO edges (from_node_id, to_node_id, condition_type, questline_id, relation)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [from_node_id, to_node_id, type, questlineId, edgeRelation]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to create edge" });
  }
}

export async function deleteEdge(req: Request, res: Response) {
  const { questlineId, id } = req.params;

  try {
    const result = await pool.query(
      "DELETE FROM edges WHERE id = $1 AND questline_id = $2 RETURNING id",
      [id, questlineId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Edge not found" });
    }

    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to delete edge" });
  }
}
