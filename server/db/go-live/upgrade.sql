-- The upgrade itself. It stays only if every check passes; otherwise it takes itself back.
DO $go$
DECLARE
  people int; marriages int; trees int; last_step text; place text; sample_trees int; sizes_before text; sizes_after text;
  after_people int; after_marriages int; copies int; lost int; missing int; still_cross int; tops int; twice int; inside_lost int;
  closed int; codes int; guards int; no_admin int;
BEGIN
  BEGIN place := current_setting('neon.branch_id', true); EXCEPTION WHEN OTHERS THEN place := NULL; END;
  IF place IS DISTINCT FROM 'PUT-BRANCH-ID-HERE' THEN RAISE EXCEPTION 'WRONG BRANCH, nothing was changed: %', place; END IF;
  IF EXISTS (SELECT 1 FROM migrations WHERE name LIKE '011%') THEN RAISE EXCEPTION 'ALREADY UPGRADED, nothing was changed'; END IF;
  SELECT count(*) INTO people FROM persons; SELECT count(*) INTO marriages FROM spouses;
  SELECT count(*) INTO trees FROM family_trees; SELECT max(name) INTO last_step FROM migrations;
  SELECT count(*) INTO sample_trees FROM family_trees t JOIN users u ON u.id = t.created_by WHERE u.email = 'admin@shajara.app';
  SELECT string_agg(n::text, ',' ORDER BY n DESC) INTO sizes_before FROM (SELECT (SELECT count(*) FROM persons p WHERE p.home_tree_id = t.id) n FROM family_trees t) x;
  CREATE TEMP TABLE was ON COMMIT DROP AS SELECT id, home_tree_id FROM persons;
  CREATE TEMP TABLE was_inside ON COMMIT DROP AS SELECT s.id FROM spouses s JOIN persons a ON a.id = s.person_a_id JOIN persons b ON b.id = s.person_b_id WHERE a.home_tree_id = b.home_tree_id;
  CREATE TEMP TABLE was_shown ON COMMIT DROP AS SELECT t.id AS tree_id, r.person_id FROM family_trees t
    CROSS JOIN LATERAL get_tree_person_ids_with_spouses(t.root_person_id, COALESCE(t.traversal_mode, 'descendants'), COALESCE(t.depth_limit, 20)) r WHERE t.root_person_id IS NOT NULL;

  EXECUTE $mig$
ALTER TABLE family_trees
  ADD COLUMN IF NOT EXISTS visibility VARCHAR(10) NOT NULL DEFAULT 'family'
    CHECK (visibility IN ('family', 'link')),
  ADD COLUMN IF NOT EXISTS family_code VARCHAR(8),
  ADD COLUMN IF NOT EXISTS code_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE family_trees ALTER COLUMN family_code
  SET DEFAULT lpad(((('x' || substr(md5(gen_random_uuid()::text), 1, 8))::bit(32)::bigint % 100000000))::text, 8, '0');
UPDATE family_trees SET family_code = DEFAULT WHERE family_code IS NULL;
ALTER TABLE family_trees ALTER COLUMN family_code SET NOT NULL;
ALTER TABLE persons ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_persons_tree_live ON persons(home_tree_id) WHERE deleted_at IS NULL;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS undone_at TIMESTAMPTZ;
ALTER TABLE persons DROP CONSTRAINT IF EXISTS persons_home_tree_id_fkey;
ALTER TABLE persons ADD CONSTRAINT persons_home_tree_id_fkey
  FOREIGN KEY (home_tree_id) REFERENCES family_trees(id) ON DELETE CASCADE;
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
  UPDATE persons c SET
      father_id = (SELECT f.id FROM in_tree f WHERE f.original_id = o.father_id AND f.tree_id = me.tree_id),
      mother_id = (SELECT m.id FROM in_tree m WHERE m.original_id = o.mother_id AND m.tree_id = me.tree_id)
    FROM in_tree me JOIN old_parents o ON o.id = me.original_id
    WHERE c.id = me.id AND (o.father_id IS NOT NULL OR o.mother_id IS NOT NULL);
  INSERT INTO spouses (person_a_id, person_b_id, marriage_date, divorce_date, marriage_order, status, created_by, created_at)
    SELECT a.id, b.id, s.marriage_date, s.divorce_date, s.marriage_order, s.status, s.created_by, s.created_at
    FROM old_spouses s
    JOIN in_tree a ON a.original_id = s.person_a_id
    JOIN in_tree b ON b.original_id = s.person_b_id AND b.tree_id = a.tree_id
    WHERE a.id <> s.person_a_id OR b.id <> s.person_b_id;
  DELETE FROM spouses s USING persons a, persons b
    WHERE s.id IN (SELECT id FROM old_spouses) AND a.id = s.person_a_id AND b.id = s.person_b_id
      AND a.home_tree_id IS DISTINCT FROM b.home_tree_id;
  UPDATE family_trees t SET root_person_id = (SELECT i.id FROM in_tree i WHERE i.original_id = t.root_person_id AND i.tree_id = t.id)
    WHERE t.root_person_id IS NOT NULL;
  UPDATE tree_members m SET linked_person_id = (SELECT i.id FROM in_tree i WHERE i.original_id = m.linked_person_id AND i.tree_id = m.family_tree_id)
    WHERE m.linked_person_id IS NOT NULL;
END $copies$;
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
INSERT INTO tree_members (user_id, family_tree_id, role)
  SELECT created_by, id, 'admin' FROM family_trees WHERE created_by IS NOT NULL
  ON CONFLICT DO NOTHING;
INSERT INTO tree_members (user_id, family_tree_id, role)
  SELECT u.id, t.id, 'admin' FROM family_trees t CROSS JOIN users u
  WHERE u.is_admin AND u.email <> 'admin@shajara.app'
    AND NOT EXISTS (
      SELECT 1 FROM tree_members m JOIN users o ON o.id = m.user_id
      WHERE m.family_tree_id = t.id AND m.role = 'admin' AND o.email <> 'admin@shajara.app')
  ON CONFLICT (user_id, family_tree_id) DO UPDATE SET role = 'admin';
UPDATE users SET is_admin = false;
$mig$;

  SELECT count(*) INTO after_people FROM persons; SELECT count(*) INTO after_marriages FROM spouses; SELECT count(*) INTO copies FROM person_copies;
  SELECT count(*) INTO lost FROM was w WHERE NOT EXISTS (SELECT 1 FROM persons p WHERE p.id = w.id AND p.home_tree_id IS NOT DISTINCT FROM w.home_tree_id);
  SELECT count(*) INTO inside_lost FROM was_inside w WHERE NOT EXISTS (SELECT 1 FROM spouses s WHERE s.id = w.id);
  SELECT count(*) INTO missing FROM was_shown w WHERE NOT EXISTS (SELECT 1 FROM persons p WHERE p.id = w.person_id AND p.home_tree_id = w.tree_id)
    AND NOT EXISTS (SELECT 1 FROM person_copies c WHERE c.original_id = w.person_id AND c.tree_id = w.tree_id);
  SELECT (SELECT count(*) FROM spouses s JOIN persons a ON a.id = s.person_a_id JOIN persons b ON b.id = s.person_b_id WHERE a.home_tree_id IS DISTINCT FROM b.home_tree_id)
    + (SELECT count(*) FROM persons c JOIN persons p ON p.id IN (c.father_id, c.mother_id) WHERE c.home_tree_id IS DISTINCT FROM p.home_tree_id) INTO still_cross;
  SELECT count(*) INTO twice FROM (SELECT 1 FROM spouses GROUP BY least(person_a_id, person_b_id), greatest(person_a_id, person_b_id) HAVING count(*) > 1) x;
  SELECT count(*) INTO tops FROM family_trees t JOIN persons p ON p.id = t.root_person_id WHERE p.home_tree_id IS DISTINCT FROM t.id;
  SELECT string_agg(n::text, ',' ORDER BY n DESC) INTO sizes_after FROM (SELECT (SELECT count(*) FROM persons p WHERE p.home_tree_id = t.id) n FROM family_trees t) x;
  SELECT count(*) FILTER (WHERE visibility = 'family'), count(*) FILTER (WHERE family_code ~ '^[0-9]{8}$') INTO closed, codes FROM family_trees;
  SELECT count(*) INTO guards FROM pg_trigger WHERE tgname IN ('persons_same_family', 'spouses_same_family');
  SELECT count(*) INTO no_admin FROM family_trees t WHERE NOT EXISTS (SELECT 1 FROM tree_members m WHERE m.family_tree_id = t.id AND m.role = 'admin');

  IF NOT (lost = 0 AND missing = 0 AND still_cross = 0 AND tops = 0 AND twice = 0 AND inside_lost = 0 AND people + copies = after_people AND no_admin = 0 AND closed = trees AND codes = trees AND guards = 2) THEN RAISE EXCEPTION 'UPGRADE STOPPED, nothing was changed | %', concat_ws(' | ', 'people ' || people || ' then ' || after_people || ' (' || copies || ' copies)', 'originals lost ' || lost,
    'shown today but missing after ' || missing, 'marriages ' || marriages || ' then ' || after_marriages || ', lost ' || inside_lost || ', twice ' || twice,
    'links left across trees ' || still_cross, 'trees ' || trees || ', closed ' || closed || ', with a code ' || codes || ', with no admin ' || no_admin || ', opening elsewhere ' || tops,
    'people per tree ' || sizes_before || ' then ' || sizes_after, 'sample account started ' || sample_trees, 'last upgrade ' || left(last_step, 3), 'branch ' || coalesce(nullif(place, ''), 'not shown')); END IF;
  INSERT INTO migrations (name) VALUES ('011_private_families.sql');
END $go$;

SELECT 'UPGRADE DONE' AS result, (SELECT count(*) FROM persons) AS people, (SELECT count(*) FROM spouses) AS marriages,
  (SELECT count(*) FROM family_trees) AS trees, (SELECT count(*) FROM person_copies) AS copies;
