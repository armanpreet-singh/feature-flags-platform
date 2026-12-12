import assert from "node:assert/strict";

export const PENDING_INVITATION_ADMIN_INDEX_NAME =
  "invitation_org_status_created_id_idx";
export const PENDING_INVITATION_ADMIN_INDEX_REGCLASS =
  "auth." + PENDING_INVITATION_ADMIN_INDEX_NAME;

export const PENDING_INVITATION_ADMIN_INDEX_COLUMNS =
  '("organizationId", status, "createdAt" DESC, id DESC)';
export const PENDING_INVITATION_ADMIN_INDEX_COLUMN_NAMES = [
  "organizationId",
  "status",
  "createdAt",
  "id",
];
export const PENDING_INVITATION_ADMIN_INDEX_DESCENDING = [
  false,
  false,
  true,
  true,
];

// Validate the actual pg_index catalog representation rather than parsing
// pg_get_indexdef(), whose deparser formatting can vary between PostgreSQL
// versions and can omit important properties such as predicates or opclasses.
export const PENDING_INVITATION_ADMIN_INDEX_CATALOG_QUERY = `
  SELECT
    -- indisvalid: CREATE INDEX CONCURRENTLY completed successfully; the planner may use it.
    i.indisvalid,
    -- indisready: INSERT/UPDATE operations maintain the index.
    i.indisready,
    -- The bounded-list access path is a non-unique lookup index.
    i.indisunique,
    -- A predicate would turn this into a partial index and change its coverage.
    (i.indpred IS NULL) AS has_no_predicate,
    -- Expressions are not part of the expected plain-column access path.
    (i.indexprs IS NULL) AS has_no_expressions,
    -- INCLUDE columns increase indnatts beyond indnkeyatts; none are expected.
    (i.indnatts = i.indnkeyatts) AS has_no_included_columns,
    -- The four query columns must all be key attributes, not included payload columns.
    (i.indnkeyatts = 4) AS has_expected_key_column_count,
    -- The order and DESC flags below are validated against the real query.
    am.amname AS access_method,
    -- indkey preserves key-attribute order; compare it with the query's equality/order columns.
    ARRAY(
      SELECT attribute.attname::text
      FROM unnest(i.indkey::smallint[]) WITH ORDINALITY AS key(attnum, ordinal)
      LEFT JOIN pg_attribute AS attribute
        ON attribute.attrelid = i.indrelid AND attribute.attnum = key.attnum
      ORDER BY key.ordinal
    ) AS column_names,
    -- indoption bit 0 is INDOPTION_DESC; NULLS FIRST is not needed by this query.
    ARRAY(
      SELECT ((option_value::integer & 1) = 1)
      FROM unnest(i.indoption::smallint[]) WITH ORDINALITY AS options(option_value, ordinal)
      ORDER BY ordinal
    ) AS descending,
    -- Every indexed attribute must use its access method's default operator class.
    NOT EXISTS (
      SELECT 1
      FROM unnest(i.indclass::oid[]) AS classes(class_oid)
      JOIN pg_opclass AS opclass ON opclass.oid = class_oid
      WHERE opclass.opcdefault IS NOT TRUE OR opclass.opcmethod <> am.oid
    ) AS has_default_operator_classes
  FROM pg_index AS i
  JOIN pg_class AS index_class ON index_class.oid = i.indexrelid
  JOIN pg_am AS am ON am.oid = index_class.relam
  WHERE i.indexrelid = to_regclass($1)
`;

export function assertValidPendingInvitationAdminIndex(indexResult) {
  assert.equal(
    indexResult.rowCount,
    1,
    `Pending-invitation index ${PENDING_INVITATION_ADMIN_INDEX_REGCLASS} is missing.`,
  );
  const index = indexResult.rows[0];

  assert.equal(
    index.indisvalid,
    true,
    `Pending-invitation index ${PENDING_INVITATION_ADMIN_INDEX_REGCLASS} is invalid.`,
  );
  assert.equal(index.indisready, true, "Pending-invitation index is not ready.");
  assert.equal(index.indisunique, false, "Pending-invitation index must not be unique.");
  assert.equal(index.has_no_predicate, true, "Pending-invitation index must not be partial.");
  assert.equal(index.has_no_expressions, true, "Pending-invitation index must use plain columns.");
  assert.equal(index.has_no_included_columns, true, "Pending-invitation index must not have included columns.");
  assert.equal(index.access_method, "btree", "Pending-invitation index must use B-tree.");

  assert.deepEqual(
    index.column_names,
    PENDING_INVITATION_ADMIN_INDEX_COLUMN_NAMES,
    "Pending-invitation index columns must match the bounded newest-first query.",
  );
  assert.equal(index.has_expected_key_column_count, true, "Pending-invitation index must have exactly four key columns.");
  assert.deepEqual(
    index.descending,
    PENDING_INVITATION_ADMIN_INDEX_DESCENDING,
    "Pending-invitation index sort direction must match the bounded newest-first query.",
  );
  assert.equal(
    index.has_default_operator_classes,
    true,
    "Pending-invitation index must use the default B-tree operator classes.",
  );
}
