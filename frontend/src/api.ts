import type { NodeKind, EdgeRelation } from "./domain";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:3001/api";

export interface ApiNode {
  id: string;
  label: string;
  kind: NodeKind;
  node_type: string;
  description: string;
  properties: Record<string, unknown>;
  position_x: number;
  position_y: number;
  created_at: string;
  updated_at: string;
}

export interface ApiEdge {
  id: string;
  from_node_id: string;
  to_node_id: string;
  condition_type: string;
  relation: EdgeRelation;
}
export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthResponse {
  user: AuthUser;
  token: string;
}
export interface Questline {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function readError(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const data = await response.json();
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export async function fetchQuestlines(token: string): Promise<Questline[]> {
  const response = await fetch(`${API_BASE_URL}/questlines`, {
    headers: authHeaders(token),
  });
  if (!response.ok) throw new Error("Failed to fetch questlines");
  return response.json();
}

export async function createQuestline(
  token: string,
  name: string,
): Promise<Questline> {
  const response = await fetch(`${API_BASE_URL}/questlines`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!response.ok) throw new Error("Failed to create questline");
  return response.json();
}

export async function deleteQuestline(
  token: string,
  questlineId: string,
): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/questlines/${questlineId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!response.ok) throw new Error("Failed to delete questline");
}

export async function registerUser(
  email: string,
  password: string,
): Promise<AuthResponse> {
  const response = await fetch(`${API_BASE_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Registration failed");
  return data;
}

export async function loginUser(
  email: string,
  password: string,
): Promise<AuthResponse> {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Login failed");
  return data;
}

export async function fetchNodes(
  token: string,
  questlineId: string,
): Promise<ApiNode[]> {
  const response = await fetch(
    `${API_BASE_URL}/questlines/${questlineId}/nodes`,
    { headers: authHeaders(token) },
  );
  if (!response.ok) {
    throw new Error(`Failed to fetch nodes: ${response.status}`);
  }
  return response.json();
}

export async function fetchEdges(
  token: string,
  questlineId: string,
): Promise<ApiEdge[]> {
  const response = await fetch(
    `${API_BASE_URL}/questlines/${questlineId}/edges`,
    { headers: authHeaders(token) },
  );
  if (!response.ok) {
    throw new Error(`Failed to fetch edges: ${response.status}`);
  }
  return response.json();
}

export interface ValidationReport {
  totalNodes: number;
  totalEdges: number;
  orphanedNodes: { id: string; label: string }[];
  deadEndNodes: { id: string; label: string }[];
  cycles: { id: string; label: string }[][];
  isValid: boolean;
}

export async function runValidation(
  token: string,
  questlineId: string,
): Promise<ValidationReport> {
  const response = await fetch(
    `${API_BASE_URL}/questlines/${questlineId}/validate`,
    { headers: authHeaders(token) },
  );
  if (!response.ok) {
    throw new Error(`Failed to run validation: ${response.status}`);
  }
  return response.json();
}

export async function saveNodePositions(
  token: string,
  questlineId: string,
  positions: { id: string; position_x: number; position_y: number }[],
): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/questlines/${questlineId}/nodes/positions`,
    {
      method: "PUT",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ positions }),
    },
  );
  if (!response.ok) {
    throw new Error("Failed to save layout");
  }
}
export async function createNode(
  token: string,
  questlineId: string,
  label: string,
  positionX: number,
  positionY: number,
  kind: NodeKind = "world_trigger",
): Promise<ApiNode> {
  const response = await fetch(
    `${API_BASE_URL}/questlines/${questlineId}/nodes`,
    {
      method: "POST",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        label,
        position_x: positionX,
        position_y: positionY,
        kind,
      }),
    },
  );
  if (!response.ok)
    throw new Error(await readError(response, "Failed to create node"));
  return response.json();
}

export async function updateNode(
  token: string,
  questlineId: string,
  nodeId: string,
  updates: {
    label?: string;
    node_type?: string;
    description?: string;
    properties?: Record<string, unknown>;
  },
): Promise<ApiNode> {
  const response = await fetch(
    `${API_BASE_URL}/questlines/${questlineId}/nodes/${nodeId}`,
    {
      method: "PATCH",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    },
  );
  if (!response.ok)
    throw new Error(await readError(response, "Failed to update node"));
  return response.json();
}

export async function deleteNode(
  token: string,
  questlineId: string,
  nodeId: string,
): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/questlines/${questlineId}/nodes/${nodeId}`,
    {
      method: "DELETE",
      headers: authHeaders(token),
    },
  );
  if (!response.ok) throw new Error("Failed to delete node");
}

export async function createEdge(
  token: string,
  questlineId: string,
  fromNodeId: string,
  toNodeId: string,
  conditionType: string,
  relation: EdgeRelation = "requires",
): Promise<ApiEdge> {
  const response = await fetch(
    `${API_BASE_URL}/questlines/${questlineId}/edges`,
    {
      method: "POST",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        from_node_id: fromNodeId,
        to_node_id: toNodeId,
        condition_type: conditionType,
        relation,
      }),
    },
  );
  if (!response.ok)
    throw new Error(await readError(response, "Failed to create edge"));
  return response.json();
}

export async function deleteEdge(
  token: string,
  questlineId: string,
  edgeId: string,
): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/questlines/${questlineId}/edges/${edgeId}`,
    {
      method: "DELETE",
      headers: authHeaders(token),
    },
  );
  if (!response.ok) throw new Error("Failed to delete edge");
}
export async function importQuestline(
  token: string,
  name: string,
  nodes: unknown[],
  relations: unknown[] = [],
): Promise<{
  questlineId: string;
  nodesImported: number;
  edgesImported: number;
}> {
  const response = await fetch(`${API_BASE_URL}/questlines/import`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ name, nodes, relations }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Import failed");
  return data;
}
export interface Diagnostic {
  code: string;
  severity: "error" | "warning" | "info";
  message: string;
  nodeIds: string[];
}

export interface AnalysisReport {
  diagnostics: Diagnostic[];
  summary: { errors: number; warnings: number; infos: number };
}

export async function fetchAnalysis(
  token: string,
  questlineId: string,
): Promise<AnalysisReport> {
  const response = await fetch(
    `${API_BASE_URL}/questlines/${questlineId}/analyze`,
    {
      headers: authHeaders(token),
    },
  );
  if (!response.ok) throw new Error("Failed to analyze questline");
  return response.json();
}
export interface DeadlockReport {
  deadlocks: {
    goalId: string;
    goalLabel: string;
    goalKind: "world_trigger" | "deduction";
    sequence: { id: string; label: string }[];
    culpritId: string;
    lostClueIds: string[];
    message: string;
  }[];
  singlePointsOfFailure: {
    deductionId: string;
    deductionLabel: string;
    criticalNodeIds: string[];
    criticalNodeLabels: string[];
  }[];
  statesExplored: number;
  truncated: boolean;
}

export async function fetchDeadlocks(
  token: string,
  questlineId: string,
): Promise<DeadlockReport> {
  const response = await fetch(
    `${API_BASE_URL}/questlines/${questlineId}/analyze/deadlocks`,
    { headers: authHeaders(token) },
  );
  if (!response.ok) throw new Error("Failed to search for deadlocks");
  return response.json();
}
