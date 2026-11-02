import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "result_submissions" ADD COLUMN "rejected_as_spam" boolean DEFAULT false;
  ALTER TABLE "contributors" ADD COLUMN "spam_count" numeric DEFAULT 0 NOT NULL;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "result_submissions" DROP COLUMN "rejected_as_spam";
  ALTER TABLE "contributors" DROP COLUMN "spam_count";`)
}
