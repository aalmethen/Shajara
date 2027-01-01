-- Migration 011: private, fully separate families
--  * each tree is private to its family by default, opened with a family code
--  * a person, their parents and their spouses always belong to one tree
--  * deletes can be undone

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
UPDATE users SET is_admin = false;
