-- Takes migration 012 back. Only needed to remove it for good: the version before it runs fine with it in place.
-- Editors can then only look, and accounts made by an invite stay. The word 'editor' stays in the list of roles, unused.
BEGIN;
UPDATE tree_members SET role = 'viewer' WHERE role = 'editor';
DROP TABLE tree_invites;
ALTER TABLE users DROP COLUMN can_start_trees;
DELETE FROM migrations WHERE name = '012_invites.sql';
COMMIT;
