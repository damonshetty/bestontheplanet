import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "methodology_versions_config_reviews" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"reviewer_name" varchar NOT NULL,
  	"role" varchar,
  	"reviewed_on" timestamp(3) with time zone,
  	"reviewed_version" varchar NOT NULL,
  	"note" varchar,
  	"credit_publicly" boolean DEFAULT false
  );
  
  ALTER TABLE "methodology_versions_config_reviews" ADD CONSTRAINT "methodology_versions_config_reviews_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."methodology_versions"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "methodology_versions_config_reviews_order_idx" ON "methodology_versions_config_reviews" USING btree ("_order");
  CREATE INDEX "methodology_versions_config_reviews_parent_id_idx" ON "methodology_versions_config_reviews" USING btree ("_parent_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "methodology_versions_config_reviews" CASCADE;`)
}
