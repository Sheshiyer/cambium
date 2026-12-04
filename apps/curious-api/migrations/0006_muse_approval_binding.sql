-- An approval of a gate records the stored draft and gate it covered, as hashes
-- taken when the approval was given. A receipt must still match them.
ALTER TABLE approvals ADD COLUMN draft_id TEXT;
ALTER TABLE approvals ADD COLUMN draft_hash TEXT;
ALTER TABLE approvals ADD COLUMN gate_hash TEXT;

-- Drafts and gates are insert-only, so what Mage approved cannot change later.
CREATE TRIGGER drafts_no_update
BEFORE UPDATE ON drafts
BEGIN
  SELECT RAISE(ABORT, 'drafts are append-only');
END;

CREATE TRIGGER drafts_no_delete
BEFORE DELETE ON drafts
BEGIN
  SELECT RAISE(ABORT, 'drafts are append-only');
END;

CREATE TRIGGER gates_no_update
BEFORE UPDATE ON gates
BEGIN
  SELECT RAISE(ABORT, 'gates are append-only');
END;

CREATE TRIGGER gates_no_delete
BEFORE DELETE ON gates
BEGIN
  SELECT RAISE(ABORT, 'gates are append-only');
END;
