import { Handle, Position, type NodeProps } from "reactflow";
import { FLAG_COLORS, KIND_META, type NodeData } from "./domain";

export function QuestNode({ data, selected }: NodeProps<NodeData>) {
  const meta = KIND_META[data.kind] ?? KIND_META.world_trigger;

  return (
    <div
      style={{
        position: "relative",
        background: "var(--node-bg, var(--parchment))",
        color: "var(--charcoal)",
        border: "1px solid #C9BFA6",
        borderLeft: `5px solid ${meta.accent}`,
        borderRadius: 3,
        padding: "8px 14px",
        fontFamily: "var(--font-ui)",
        fontSize: 14,
        minWidth: 150,
        textAlign: "left",
        boxShadow: selected
          ? "0 0 0 2px var(--ember)"
          : data.flag
            ? `0 0 0 3px ${FLAG_COLORS[data.flag]}`
            : "none",
        transition: "box-shadow var(--transition-fast)",
      }}
    >
      {data.step !== undefined && (
        <div
          style={{
            position: "absolute",
            top: -10,
            right: -10,
            width: 22,
            height: 22,
            borderRadius: "50%",
            background: "var(--ember)",
            color: "var(--parchment)",
            fontSize: 12,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {data.step}
        </div>
      )}
      <div>
        <span style={{ color: "#6B6255", marginRight: 6, fontSize: 12 }}>
          {meta.glyph}
        </span>
        {data.label}
      </div>
      <div style={{ fontSize: 11, color: "#6B6255", marginTop: 2 }}>
        {meta.label}
      </div>
      <Handle
        type="target"
        position={Position.Left}
        style={{ background: "var(--ember)", width: 8, height: 8 }}
      />
      <Handle
        type="source"
        position={Position.Right}
        style={{ background: "var(--ember)", width: 8, height: 8 }}
      />
    </div>
  );
}
