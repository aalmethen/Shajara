-- Migration 013 for Neon's SQL Editor: all of it, or none of it. Fill in the branch's ID first.
-- It only adds, and checks that nothing that was there has changed. The result is one line of counts.
-- On a copy it is a rehearsal; on the real database it is the step itself. It refuses to run twice.
DO $go$
DECLARE
  place text; before text; after text;
BEGIN
  BEGIN place := current_setting('neon.branch_id', true); EXCEPTION WHEN OTHERS THEN place := NULL; END;
  IF place IS DISTINCT FROM 'PUT-BRANCH-ID-HERE' THEN RAISE EXCEPTION 'WRONG BRANCH, nothing was changed: %', place; END IF;
  IF NOT EXISTS (SELECT 1 FROM migrations WHERE name = '012_invites.sql') THEN RAISE EXCEPTION 'NOT READY, nothing was changed'; END IF;
  IF EXISTS (SELECT 1 FROM migrations WHERE name LIKE '013%') THEN RAISE EXCEPTION 'ALREADY DONE, nothing was changed'; END IF;
  SELECT concat_ws('/', (SELECT count(*) FROM users), (SELECT count(*) FROM family_trees), (SELECT count(*) FROM persons), (SELECT count(*) FROM spouses),
    (SELECT md5(string_agg(concat_ws('/', m.id, m.user_id, m.family_tree_id, m.role), ',' ORDER BY m.id)) FROM tree_members m), (SELECT md5(string_agg(t::text, ',' ORDER BY t.id)) FROM family_trees t),
    (SELECT md5(string_agg(concat(u.id, u.email, u.password_hash, u.name), ',' ORDER BY u.id)) FROM users u)) INTO before;

  EXECUTE $mig$
-- Migration 013: signing in with a username, and inviting someone to run a tree
-- It only adds, and lets an account have no email. The version before it runs on this database unchanged,
-- except that it can't sign in the accounts without an email, and doesn't know that invited admins may not remove others.

-- An account has an email, a username, or both. A username has no @, so the two can't be mixed up.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(30)
  CHECK (length(username) >= 3 AND username ~ '^[A-Za-z][A-Za-z0-9]*([._-][A-Za-z0-9]+)*$');
CREATE UNIQUE INDEX IF NOT EXISTS users_username_key ON users (lower(username)); -- Salem and salem are one
ALTER TABLE users ADD CONSTRAINT users_can_sign_in CHECK (email IS NOT NULL OR username IS NOT NULL);

-- What an invite gives.
ALTER TABLE tree_invites ADD COLUMN IF NOT EXISTS role member_role_enum NOT NULL DEFAULT 'editor'
  CHECK (role IN ('admin', 'editor'));

-- Who came by an invite. An admin who didn't is a main admin: whoever started the tree, and every admin from before today.
-- Only main admins make admins and remove them.
ALTER TABLE tree_members ADD COLUMN IF NOT EXISTS invited BOOLEAN NOT NULL DEFAULT false;
$mig$;
  INSERT INTO migrations (name) VALUES ('013_usernames_and_owners.sql');

  SELECT concat_ws('/', (SELECT count(*) FROM users), (SELECT count(*) FROM family_trees), (SELECT count(*) FROM persons), (SELECT count(*) FROM spouses),
    (SELECT md5(string_agg(concat_ws('/', m.id, m.user_id, m.family_tree_id, m.role), ',' ORDER BY m.id)) FROM tree_members m), (SELECT md5(string_agg(t::text, ',' ORDER BY t.id)) FROM family_trees t),
    (SELECT md5(string_agg(concat(u.id, u.email, u.password_hash, u.name), ',' ORDER BY u.id)) FROM users u)) INTO after;
  IF before IS DISTINCT FROM after THEN RAISE EXCEPTION 'SOMETHING CHANGED, so it was taken back'; END IF;
  IF EXISTS (SELECT 1 FROM tree_members WHERE invited) OR EXISTS (SELECT 1 FROM tree_invites WHERE role <> 'editor') THEN RAISE EXCEPTION 'UNEXPECTED, so it was taken back'; END IF;
END $go$;
SELECT 'DONE' AS result, (SELECT count(*) FROM users) AS accounts, (SELECT count(*) FROM family_trees) AS trees,
  (SELECT count(*) FROM persons) AS people, (SELECT count(*) FROM spouses) AS marriages,
  (SELECT count(*) FROM tree_members WHERE role = 'admin') AS main_admins;
