-- Migration 011: private, fully separate families
--  * each tree is private to its family by default, opened with a family code
--  * a person, their parents and their spouses always belong to one tree
--  * deletes can be undone
--  * where two trees were linked, each tree keeps its own copy of the relative it needs

ALTER TABLE family_trees
  ADD COLUMN IF NOT EXISTS visibility VARCHAR(10) NOT NULL DEFAULT 'family'
    CHECK (visibility IN ('family', 'link')),
  ADD COLUMN IF NOT EXISTS family_code VARCHAR(8),
  ADD COLUMN IF NOT EXISTS code_version INTEGER NOT NULL DEFAULT 1;

-- Every existing tree gets its own random code.
ALTER TABLE family_trees ALTER COLUMN family_code
  SET DEFAULT lpad(((('x' || substr(md5(gen_random_uuid()::text), 1, 8))::bit(32)::bigint % 100000000))::text, 8, '0');
UPDATE family_trees SET family_code = DEFAULT WHERE family_code IS NULL;
ALTER TABLE family_trees ALTER COLUMN family_code SET NOT NULL;

ALTER TABLE persons ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_persons_tree_live ON persons(home_tree_id) WHERE deleted_at IS NULL;

ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS undone_at TIMESTAMPTZ;

-- Deleting a tree deletes its people too, instead of leaving their details behind.
ALTER TABLE persons DROP CONSTRAINT IF EXISTS persons_home_tree_id_fkey;
ALTER TABLE persons ADD CONSTRAINT persons_home_tree_id_fkey
  FOREIGN KEY (home_tree_id) REFERENCES family_trees(id) ON DELETE CASCADE;

-- Older trees could share people: a wife listed in her father's tree, her children in their father's.
-- Each tree gets its own copy of the relative it was borrowing, so nobody disappears from a page and
-- no family sees another. The originals stay as they are, and person_copies remembers who is whose copy.
CREATE TABLE IF NOT EXISTS person_copies (
  original_id UUID NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
  copy_id UUID NOT NULL UNIQUE REFERENCES persons(id) ON DELETE CASCADE,
  tree_id UUID NOT NULL REFERENCES family_trees(id) ON DELETE CASCADE,
  PRIMARY KEY (original_id, tree_id)
);

DO $copies$
DECLARE
  need RECORD;
  new_id UUID;
BEGIN
  FOR need IN
    SELECT p.id, c.home_tree_id AS tree_id FROM persons c JOIN persons p ON p.id IN (c.father_id, c.mother_id)
      WHERE c.home_tree_id IS NOT NULL AND p.home_tree_id IS DISTINCT FROM c.home_tree_id
    UNION
    SELECT b.id, a.home_tree_id FROM spouses s JOIN persons a ON a.id = s.person_a_id JOIN persons b ON b.id = s.person_b_id
      WHERE a.home_tree_id IS NOT NULL AND b.home_tree_id IS DISTINCT FROM a.home_tree_id
    UNION
    SELECT a.id, b.home_tree_id FROM spouses s JOIN persons a ON a.id = s.person_a_id JOIN persons b ON b.id = s.person_b_id
      WHERE b.home_tree_id IS NOT NULL AND a.home_tree_id IS DISTINCT FROM b.home_tree_id
  LOOP
    INSERT INTO persons (first_name, family_name, gender, birth_date, death_date, status, created_by, created_at, home_tree_id)
      SELECT first_name, family_name, gender, birth_date, death_date, status, created_by, created_at, need.tree_id
      FROM persons WHERE id = need.id
      RETURNING id INTO new_id;
    INSERT INTO person_copies (original_id, copy_id, tree_id) VALUES (need.id, new_id, need.tree_id);
  END LOOP;

  UPDATE persons c SET father_id = pc.copy_id FROM person_copies pc
    WHERE pc.original_id = c.father_id AND pc.tree_id = c.home_tree_id;
  UPDATE persons c SET mother_id = pc.copy_id FROM person_copies pc
    WHERE pc.original_id = c.mother_id AND pc.tree_id = c.home_tree_id;

  -- A marriage between two trees becomes one marriage in each.
  INSERT INTO spouses (person_a_id, person_b_id, marriage_date, divorce_date, marriage_order, status, created_by, created_at)
    SELECT pc.copy_id, s.person_b_id, s.marriage_date, s.divorce_date, s.marriage_order, s.status, s.created_by, s.created_at
    FROM spouses s JOIN persons a ON a.id = s.person_a_id JOIN persons b ON b.id = s.person_b_id
    JOIN person_copies pc ON pc.original_id = a.id AND pc.tree_id = b.home_tree_id
    WHERE a.home_tree_id IS NOT NULL AND a.home_tree_id <> b.home_tree_id;
  UPDATE spouses s SET person_b_id = pc.copy_id
    FROM persons a, person_copies pc
    WHERE a.id = s.person_a_id AND pc.original_id = s.person_b_id AND pc.tree_id = a.home_tree_id;
  UPDATE spouses s SET person_a_id = pc.copy_id
    FROM persons b, person_copies pc
    WHERE b.id = s.person_b_id AND pc.original_id = s.person_a_id AND pc.tree_id = b.home_tree_id;
END $copies$;

-- The database itself refuses a link between two families.
CREATE OR REPLACE FUNCTION check_parents_same_family() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM persons p
    WHERE p.id IN (NEW.father_id, NEW.mother_id)
      AND p.home_tree_id IS DISTINCT FROM NEW.home_tree_id
  ) THEN
    RAISE EXCEPTION 'parent belongs to another family' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS persons_same_family ON persons;
CREATE TRIGGER persons_same_family
  BEFORE INSERT OR UPDATE OF father_id, mother_id, home_tree_id ON persons
  FOR EACH ROW EXECUTE FUNCTION check_parents_same_family();

CREATE OR REPLACE FUNCTION check_spouses_same_family() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT home_tree_id FROM persons WHERE id = NEW.person_a_id)
     IS DISTINCT FROM (SELECT home_tree_id FROM persons WHERE id = NEW.person_b_id) THEN
    RAISE EXCEPTION 'spouse belongs to another family' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS spouses_same_family ON spouses;
CREATE TRIGGER spouses_same_family
  BEFORE INSERT OR UPDATE OF person_a_id, person_b_id ON spouses
  FOR EACH ROW EXECUTE FUNCTION check_spouses_same_family();

-- No account opens every family any more. Whoever started a tree stays its admin.
INSERT INTO tree_members (user_id, family_tree_id, role)
  SELECT created_by, id, 'admin' FROM family_trees WHERE created_by IS NOT NULL
  ON CONFLICT DO NOTHING;
-- A tree that only the published sample account manages goes to the accounts that open every tree today,
-- so closing that account locks nobody out.
INSERT INTO tree_members (user_id, family_tree_id, role)
  SELECT u.id, t.id, 'admin' FROM family_trees t CROSS JOIN users u
  WHERE u.is_admin AND u.email <> 'admin@shajara.app'
    AND NOT EXISTS (
      SELECT 1 FROM tree_members m JOIN users o ON o.id = m.user_id
      WHERE m.family_tree_id = t.id AND m.role = 'admin' AND o.email <> 'admin@shajara.app')
  ON CONFLICT (user_id, family_tree_id) DO UPDATE SET role = 'admin';
UPDATE users SET is_admin = false;
