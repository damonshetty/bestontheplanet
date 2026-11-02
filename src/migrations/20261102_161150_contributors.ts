import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_result_submissions_review_depth" AS ENUM('full-check', 'spot-check');
  CREATE TYPE "public"."enum_contributors_trust_level" AS ENUM('new', 'trusted');
  CREATE TABLE "contributors" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"contributor_key" varchar NOT NULL,
  	"display_name" varchar NOT NULL,
  	"accepted_count" numeric DEFAULT 0 NOT NULL,
  	"rejected_count" numeric DEFAULT 0 NOT NULL,
  	"trust_level" "enum_contributors_trust_level" DEFAULT 'new' NOT NULL,
  	"credit_publicly" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "result_submissions" ADD COLUMN "review_depth" "enum_result_submissions_review_depth" DEFAULT 'full-check';
  ALTER TABLE "result_submissions" ADD COLUMN "credit_consent" boolean DEFAULT false;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "contributors_id" integer;
  CREATE UNIQUE INDEX "contributors_contributor_key_idx" ON "contributors" USING btree ("contributor_key");
  CREATE INDEX "contributors_updated_at_idx" ON "contributors" USING btree ("updated_at");
  CREATE INDEX "contributors_created_at_idx" ON "contributors" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_contributors_fk" FOREIGN KEY ("contributors_id") REFERENCES "public"."contributors"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_contributors_id_idx" ON "payload_locked_documents_rels" USING btree ("contributors_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_contributors_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_contributors_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "contributors_id";
  DROP TABLE IF EXISTS "contributors" CASCADE;
  ALTER TABLE "result_submissions" DROP COLUMN IF EXISTS "review_depth";
  ALTER TABLE "result_submissions" DROP COLUMN IF EXISTS "credit_consent";
  DROP TYPE IF EXISTS "public"."enum_result_submissions_review_depth";
  DROP TYPE IF EXISTS "public"."enum_contributors_trust_level";`)
}
