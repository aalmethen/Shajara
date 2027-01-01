# شجرة (Shajara)

A private family tree in Arabic. A relative opens the family's link on a phone, types the family
code once, picks their name, and sees how anyone in the tree is related to them.

## How it works for a family

- **Each family is separate.** A person, their parents and their spouses always belong to one tree. The database refuses a link between two trees.
- **A tree is closed by default.** It opens with an 8-digit family code, with no account needed. The tree's admin can change the code, which ends everyone's old access except the admins'.
- **The admin can open the link to anyone.** Outsiders then see people who have died (name and years) and living men (name only). Living women, children, and anyone living whose age isn't clear show as «بنت أحمد» or «ولد أحمد». The server removes the details, so they never reach an outsider's phone.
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

Older versions don't work with the new database, so do all of these together.

1. Replace the database password, and back the database up.
2. Restore the backup to a second database, run `npm run migrate` on it, and check it with the queries below.
3. Set `JWT_SECRET` and `SIGNUP_CODE` on the server. Everyone has to log in again.
4. Change each admin's password: `NEW_PASSWORD='...' npm run set-password -- someone@example.com`. The old sample password is refused.
5. Run `npm run migrate` on the real database, then deploy the server, then the site.
6. Send each family its new link and code from **مشاركة الشجرة**.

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

To go back, restore the backup and deploy the previous version.

## Where things are

| Path | What's there |
| --- | --- |
| `server/utils/privacy.js` | What an outsider may see |
| `server/middleware/treeAccess.js` | Who can open and edit a tree |
| `server/utils/changes.js` | Every edit, and undoing it |
| `client/src/lib/kinship.js` | «ولد عمك», and how it's worked out |
| `client/src/lib/arabic.js` | Name search |
| `client/src/pages/TreePage.jsx` | The tree's screens |

`TECHNICAL_SPECS.md` describes the February 2026 version.
