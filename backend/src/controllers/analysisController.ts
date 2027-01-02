import { Request, Response } from "express";
import { pool } from "../db";
import { findDeadlocks, findSinglePointsOfFailure } from "../graph/deadlock";
import {
  analyzeNarrative,
  type AnalysisEdge,
  type AnalysisNode,
} from "../graph/analysis";

export async function runAnalysis(req: Request, res: Response) {
  const { questlineId } = req.params;

  try {
    const nodesResult = await pool.query<AnalysisNode>(
      "SELECT id, label, kind FROM nodes WHERE questline_id = $1",
      [questlineId],
    );
    const edgesResult = await pool.query<AnalysisEdge>(
      "SELECT from_node_id, to_node_id, condition_type, relation FROM edges WHERE questline_id = $1",
      [questlineId],
    );

    const diagnostics = analyzeNarrative(nodesResult.rows, edgesResult.rows);

    res.json({
      diagnostics,
      summary: {
        errors: diagnostics.filter((d) => d.severity === "error").length,
        warnings: diagnostics.filter((d) => d.severity === "warning").length,
        infos: diagnostics.filter((d) => d.severity === "info").length,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to analyze questline" });
  }
}
export async function runDeadlockSearch(req: Request, res: Response) {
  const { questlineId } = req.params;

  try {
    const nodesResult = await pool.query<AnalysisNode>(
      "SELECT id, label, kind FROM nodes WHERE questline_id = $1",
      [questlineId],
    );
    const edgesResult = await pool.query<AnalysisEdge>(
      "SELECT from_node_id, to_node_id, condition_type, relation FROM edges WHERE questline_id = $1",
      [questlineId],
    );

    const search = findDeadlocks(nodesResult.rows, edgesResult.rows);
    const spofs = findSinglePointsOfFailure(nodesResult.rows, edgesResult.rows);

    res.json({ ...search, singlePointsOfFailure: spofs });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to search for deadlocks" });
  }
}
