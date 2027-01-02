-- Migration 012 for Neon's SQL Editor: all of it, or none of it. Fill in the branch's ID first.
-- It only adds, and checks that nothing that was there has changed. The result is one line of counts.
-- On a copy it is a rehearsal; on the real database it is the step itself. It refuses to run twice.
DO $go$
DECLARE
  place text; before text; after text;
BEGIN
  BEGIN place := current_setting('neon.branch_id', true); EXCEPTION WHEN OTHERS THEN place := NULL; END;
  IF place IS DISTINCT FROM 'PUT-BRANCH-ID-HERE' THEN RAISE EXCEPTION 'WRONG BRANCH, nothing was changed: %', place; END IF;
  IF NOT EXISTS (SELECT 1 FROM migrations WHERE name = '011_private_families.sql') THEN RAISE EXCEPTION 'NOT READY, nothing was changed'; END IF;
  IF EXISTS (SELECT 1 FROM migrations WHERE name LIKE '012%') THEN RAISE EXCEPTION 'ALREADY DONE, nothing was changed'; END IF;
  SELECT concat_ws('/', (SELECT count(*) FROM users), (SELECT count(*) FROM family_trees), (SELECT count(*) FROM persons), (SELECT count(*) FROM spouses),
    (SELECT md5(string_agg(m::text, ',' ORDER BY m.id)) FROM tree_members m), (SELECT md5(string_agg(t::text, ',' ORDER BY t.id)) FROM family_trees t),
    (SELECT md5(string_agg(concat(u.id, u.email, u.password_hash, u.name), ',' ORDER BY u.id)) FROM users u)) INTO before;

  EXECUTE $mig$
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
$mig$;
  INSERT INTO migrations (name) VALUES ('012_invites.sql');

  SELECT concat_ws('/', (SELECT count(*) FROM users), (SELECT count(*) FROM family_trees), (SELECT count(*) FROM persons), (SELECT count(*) FROM spouses),
    (SELECT md5(string_agg(m::text, ',' ORDER BY m.id)) FROM tree_members m), (SELECT md5(string_agg(t::text, ',' ORDER BY t.id)) FROM family_trees t),
    (SELECT md5(string_agg(concat(u.id, u.email, u.password_hash, u.name), ',' ORDER BY u.id)) FROM users u)) INTO after;
  IF before IS DISTINCT FROM after THEN RAISE EXCEPTION 'SOMETHING CHANGED, so it was taken back'; END IF;
  IF EXISTS (SELECT 1 FROM users WHERE NOT can_start_trees) OR EXISTS (SELECT 1 FROM tree_invites) THEN RAISE EXCEPTION 'UNEXPECTED, so it was taken back'; END IF;
END $go$;
SELECT 'DONE' AS result, (SELECT count(*) FROM users) AS accounts, (SELECT count(*) FROM family_trees) AS trees,
  (SELECT count(*) FROM persons) AS people, (SELECT count(*) FROM spouses) AS marriages;
