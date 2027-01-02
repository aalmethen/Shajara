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
