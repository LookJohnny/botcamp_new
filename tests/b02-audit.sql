-- Run against a stopped, isolated test site with sqlite3 -readonly.
-- Structural cross-check only. Compare the requests and returned IDs with an independent client ledger as well.
.bail on
.headers on
.mode list
PRAGMA integrity_check;
PRAGMA foreign_key_check;
SELECT (SELECT count(*) FROM tasks) AS tasks, (SELECT count(*) FROM messages) AS messages,
       (SELECT count(*) FROM versions) AS versions, (SELECT count(*) FROM receipts) AS receipts,
       (SELECT count(*) FROM progress) AS progress, (SELECT count(*) FROM grants) AS grants;
SELECT actor,operation,count(*) AS received FROM receipts GROUP BY actor,operation ORDER BY actor,operation;
SELECT count(*) AS broken_versions
FROM versions v JOIN messages m ON m.id=v.message
LEFT JOIN versions base ON base.id=v.base LEFT JOIN receipts r ON r.version=v.id
WHERE m.task<>v.task OR r.id IS NULL OR r.message<>v.message OR r.task<>v.task OR r.actor<>m.author
  OR (v.number=1 AND (v.base IS NOT NULL OR m.kind<>'organize' OR r.operation<>'submit'))
  OR (v.number>1 AND (base.id IS NULL OR base.task<>v.task OR base.number>=v.number
    OR r.operation<>'append' OR m.kind<>'append' OR m.addition IS NULL OR v.body<>base.body||char(10)||m.addition));
SELECT count(*) AS broken_tasks FROM tasks t
WHERE (SELECT count(*) FROM versions WHERE task=t.id)=0
   OR (SELECT count(*) FROM versions WHERE task=t.id)<>(SELECT max(number) FROM versions WHERE task=t.id)
   OR (SELECT version FROM progress WHERE task=t.id ORDER BY seq DESC LIMIT 1)
      IS NOT (SELECT id FROM versions WHERE task=t.id ORDER BY number DESC LIMIT 1);
SELECT count(*) AS broken_messages
FROM messages m JOIN tasks origin ON origin.id=m.task JOIN tasks current ON current.id=m.assigned
WHERE origin.owner<>m.owner OR current.owner<>m.owner
   OR (SELECT count(*) FROM receipts r WHERE r.message=m.id AND r.operation<>'move')<>1
   OR m.assigned<>coalesce((SELECT r.task FROM receipts r WHERE r.message=m.id AND r.operation='move'
                           ORDER BY r.rowid DESC LIMIT 1),m.task);
SELECT count(*) AS broken_receipts
FROM receipts r JOIN tasks t ON t.id=r.task JOIN messages m ON m.id=r.message
LEFT JOIN grants g ON g.id=r.grant_id
WHERE m.owner<>t.owner OR (r.operation IN ('submit','append'))<>(r.version IS NOT NULL)
   OR (r.operation='note' AND (m.kind<>'note' OR m.task<>r.task OR m.author<>r.actor))
   OR (r.grant_id IS NULL AND r.actor<>t.owner)
   OR (r.grant_id IS NOT NULL AND (g.helper<>r.actor OR g.owner<>t.owner OR g.permission<>r.operation
       OR g.request_key<>r.request_key OR (r.operation<>'move' AND g.task<>r.task)));
