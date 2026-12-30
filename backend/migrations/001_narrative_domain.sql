BEGIN;

ALTER TABLE nodes
  ADD COLUMN IF NOT EXISTS kind VARCHAR(30) NOT NULL DEFAULT 'world_trigger'
    CHECK (kind IN ('world_trigger', 'clue', 'deduction', 'entity', 'arc')),
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';

ALTER TABLE edges
  ADD COLUMN IF NOT EXISTS relation VARCHAR(30) NOT NULL DEFAULT 'requires'
    CHECK (relation IN ('requires', 'despawns', 'alters', 'references', 'belongs_to'));

CREATE INDEX IF NOT EXISTS idx_nodes_questline ON nodes (questline_id);
CREATE INDEX IF NOT EXISTS idx_edges_questline ON edges (questline_id);

COMMIT;