ALTER TABLE "actions" ADD COLUMN "approved_draft" text;--> statement-breakpoint
ALTER TABLE "actions" ADD COLUMN "approved_subject" text;--> statement-breakpoint
ALTER TABLE "touchpoints" ADD COLUMN "with_note" boolean;--> statement-breakpoint
ALTER TABLE "touchpoints" ADD COLUMN "performed_by" text;--> statement-breakpoint
ALTER TABLE "touchpoints" ADD COLUMN "approved_text" text;