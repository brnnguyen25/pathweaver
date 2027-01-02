import { useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import { AuthForm } from "./AuthForm";
import { QuestlineList } from "./QuestlineList";
import { QuestNode } from "./QuestNode";
import ReactFlow, {
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type NodeChange,
  type Connection,
} from "reactflow";
import { NodePropertyPanel } from "./NodePropertyPanel";
import {
  KIND_META,
  NODE_KINDS,
  EDGE_RELATIONS,
  RELATION_META,
  toFlowEdge,
  type EdgeRelation,
  type NodeData,
  type NodeKind,
} from "./domain";
import {
  fetchNodes,
  fetchEdges,
  runValidation,
  saveNodePositions,
  createNode,
  updateNode,
  deleteNode,
  createEdge,
  deleteEdge,
  fetchAnalysis,
  fetchDeadlocks,
  type ApiEdge,
  type ApiNode,
  type ValidationReport,
  type Diagnostic,
  type DeadlockReport,
} from "./api";

const API_ROOT =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:3001/api";

type NodeStatus =
  | "completed"
  | "available"
  | "locked"
  | "missing-prerequisites";

const STATUS_COLORS: Record<NodeStatus, string> = {
  completed: "#888888",
  available: "#4ade80",
  locked: "#f87171",
  "missing-prerequisites": "#fde047",
};

const FLAG_COLORS: Record<Diagnostic["severity"], string> = {
  error: "#f87171",
  warning: "#fde047",
  info: "#60a5fa",
};

function computeNodeStatus(
  nodeId: string,
  completedNodeIds: Set<string>,
  apiEdges: {
    from_node_id: string;
    to_node_id: string;
    condition_type: string;
  }[],
): NodeStatus {
  if (completedNodeIds.has(nodeId)) {
    return "completed";
  }

  const incomingEdges = apiEdges.filter((e) => e.to_node_id === nodeId);

  if (incomingEdges.length === 0) {
    return "available";
  }

  const hardRequirements = incomingEdges.filter(
    (e) => e.condition_type === "hard_requirement",
  );
  const oneOfManyOptions = incomingEdges.filter(
    (e) => e.condition_type === "one_of_many",
  );

  const allHardRequirementsMet = hardRequirements.every((e) =>
    completedNodeIds.has(e.from_node_id),
  );

  const oneOfManyMet =
    oneOfManyOptions.length === 0 ||
    oneOfManyOptions.some((e) => completedNodeIds.has(e.from_node_id));

  if (allHardRequirementsMet && oneOfManyMet) {
    return "available";
  }

  return "missing-prerequisites";
}

function toFlowNode(n: ApiNode): Node<NodeData> {
  return {
    id: n.id,
    type: "questNode",
    position: { x: n.position_x, y: n.position_y },
    // Nodes are deleted through the property panel (which confirms and calls the API),
    // never by keyboard, so the canvas can never drift out of sync with the database.
    deletable: false,
    data: {
      label: n.label,
      nodeType: n.node_type,
      kind: n.kind,
      description: n.description,
    },
  };
}

const nodeTypes = { questNode: QuestNode };

const railButtonStyle: React.CSSProperties = {
  background: "var(--ink-raised)",
  color: "var(--parchment)",
  border: "none",
  borderRadius: 2,
  padding: "9px 12px",
  textAlign: "left",
  fontSize: 14,
};

const railLabelStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 4,
  fontSize: 13,
  color: "var(--parchment-dim)",
};

const railSelectStyle: React.CSSProperties = {
  background: "var(--ink-raised)",
  color: "var(--parchment)",
  border: "1px solid var(--ink-raised)",
  borderRadius: 2,
  padding: "7px 8px",
  fontFamily: "var(--font-ui)",
  fontSize: 14,
};

function App() {
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<NodeData>([]);
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState<
    Record<string, unknown>
  >([]);
  const [nodeDetails, setNodeDetails] = useState<Record<string, ApiNode>>({});
  const [rawEdges, setRawEdges] = useState<ApiEdge[]>([]);
  const [playtestMode, setPlaytestMode] = useState(false);
  const [completedNodeIds, setCompletedNodeIds] = useState<Set<string>>(
    new Set(),
  );
  const [validationReport, setValidationReport] =
    useState<ValidationReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedQuestlineId, setSelectedQuestlineId] = useState<string | null>(
    null,
  );
  const [diagnostics, setDiagnostics] = useState<Diagnostic[] | null>(null);
  const [activeDiagnostic, setActiveDiagnostic] = useState<number | null>(null);
  const [deadlockReport, setDeadlockReport] = useState<DeadlockReport | null>(
    null,
  );
  const [activeDeadlock, setActiveDeadlock] = useState<number | null>(null);
  const { user, token, logout } = useAuth();
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [newNodeKind, setNewNodeKind] = useState<NodeKind>("world_trigger");
  const [newEdgeRelation, setNewEdgeRelation] =
    useState<EdgeRelation>("requires");

  // Playtest, validation, and status logic only understand "requires" edges.
  const requiresEdges = useMemo(
    () => rawEdges.filter((e) => e.relation === "requires"),
    [rawEdges],
  );

  function showNotice(message: string) {
    setNotice(message);
    setTimeout(() => setNotice(null), 4000);
  }

  useEffect(() => {
    if (!token || !selectedQuestlineId) return;

    setCompletedNodeIds(new Set());
    setValidationReport(null);
    setDiagnostics(null);
    setActiveDiagnostic(null);
    setDeadlockReport(null);
    setActiveDeadlock(null);
    setHasUnsavedChanges(false);
    setEditingNodeId(null);

    Promise.all([
      fetchNodes(token, selectedQuestlineId),
      fetchEdges(token, selectedQuestlineId),
    ])
      .then(([apiNodes, apiEdges]) => {
        setFlowNodes(apiNodes.map(toFlowNode));
        setNodeDetails(Object.fromEntries(apiNodes.map((n) => [n.id, n])));
        setFlowEdges(apiEdges.map(toFlowEdge));
        setRawEdges(apiEdges);
      })
      .catch((err) => setError(err.message));
  }, [token, selectedQuestlineId]);

  useEffect(() => {
    if (!playtestMode) {
      // Leaving Playtest Mode clears the status colors.
      setFlowNodes((current) =>
        current.map((n) => (n.style ? { ...n, style: undefined } : n)),
      );
      return;
    }

    setFlowNodes((current) =>
      current.map((node) => {
        // Entities and arcs are not part of the requirement graph, so they get no status.
        if (node.data.kind === "entity" || node.data.kind === "arc")
          return node;

        const status = computeNodeStatus(
          node.id,
          completedNodeIds,
          requiresEdges,
        );
        return {
          ...node,
          style: {
            ...node.style,
            "--node-bg": STATUS_COLORS[status],
          } as React.CSSProperties,
        };
      }),
    );
  }, [
    playtestMode,
    completedNodeIds,
    requiresEdges,
    flowNodes.length,
    setFlowNodes,
  ]);

  function handleNodeClick(_event: React.MouseEvent, node: Node) {
    if (playtestMode) {
      setCompletedNodeIds((current) => {
        const updated = new Set(current);
        if (updated.has(node.id)) {
          updated.delete(node.id);
        } else {
          updated.add(node.id);
        }
        return updated;
      });
    } else {
      setEditingNodeId(node.id);
    }
  }

  function handleNodesChange(changes: NodeChange[]) {
    onNodesChange(changes);
    if (changes.some((c) => c.type === "position")) {
      setHasUnsavedChanges(true);
    }
  }

  async function handleSaveLayout() {
    if (!token || !selectedQuestlineId) return;

    const positions = flowNodes.map((node) => ({
      id: node.id,
      position_x: node.position.x,
      position_y: node.position.y,
    }));

    try {
      await saveNodePositions(token, selectedQuestlineId, positions);
      setHasUnsavedChanges(false);
      setSaveStatus("Saved!");
      setTimeout(() => setSaveStatus(null), 2000);
    } catch {
      setSaveStatus("Failed to save");
    }
  }

  async function handleAddNode() {
    if (!token || !selectedQuestlineId) return;
    try {
      const offset = (flowNodes.length % 6) * 30;
      const created = await createNode(
        token,
        selectedQuestlineId,
        `New ${KIND_META[newNodeKind].label.toLowerCase()}`,
        300 + offset,
        300 + offset,
        newNodeKind,
      );
      setFlowNodes((current) => [...current, toFlowNode(created)]);
      setNodeDetails((current) => ({ ...current, [created.id]: created }));
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Failed to add node");
    }
  }

  async function handleConnect(connection: Connection) {
    if (
      !token ||
      !selectedQuestlineId ||
      !connection.source ||
      !connection.target
    )
      return;

    try {
      const created = await createEdge(
        token,
        selectedQuestlineId,
        connection.source,
        connection.target,
        "hard_requirement",
        newEdgeRelation,
      );
      setFlowEdges((current) => [...current, toFlowEdge(created)]);
      setRawEdges((current) => [...current, created]);
    } catch (err) {
      // The server enforces the relation rules and explains what was wrong.
      showNotice(
        err instanceof Error ? err.message : "Failed to create connection",
      );
    }
  }

  async function handleEdgesDelete(deleted: Edge[]) {
    if (!token || !selectedQuestlineId) return;

    const ids = new Set(deleted.map((e) => e.id));
    setRawEdges((current) => current.filter((e) => !ids.has(e.id)));

    for (const edge of deleted) {
      try {
        await deleteEdge(token, selectedQuestlineId, edge.id);
      } catch (err) {
        console.error(err);
        showNotice(
          "Could not delete a connection on the server. Refresh to resync.",
        );
      }
    }
  }

  async function handleSaveNode(updates: {
    label: string;
    node_type: string;
    description: string;
    properties: Record<string, unknown>;
  }) {
    if (!token || !selectedQuestlineId || !editingNodeId) return;
    try {
      const saved = await updateNode(
        token,
        selectedQuestlineId,
        editingNodeId,
        updates,
      );
      setNodeDetails((current) => ({ ...current, [saved.id]: saved }));
      setFlowNodes((current) =>
        current.map((n) =>
          n.id === saved.id
            ? {
                ...n,
                data: {
                  ...n.data,
                  label: saved.label,
                  nodeType: saved.node_type,
                  description: saved.description,
                },
              }
            : n,
        ),
      );
      setEditingNodeId(null);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Failed to save node");
    }
  }

  async function handleDeleteNode() {
    if (!token || !selectedQuestlineId || !editingNodeId) return;
    if (!confirm("Delete this node? Connected edges will also be removed."))
      return;

    const id = editingNodeId;
    try {
      await deleteNode(token, selectedQuestlineId, id);
      setFlowNodes((current) => current.filter((n) => n.id !== id));
      setFlowEdges((current) =>
        current.filter((e) => e.source !== id && e.target !== id),
      );
      setRawEdges((current) =>
        current.filter((e) => e.from_node_id !== id && e.to_node_id !== id),
      );
      setNodeDetails((current) => {
        const { [id]: _removed, ...rest } = current;
        return rest;
      });
      setEditingNodeId(null);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Failed to delete node");
    }
  }

  function applyFlags(
    flags: Map<string, Diagnostic["severity"]>,
    steps: Map<string, number> = new Map(),
  ) {
    setFlowNodes((current) =>
      current.map((n) => ({
        ...n,
        data: { ...n.data, flag: flags.get(n.id), step: steps.get(n.id) },
      })),
    );
  }

  async function handleAnalyze() {
    if (!token || !selectedQuestlineId) return;
    try {
      const report = await fetchAnalysis(token, selectedQuestlineId);
      setDiagnostics(report.diagnostics);
      setActiveDiagnostic(null);
      // Flag every node involved in any finding, at its worst severity.
      const worst = new Map<string, Diagnostic["severity"]>();
      const rank = { error: 0, warning: 1, info: 2 } as const;
      for (const d of report.diagnostics) {
        for (const id of d.nodeIds) {
          const prev = worst.get(id);
          if (!prev || rank[d.severity] < rank[prev]) worst.set(id, d.severity);
        }
      }
      applyFlags(worst);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Analysis failed");
    }
  }

  function handleSelectDiagnostic(index: number) {
    if (!diagnostics) return;
    setActiveDiagnostic(index);
    const d = diagnostics[index];
    applyFlags(new Map(d.nodeIds.map((id) => [id, d.severity])));
  }

  async function handleFindDeadlocks() {
    if (!token || !selectedQuestlineId) return;
    try {
      const report = await fetchDeadlocks(token, selectedQuestlineId);
      setDeadlockReport(report);
      setActiveDeadlock(null);
      applyFlags(new Map());
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Deadlock search failed");
    }
  }

  function handleSelectDeadlock(index: number) {
    if (!deadlockReport) return;
    setActiveDeadlock(index);
    const d = deadlockReport.deadlocks[index];

    const flags = new Map<string, Diagnostic["severity"]>();
    d.lostClueIds.forEach((id) => flags.set(id, "warning"));
    flags.set(d.goalId, "error");

    const steps = new Map<string, number>();
    d.sequence.forEach((step, i) => steps.set(step.id, i + 1));

    applyFlags(flags, steps);
  }

  function handleSelectSpof(index: number) {
    if (!deadlockReport) return;
    const s = deadlockReport.singlePointsOfFailure[index];
    const flags = new Map<string, Diagnostic["severity"]>();
    s.criticalNodeIds.forEach((id) => flags.set(id, "warning"));
    flags.set(s.deductionId, "info");
    applyFlags(flags);
  }

  function handleClearFlags() {
    setDiagnostics(null);
    setActiveDiagnostic(null);
    setDeadlockReport(null);
    setActiveDeadlock(null);
    applyFlags(new Map());
  }

  async function handleRunValidation() {
    if (!token || !selectedQuestlineId) return;
    try {
      const report = await runValidation(token, selectedQuestlineId);
      setValidationReport(report);
    } catch (err) {
      console.error(err);
    }
  }

  if (!user) {
    return <AuthForm />;
  }

  if (!selectedQuestlineId) {
    return <QuestlineList onSelect={setSelectedQuestlineId} />;
  }

  if (error) {
    return <div>Error loading graph: {error}</div>;
  }

  const editingNode = editingNodeId ? nodeDetails[editingNodeId] : undefined;

  return (
    <div style={{ display: "flex", height: "100vh", width: "100vw" }}>
      <aside
        style={{
          width: 240,
          background: "var(--ink)",
          color: "var(--parchment)",
          padding: "20px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
          borderRight: "1px solid var(--ink-raised)",
          overflowY: "auto",
        }}
      >
        <h3
          style={{ color: "var(--parchment)", marginBottom: 8, fontSize: 16 }}
        >
          Pathweaver
        </h3>

        <label
          style={{
            fontSize: 14,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <input
            type="checkbox"
            checked={playtestMode}
            onChange={(e) => setPlaytestMode(e.target.checked)}
          />
          Playtest Mode
        </label>
        {playtestMode && (
          <button
            style={railButtonStyle}
            onClick={() => setCompletedNodeIds(new Set())}
          >
            Reset Playtest
          </button>
        )}

        <hr style={{ borderColor: "var(--ink-raised)", width: "100%" }} />

        <label style={railLabelStyle}>
          New node kind
          <select
            value={newNodeKind}
            onChange={(e) => setNewNodeKind(e.target.value as NodeKind)}
            style={railSelectStyle}
          >
            {NODE_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_META[k].label}
              </option>
            ))}
          </select>
        </label>
        <button style={railButtonStyle} onClick={handleAddNode}>
          + Add node
        </button>

        <label style={railLabelStyle}>
          New connection type
          <select
            value={newEdgeRelation}
            onChange={(e) => setNewEdgeRelation(e.target.value as EdgeRelation)}
            style={railSelectStyle}
          >
            {EDGE_RELATIONS.map((r) => (
              <option key={r} value={r}>
                {RELATION_META[r].name}
              </option>
            ))}
          </select>
        </label>
        <span style={{ fontSize: 12, color: "var(--parchment-dim)" }}>
          Drag from one node's handle to another. Select a connection and press
          Delete to remove it.
        </span>
        {notice && (
          <span style={{ fontSize: 12, color: "#E58A80" }}>{notice}</span>
        )}

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            marginTop: 4,
          }}
        >
          {EDGE_RELATIONS.map((r) => (
            <div
              key={r}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 12,
                color: "var(--parchment-dim)",
              }}
            >
              <span
                style={{
                  width: 22,
                  borderTop: `2px ${RELATION_META[r].lineStyle} ${RELATION_META[r].stroke}`,
                }}
              />
              {RELATION_META[r].name}
            </div>
          ))}
        </div>

        <hr style={{ borderColor: "var(--ink-raised)", width: "100%" }} />

        <button style={railButtonStyle} onClick={handleRunValidation}>
          Run validation
        </button>
        <button style={railButtonStyle} onClick={handleAnalyze}>
          Analyze story
        </button>
        <button style={railButtonStyle} onClick={handleFindDeadlocks}>
          Find deadlocks
        </button>
        <button
          style={{
            ...railButtonStyle,
            background: hasUnsavedChanges
              ? "var(--ember)"
              : "var(--ink-raised)",
          }}
          onClick={handleSaveLayout}
        >
          {hasUnsavedChanges ? "Save*" : "Save"}
        </button>
        {saveStatus && (
          <span style={{ fontSize: 12, color: "var(--threadgold)" }}>
            {saveStatus}
          </span>
        )}

        <hr style={{ borderColor: "var(--ink-raised)", width: "100%" }} />

        <button
          style={railButtonStyle}
          onClick={() =>
            window.open(
              `${API_ROOT}/questlines/${selectedQuestlineId}/export/json`,
              "_blank",
            )
          }
        >
          Export JSON
        </button>
        <button
          style={railButtonStyle}
          onClick={() =>
            window.open(
              `${API_ROOT}/questlines/${selectedQuestlineId}/export/xml`,
              "_blank",
            )
          }
        >
          Export XML
        </button>

        <div
          style={{
            marginTop: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {diagnostics && (
            <div style={{ fontSize: 12, color: "var(--parchment-dim)" }}>
              <strong
                style={{
                  color:
                    diagnostics.length === 0
                      ? "var(--verdigris)"
                      : "var(--parchment)",
                }}
              >
                {diagnostics.length === 0
                  ? "No findings"
                  : `${diagnostics.length} finding(s)`}
              </strong>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  marginTop: 6,
                  maxHeight: 220,
                  overflowY: "auto",
                }}
              >
                {diagnostics.map((d, i) => (
                  <button
                    key={`${d.code}-${i}`}
                    onClick={() => handleSelectDiagnostic(i)}
                    style={{
                      textAlign: "left",
                      background:
                        i === activeDiagnostic
                          ? "var(--ink-raised)"
                          : "transparent",
                      color: "var(--parchment)",
                      border: "none",
                      borderLeft: `3px solid ${FLAG_COLORS[d.severity]}`,
                      padding: "4px 8px",
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    {d.message}
                  </button>
                ))}
              </div>
              <button
                style={{ ...railButtonStyle, marginTop: 6 }}
                onClick={handleClearFlags}
              >
                Clear highlights
              </button>
            </div>
          )}

          {deadlockReport && (
            <div style={{ fontSize: 12, color: "var(--parchment-dim)" }}>
              <strong
                style={{
                  color:
                    deadlockReport.deadlocks.length === 0
                      ? "var(--verdigris)"
                      : "var(--parchment)",
                }}
              >
                {deadlockReport.deadlocks.length === 0
                  ? "No deadlocks found"
                  : `${deadlockReport.deadlocks.length} deadlock(s)`}
              </strong>
              <div>Explored {deadlockReport.statesExplored} states</div>
              {deadlockReport.truncated && (
                <div style={{ color: "#E0A93B" }}>
                  Search limit reached: results may be incomplete.
                </div>
              )}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  marginTop: 6,
                  maxHeight: 180,
                  overflowY: "auto",
                }}
              >
                {deadlockReport.deadlocks.map((d, i) => (
                  <button
                    key={`${d.goalId}-${i}`}
                    onClick={() => handleSelectDeadlock(i)}
                    style={{
                      textAlign: "left",
                      background:
                        i === activeDeadlock
                          ? "var(--ink-raised)"
                          : "transparent",
                      color: "var(--parchment)",
                      border: "none",
                      borderLeft: "3px solid #D9695F",
                      padding: "4px 8px",
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    {d.message}
                  </button>
                ))}
              </div>
              {deadlockReport.singlePointsOfFailure.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <strong style={{ color: "var(--parchment)" }}>
                    Single points of failure
                  </strong>
                  {deadlockReport.singlePointsOfFailure.map((s, i) => (
                    <button
                      key={s.deductionId}
                      onClick={() => handleSelectSpof(i)}
                      style={{
                        display: "block",
                        textAlign: "left",
                        background: "transparent",
                        color: "var(--parchment)",
                        border: "none",
                        borderLeft: "3px solid #E0A93B",
                        padding: "4px 8px",
                        fontSize: 12,
                        cursor: "pointer",
                        marginTop: 4,
                      }}
                    >
                      "{s.deductionLabel}" depends on:{" "}
                      {s.criticalNodeLabels.join(", ")}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {validationReport && (
            <div style={{ fontSize: 13, color: "var(--parchment-dim)" }}>
              <strong
                style={{
                  color: validationReport.isValid
                    ? "var(--verdigris)"
                    : "var(--danger)",
                }}
              >
                {validationReport.isValid ? "Valid" : "Issues found"}
              </strong>
              <div>Orphaned: {validationReport.orphanedNodes.length}</div>
              <div>Dead ends: {validationReport.deadEndNodes.length}</div>
              <div>Cycles: {validationReport.cycles.length}</div>
            </div>
          )}
          <button
            style={railButtonStyle}
            onClick={() => setSelectedQuestlineId(null)}
          >
            Back to campaigns
          </button>
          <button style={railButtonStyle} onClick={logout}>
            Log out
          </button>
        </div>
      </aside>

      <div style={{ flex: 1, position: "relative" }}>
        {editingNode && (
          <NodePropertyPanel
            key={editingNode.id}
            kind={editingNode.kind}
            initialLabel={editingNode.label}
            initialType={editingNode.node_type}
            initialDescription={editingNode.description}
            initialProperties={editingNode.properties}
            onSave={handleSaveNode}
            onDelete={handleDeleteNode}
            onClose={() => setEditingNodeId(null)}
          />
        )}
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          onNodesChange={handleNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={handleNodeClick}
          onConnect={handleConnect}
          onEdgesDelete={handleEdgesDelete}
          fitView
        >
          <Background color="var(--ink-raised)" gap={24} />
          <Controls />
        </ReactFlow>
      </div>
    </div>
  );
}

export default App;
