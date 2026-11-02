import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Only the result-submissions schema. Quiz questions and people.born_on already
// have their own migrations (20261027_013500, 20261024_191500).
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TYPE "public"."enum_result_submissions_status" AS ENUM('queued', 'accepted', 'rejected');
  CREATE TABLE "result_submissions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"category_id" integer NOT NULL,
  	"event_name" varchar NOT NULL,
  	"event_date" timestamp(3) with time zone NOT NULL,
  	"players" jsonb NOT NULL,
  	"score" varchar NOT NULL,
  	"source_url" varchar NOT NULL,
  	"status" "enum_result_submissions_status" DEFAULT 'queued' NOT NULL,
  	"moderator_note" varchar,
  	"contributor_name" varchar NOT NULL,
  	"contributor_key" varchar NOT NULL,
  	"adult_confirmed" boolean DEFAULT false NOT NULL,
  	"ip_hash" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "result_submissions_id" integer;
  ALTER TABLE "result_submissions" ADD CONSTRAINT "result_submissions_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "result_submissions_category_idx" ON "result_submissions" USING btree ("category_id");
  CREATE INDEX "result_submissions_contributor_key_idx" ON "result_submissions" USING btree ("contributor_key");
  CREATE INDEX "result_submissions_ip_hash_idx" ON "result_submissions" USING btree ("ip_hash");
  CREATE INDEX "result_submissions_updated_at_idx" ON "result_submissions" USING btree ("updated_at");
  CREATE INDEX "result_submissions_created_at_idx" ON "result_submissions" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_result_submissions_fk" FOREIGN KEY ("result_submissions_id") REFERENCES "public"."result_submissions"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_result_submissions_id_idx" ON "payload_locked_documents_rels" USING btree ("result_submissions_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_result_submissions_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_result_submissions_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "result_submissions_id";
  DROP TABLE IF EXISTS "result_submissions" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_result_submissions_status";`)
}
