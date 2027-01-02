-- Run before putting the version without owners back. It lets any admin remove any other, so nobody invited stays one.
-- The main admins keep their trees. Invited admins can edit, and can be invited again later.
UPDATE tree_members SET role = 'editor' WHERE role = 'admin' AND invited;
UPDATE tree_invites SET withdrawn_at = NOW() WHERE role = 'admin' AND used_at IS NULL AND withdrawn_at IS NULL;
