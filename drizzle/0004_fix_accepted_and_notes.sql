-- Data fixes for the event-model changes. Every change to a lead, event or task is recorded
-- in "activity" with its before/after, so it can be undone from the Activity page.

-- 1. Existing connection requests: a note was sent if there's text.
UPDATE "touchpoints"
SET "with_note" = ("content" IS NOT NULL AND btrim("content") <> '')
WHERE "kind" = 'connection_request' AND "with_note" IS NULL;
--> statement-breakpoint
UPDATE "touchpoints" SET "performed_by" = "created_by" WHERE "performed_by" IS NULL;
--> statement-breakpoint

-- 2. Blank LinkedIn "replies" were accepted connection requests.
INSERT INTO "activity" ("actor", "entity_type", "entity_id", "action", "summary", "before", "after")
SELECT 'system', 'touchpoint', t."id", 'update',
  'Corrected: a blank LinkedIn "reply" from ' || l."full_name" || ' was an accepted connection request',
  jsonb_build_object('kind', 'message', 'replyLabel', t."reply_label"),
  jsonb_build_object('kind', 'connection_accepted', 'replyLabel', NULL)
FROM "touchpoints" t JOIN "leads" l ON l."id" = t."lead_id"
WHERE t."direction" = 'in' AND t."kind" = 'message' AND t."channel" = 'linkedin' AND t."deleted_at" IS NULL
  AND (t."content" IS NULL OR btrim(t."content") = '');
--> statement-breakpoint
UPDATE "touchpoints"
SET "kind" = 'connection_accepted', "reply_label" = NULL
WHERE "direction" = 'in' AND "kind" = 'message' AND "channel" = 'linkedin' AND "deleted_at" IS NULL
  AND ("content" IS NULL OR btrim("content") = '');
--> statement-breakpoint
UPDATE "leads" SET "linkedin_status" = 'connected'
WHERE "id" IN (SELECT "lead_id" FROM "touchpoints" WHERE "kind" = 'connection_accepted' AND "deleted_at" IS NULL)
  AND "linkedin_status" IS DISTINCT FROM 'connected';
--> statement-breakpoint

-- 3. Leads moved to "Replied" by a blank reply, with no real reply: back to where they were.
CREATE TEMP TABLE "_fix_stage" AS
SELECT l."id", l."full_name", l."stage" AS "old_stage",
  CASE WHEN EXISTS (
         SELECT 1 FROM "touchpoints" o WHERE o."lead_id" = l."id" AND o."deleted_at" IS NULL AND o."direction" = 'out'
           AND (o."kind" IN ('message', 'call', 'meeting') OR (o."kind" = 'connection_request' AND o."with_note")))
       THEN 'contacted' ELSE 'researched' END AS "new_stage"
FROM "leads" l
WHERE l."stage" = 'replied' AND l."deleted_at" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "touchpoints" r WHERE r."lead_id" = l."id" AND r."deleted_at" IS NULL AND r."direction" = 'in'
      AND r."kind" <> 'connection_accepted');
--> statement-breakpoint
INSERT INTO "activity" ("actor", "entity_type", "entity_id", "action", "summary", "before", "after")
SELECT 'system', 'lead', "id", 'update',
  "full_name" || ': stage replied → ' || "new_stage" || ' (the "reply" was an accepted connection request)',
  jsonb_build_object('stage', "old_stage"), jsonb_build_object('stage', "new_stage")
FROM "_fix_stage";
--> statement-breakpoint
UPDATE "leads" l SET "stage" = f."new_stage", "updated_at" = now() FROM "_fix_stage" f WHERE l."id" = f."id";
--> statement-breakpoint
DROP TABLE "_fix_stage";
--> statement-breakpoint

-- 4. "Respond" tasks created by those blank replies (no real reply exists): cancel.
INSERT INTO "activity" ("actor", "entity_type", "entity_id", "action", "summary", "before", "after")
SELECT 'system', 'action', a."id", 'update',
  'Cancelled "Respond" for ' || l."full_name" || ': there was no real reply, only an accepted connection',
  jsonb_build_object('status', 'pending'), jsonb_build_object('status', 'cancelled')
FROM "actions" a JOIN "leads" l ON l."id" = a."lead_id"
WHERE a."status" = 'pending' AND a."type" = 'respond'
  AND NOT EXISTS (
    SELECT 1 FROM "touchpoints" r WHERE r."lead_id" = a."lead_id" AND r."deleted_at" IS NULL AND r."direction" = 'in'
      AND r."kind" <> 'connection_accepted');
--> statement-breakpoint
UPDATE "actions" a
SET "status" = 'cancelled', "completed_at" = now(), "completed_by" = 'system',
  "reason" = coalesce(a."reason" || ' · ', '') || 'no real reply, only an accepted connection'
WHERE a."status" = 'pending' AND a."type" = 'respond'
  AND NOT EXISTS (
    SELECT 1 FROM "touchpoints" r WHERE r."lead_id" = a."lead_id" AND r."deleted_at" IS NULL AND r."direction" = 'in'
      AND r."kind" <> 'connection_accepted');
--> statement-breakpoint

-- 5. Requests that carried a note and were accepted: the note was the first message.
--    Cancel "first message" tasks queued on acceptance, and count the lead as contacted.
CREATE TEMP TABLE "_note_accepted" AS
SELECT DISTINCT r."lead_id"
FROM "touchpoints" r
WHERE r."kind" = 'connection_request' AND r."with_note" AND r."deleted_at" IS NULL
  AND EXISTS (SELECT 1 FROM "touchpoints" a WHERE a."lead_id" = r."lead_id" AND a."kind" = 'connection_accepted'
                AND a."deleted_at" IS NULL AND a."occurred_at" >= r."occurred_at")
  AND NOT EXISTS (SELECT 1 FROM "touchpoints" m WHERE m."lead_id" = r."lead_id" AND m."direction" = 'out'
                    AND m."kind" = 'message' AND m."deleted_at" IS NULL);
--> statement-breakpoint
INSERT INTO "activity" ("actor", "entity_type", "entity_id", "action", "summary", "before", "after")
SELECT 'system', 'action', a."id", 'update',
  'Cancelled the first message to ' || l."full_name" || ': the connection note already said it',
  jsonb_build_object('status', 'pending'), jsonb_build_object('status', 'cancelled')
FROM "actions" a JOIN "leads" l ON l."id" = a."lead_id"
WHERE a."status" = 'pending' AND a."type" = 'send_first' AND a."lead_id" IN (SELECT "lead_id" FROM "_note_accepted");
--> statement-breakpoint
UPDATE "actions"
SET "status" = 'cancelled', "completed_at" = now(), "completed_by" = 'system',
  "reason" = coalesce("reason" || ' · ', '') || 'the connection note was the first message'
WHERE "status" = 'pending' AND "type" = 'send_first' AND "lead_id" IN (SELECT "lead_id" FROM "_note_accepted");
--> statement-breakpoint
INSERT INTO "activity" ("actor", "entity_type", "entity_id", "action", "summary", "before", "after")
SELECT 'system', 'lead', l."id", 'update',
  l."full_name" || ': stage ' || l."stage" || ' → contacted (accepted a connection request that had a note)',
  jsonb_build_object('stage', l."stage"), jsonb_build_object('stage', 'contacted')
FROM "leads" l
WHERE l."id" IN (SELECT "lead_id" FROM "_note_accepted") AND l."stage" IN ('new', 'researched');
--> statement-breakpoint
UPDATE "leads" SET "stage" = 'contacted', "updated_at" = now()
WHERE "id" IN (SELECT "lead_id" FROM "_note_accepted") AND "stage" IN ('new', 'researched');
--> statement-breakpoint
DROP TABLE "_note_accepted";
