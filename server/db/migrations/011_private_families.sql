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
-- Each tree gets its own copy of everyone it shows today who belongs to another tree, so nobody
-- disappears from a page and no family opens another. The originals and every link inside one tree stay
-- as they are. Notes and photos stay with the original. person_copies remembers who is whose copy.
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
  -- Who stands for whom in each tree: a person of the tree is themselves, anyone else gets a copy.
  CREATE TEMP TABLE in_tree (original_id UUID, tree_id UUID, id UUID, PRIMARY KEY (original_id, tree_id)) ON COMMIT DROP;
  CREATE TEMP TABLE old_parents ON COMMIT DROP AS SELECT id, father_id, mother_id FROM persons;
  CREATE TEMP TABLE old_spouses ON COMMIT DROP AS SELECT * FROM spouses;
  INSERT INTO in_tree SELECT id, home_tree_id, id FROM persons WHERE home_tree_id IS NOT NULL;

  FOR need IN
    WITH shown AS (
      SELECT original_id AS id, tree_id FROM in_tree
      UNION
      SELECT r.person_id, t.id FROM family_trees t
        CROSS JOIN LATERAL get_tree_person_ids_with_spouses(t.root_person_id, COALESCE(t.traversal_mode, 'descendants'), COALESCE(t.depth_limit, 20)) r
        WHERE t.root_person_id IS NOT NULL
    ), family AS (
      SELECT id, tree_id FROM shown
      UNION SELECT p.father_id, s.tree_id FROM shown s JOIN persons p ON p.id = s.id WHERE p.father_id IS NOT NULL AND p.home_tree_id = s.tree_id
      UNION SELECT p.mother_id, s.tree_id FROM shown s JOIN persons p ON p.id = s.id WHERE p.mother_id IS NOT NULL AND p.home_tree_id = s.tree_id
      UNION SELECT m.person_b_id, p.home_tree_id FROM spouses m JOIN persons p ON p.id = m.person_a_id WHERE p.home_tree_id IS NOT NULL
      UNION SELECT m.person_a_id, p.home_tree_id FROM spouses m JOIN persons p ON p.id = m.person_b_id WHERE p.home_tree_id IS NOT NULL
    )
    SELECT f.id, f.tree_id FROM family f JOIN persons p ON p.id = f.id
      WHERE p.home_tree_id IS DISTINCT FROM f.tree_id
  LOOP
    INSERT INTO persons (first_name, family_name, gender, birth_date, death_date, status, created_by, created_at, home_tree_id)
      SELECT first_name, family_name, gender, birth_date, death_date, status, created_by, created_at, need.tree_id
      FROM persons WHERE id = need.id
      RETURNING id INTO new_id;
    INSERT INTO person_copies (original_id, copy_id, tree_id) VALUES (need.id, new_id, need.tree_id);
    INSERT INTO in_tree VALUES (need.id, need.tree_id, new_id);
  END LOOP;

  -- Parents: everyone's father and mother become the ones standing in the same tree.
  UPDATE persons c SET
      father_id = (SELECT f.id FROM in_tree f WHERE f.original_id = o.father_id AND f.tree_id = me.tree_id),
      mother_id = (SELECT m.id FROM in_tree m WHERE m.original_id = o.mother_id AND m.tree_id = me.tree_id)
    FROM in_tree me JOIN old_parents o ON o.id = me.original_id
    WHERE c.id = me.id AND (o.father_id IS NOT NULL OR o.mother_id IS NOT NULL);

  -- Marriages: one in each tree where both are present. The ones inside a single tree are left alone.
  INSERT INTO spouses (person_a_id, person_b_id, marriage_date, divorce_date, marriage_order, status, created_by, created_at)
    SELECT a.id, b.id, s.marriage_date, s.divorce_date, s.marriage_order, s.status, s.created_by, s.created_at
    FROM old_spouses s
    JOIN in_tree a ON a.original_id = s.person_a_id
    JOIN in_tree b ON b.original_id = s.person_b_id AND b.tree_id = a.tree_id
    WHERE a.id <> s.person_a_id OR b.id <> s.person_b_id;
  DELETE FROM spouses s USING persons a, persons b
    WHERE s.id IN (SELECT id FROM old_spouses) AND a.id = s.person_a_id AND b.id = s.person_b_id
      AND a.home_tree_id IS DISTINCT FROM b.home_tree_id;

  -- The person a tree opens on, and the person a member is, also have to stand in that tree.
  UPDATE family_trees t SET root_person_id = (SELECT i.id FROM in_tree i WHERE i.original_id = t.root_person_id AND i.tree_id = t.id)
    WHERE t.root_person_id IS NOT NULL;
  UPDATE tree_members m SET linked_person_id = (SELECT i.id FROM in_tree i WHERE i.original_id = m.linked_person_id AND i.tree_id = m.family_tree_id)
    WHERE m.linked_person_id IS NOT NULL;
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
