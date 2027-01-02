# شجرة (Shajara)

A private family tree in Arabic. A relative opens the family's link on a phone, types the family
code once, picks their name, and sees how anyone in the tree is related to them.

## How it works for a family

- **Each family is separate.** A person, their parents and their spouses always belong to one tree. The database refuses a link between two trees.
- **A tree is closed by default.** It opens with an 8-digit family code, with no account needed. The tree's admin can change the code, which ends everyone's old access except the admins' and editors'.
- **The admin can open the link to anyone.** Outsiders then see people who have died (name and years) and living men (name only). Living women, children, and anyone living whose age isn't clear show as «بنت أحمد» or «ولد أحمد». The server removes the details, so they never reach an outsider's phone.
- **An admin can invite someone to edit.** The link, made in **مشاركة الشجرة**, works once, for 7 days, and can be withdrawn. The person chooses a username, or gives an email, and their own password, then adds, edits and deletes people and marriages in that tree only. They can't see or change the family's code, open the tree to others, invite anyone, or import and export files. The same page lists who can edit, and removes them.
- **A main admin can invite another admin.** That is whoever started the tree, or an admin from before invites. An invited admin runs the tree too: code, link, who opens it, name, story, files and editors. They can't remove an admin, add one, or delete the tree. Only a main admin does the first two, and nobody removes themselves.
- **Every change can be undone** right after it's made. Deleting someone hides them and keeps the record.

## Run it on your computer

Needs Node 22 and PostgreSQL 16 (`docker compose up -d` starts one).

```bash
npm install
cat > server/.env <<'ENV'
NODE_ENV=development
DATABASE_URL=postgresql://shajara_user:shajara_pass@localhost:5432/shajara
JWT_SECRET=anything-while-developing
SIGNUP_CODE=try-it
ENV
npm run migrate
npm run dev     # http://localhost:5173
```

Open `/register`, use the sign-up code, and start a tree.

```bash
npm test                                                    # kinship, search and layout
TEST_DATABASE_URL=postgresql://.../an_empty_database npm test  # also the privacy and editing tests
```

Run `npm run migrate` on that empty database first. Never point the tests at a real one.

## Settings on the server

| Name | What it does |
| --- | --- |
| `DATABASE_URL` | The PostgreSQL address |
| `JWT_SECRET` | Random, 32 characters or more. The server won't start without it, or with the old example value |
| `SIGNUP_CODE` | What someone needs to open an account and start a tree. Leave it out to close sign-up |
| `CLIENT_ORIGINS` | Only if the site calls the API from another address: that address, or several with commas |

## Putting this release live

`render.yaml` describes one free Render service that runs the whole app: the API, and the built site next to it. Older versions don't work with the new database, so keep this order.

1. Copy the database (a Neon branch), and run `server/db/go-live/trial.sql` on the copy in Neon's SQL Editor. It checks the upgrade, shows counts only, and takes itself back. `upgrade.sql` beside it is the upgrade itself: it needs the branch's ID filled in, so it can't run on the wrong one.
2. In Render, **New > Blueprint**, pick this repository and the `first-release` branch, and give it the copy's connection string. Try everything there.
3. Replace the real database's password. That cuts off any older server still running.
4. Copy the database again as the way back, then run the upgrade on the real one.
5. Put the real connection string in the service's `DATABASE_URL`, and deploy.
6. Change each admin's password: `NEW_PASSWORD='...' npm run set-password -- someone@example.com`. The old sample password is refused.
7. Point the rewrite in `client/vercel.json` at the new service, then merge. Vercel deploys `main`. The service itself builds the `first-release` branch, and only when someone presses **Manual Deploy**.
8. Send each family its new link and code from **مشاركة الشجرة**, and delete the test copy.

Migration 011 closes every tree, gives each one a code, and removes the accounts that could open every family.

```sql
-- People no tree will show, because they never had a home tree
SELECT count(*) FROM persons WHERE home_tree_id IS NULL;
-- Marriages and parents that cross two trees: each tree gets its own copy of the relative it was sharing
SELECT count(*) FROM spouses s JOIN persons a ON a.id = s.person_a_id JOIN persons b ON b.id = s.person_b_id
 WHERE a.home_tree_id IS DISTINCT FROM b.home_tree_id;
SELECT count(*) FROM persons c JOIN persons p ON p.id IN (c.father_id, c.mother_id)
 WHERE c.home_tree_id IS DISTINCT FROM p.home_tree_id;
```

To go back before step 7, restore the real database from the copy made in step 4. The site on `main` hasn't changed yet.

## Putting the invites live (migration 012)

The new server needs the new database, and the new site needs the new server, so keep this order.

1. Run `server/db/go-live/invites.sql` on a Neon copy, with the copy's branch ID filled in, and check that it says `DONE`. Then run it on the real database with that branch's ID. It only adds, and the server that's live now keeps working with it.
2. Bring `first-release` up to this version and press **Manual Deploy** in Render. Wait for `/api/health`.
3. Merge to `main`. Vercel deploys by itself.

To go back: redeploy the previous version in Vercel, then in Render. The database can stay as it is, and editors can then only look. `invites-undo.sql` removes the addition too.

**Usernames and owners (migration 013)** go live the same way, with `owners.sql` in step 1. To go back, run `owners-before-rollback.sql` first: the version before lets any admin remove any other, so the file turns invited admins into editors, and ends open admin invites. They need a new invite afterwards. People with only a username can't sign in to the older version. `owners-undo.sql` removes the addition.

## Where things are

| Path | What's there |
| --- | --- |
| `server/utils/privacy.js` | What an outsider may see |
| `server/middleware/treeAccess.js` | Who can open and edit a tree |
| `server/routes/invites.js` | Inviting someone to edit, and what an invite can do |
| `server/utils/changes.js` | Every edit, and undoing it |
| `client/src/lib/kinship.js` | «ولد عمك», and how it's worked out |
| `client/src/lib/arabic.js` | Name search |
| `client/src/pages/TreePage.jsx` | The tree's screens |

`TECHNICAL_SPECS.md` describes the February 2026 version.
