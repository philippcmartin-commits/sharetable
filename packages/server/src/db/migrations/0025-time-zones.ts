/** In which zone a copy shows its times (decision 035). */
export const timeZones = /* sql */ `
-- What somebody chose for a field whose source names no zone: 'source' for that of the base of the source, or a zone. NULL: nobody was asked, or nobody has answered.
ALTER TABLE sync_fields ADD COLUMN time_zone TEXT;

-- Until now such a copy took the zone of its own base, and its times looked shifted. It gets the one of its source, also while its sync rests, and through several copies.
CREATE TEMP TABLE zones_of_copies AS
WITH RECURSIVE up (field_id, at_id, base_id, depth) AS (
  SELECT sf.field_id, sf.source_field_id, s.source_base_id, 1 FROM sync_fields sf JOIN syncs s ON s.id = sf.sync_id JOIN fields f ON f.id = sf.field_id
    WHERE f.type = 'dateTime' AND json_extract(f.options, '$.timeZone') IS NULL
  UNION ALL
  SELECT up.field_id, sf.source_field_id, s.source_base_id, up.depth + 1 FROM up JOIN fields f ON f.id = up.at_id JOIN sync_fields sf ON sf.field_id = up.at_id JOIN syncs s ON s.id = sf.sync_id
    WHERE up.depth < 100 AND f.type = 'dateTime' AND json_extract(f.options, '$.timeZone') IS NULL
)
SELECT up.field_id, coalesce(CASE WHEN f.type = 'dateTime' THEN json_extract(f.options, '$.timeZone') END, b.time_zone) AS zone, max(up.depth) AS depth
  FROM up LEFT JOIN fields f ON f.id = up.at_id LEFT JOIN bases b ON b.id = up.base_id GROUP BY up.field_id;
UPDATE fields SET options = json_set(options, '$.timeZone', (SELECT zone FROM zones_of_copies WHERE field_id = fields.id))
  WHERE id IN (SELECT field_id FROM zones_of_copies WHERE zone IS NOT NULL);
-- Formulas that read such a time as the name of a linked record have to be worked out again.
UPDATE tables SET unsettled = 1 WHERE deleted_at IS NULL AND id IN (SELECT l.table_id FROM fields l JOIN tables t ON t.id = json_extract(l.options, '$.tableId')
  WHERE l.type = 'link' AND l.deleted_at IS NULL AND t.primary_field_id IN (SELECT field_id FROM zones_of_copies));
DROP TABLE zones_of_copies;
`;
