CREATE TYPE "public"."work_log_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "work_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"staff_id" integer NOT NULL,
	"date" date NOT NULL,
	"shift" "shift",
	"hours" real NOT NULL,
	"note" text,
	"status" "work_log_status" DEFAULT 'pending' NOT NULL,
	"reviewed_by" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "salaries" ADD COLUMN "teaching_hours" real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "salaries" ADD COLUMN "shift_hours" real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "salaries" ADD COLUMN "log_hours" real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_staff_id_users_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;