import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Trimmed by hand: the generator diffed against an older snapshot (branch order) and wanted to
// recreate tables that earlier migrations already make. Only the new column belongs here.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "methodology_versions_config_reviews" ADD COLUMN "is_demo" boolean DEFAULT false;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "methodology_versions_config_reviews" DROP COLUMN "is_demo";`)
}
