import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_category_proposals_status" AS ENUM('queued', 'accepted', 'rejected');
  CREATE TABLE "category_proposals" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"parent_hint" varchar,
  	"why_rankable" varchar NOT NULL,
  	"official_sources" jsonb NOT NULL,
  	"example_config" jsonb NOT NULL,
  	"status" "enum_category_proposals_status" DEFAULT 'queued' NOT NULL,
  	"moderator_note" varchar,
  	"contributor_name" varchar NOT NULL,
  	"contributor_key" varchar NOT NULL,
  	"adult_confirmed" boolean DEFAULT false NOT NULL,
  	"ip_hash" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "category_proposals_id" integer;
  CREATE INDEX "category_proposals_contributor_key_idx" ON "category_proposals" USING btree ("contributor_key");
  CREATE INDEX "category_proposals_ip_hash_idx" ON "category_proposals" USING btree ("ip_hash");
  CREATE INDEX "category_proposals_updated_at_idx" ON "category_proposals" USING btree ("updated_at");
  CREATE INDEX "category_proposals_created_at_idx" ON "category_proposals" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_category_proposals_fk" FOREIGN KEY ("category_proposals_id") REFERENCES "public"."category_proposals"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_category_proposals_id_idx" ON "payload_locked_documents_rels" USING btree ("category_proposals_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_category_proposals_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_category_proposals_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "category_proposals_id";
  DROP TABLE IF EXISTS "category_proposals" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_category_proposals_status";`)
}
