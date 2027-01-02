-- Takes migration 013 back, after the version before it is live again. Invited admins become editors.
-- An account with only a username gets a stand-in email, username@no-email.invalid, and signs in with that.
BEGIN;
UPDATE tree_members SET role = 'editor' WHERE role = 'admin' AND invited;
UPDATE tree_invites SET withdrawn_at = NOW() WHERE role = 'admin' AND used_at IS NULL AND withdrawn_at IS NULL;
ALTER TABLE users DROP CONSTRAINT users_can_sign_in;
UPDATE users SET email = lower(username) || '@no-email.invalid' WHERE email IS NULL;
ALTER TABLE users ALTER COLUMN email SET NOT NULL, DROP COLUMN username;
ALTER TABLE tree_invites DROP COLUMN role;
ALTER TABLE tree_members DROP COLUMN invited;
DELETE FROM migrations WHERE name = '013_usernames_and_owners.sql';
COMMIT;
