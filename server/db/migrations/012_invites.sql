-- Migration 012: an invite link that lets someone edit one tree with their own login
-- It only adds. The version before it runs on this database unchanged, and treats an editor as a relative who looks.

-- 'editor' changes people and marriages. 'admin' also decides who opens and edits the tree.
ALTER TYPE member_role_enum ADD VALUE IF NOT EXISTS 'editor';

-- An account made by an invite edits the trees it is invited to, and doesn't start new ones. The sign-up code decides who does.
ALTER TABLE users ADD COLUMN IF NOT EXISTS can_start_trees BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS tree_invites (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  family_tree_id UUID NOT NULL REFERENCES family_trees(id) ON DELETE CASCADE,
  label VARCHAR(60) NOT NULL,             -- who it was meant for, in the admin's words
  token_hash CHAR(64) NOT NULL UNIQUE,    -- the link itself is never stored
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  withdrawn_at TIMESTAMPTZ,
  used_at TIMESTAMPTZ,
  used_by UUID REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_invites_tree ON tree_invites(family_tree_id);
