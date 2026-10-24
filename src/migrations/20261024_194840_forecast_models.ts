import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_results_cricket_format" AS ENUM('test', 'odi', 't20');
  CREATE TYPE "public"."enum_results_cricket_role" AS ENUM('batting', 'bowling', 'keeping', 'all-round');
  CREATE TYPE "public"."enum_results_time_control" AS ENUM('classical', 'rapid', 'blitz', 'bullet');
  CREATE TYPE "public"."enum_fixtures_entrants_side" AS ENUM('a', 'b');
  CREATE TYPE "public"."enum_fixtures_shape" AS ENUM('head-to-head', 'field');
  CREATE TYPE "public"."enum_fixtures_status" AS ENUM('scheduled', 'completed', 'void');
  CREATE TYPE "public"."enum_fixtures_cricket_format" AS ENUM('test', 'odi', 't20');
  CREATE TYPE "public"."enum_fixtures_cricket_role" AS ENUM('batting', 'bowling', 'keeping', 'all-round');
  CREATE TYPE "public"."enum_fixtures_time_control" AS ENUM('classical', 'rapid', 'blitz', 'bullet');
  CREATE TYPE "public"."enum_prediction_models_role" AS ENUM('champion', 'candidate', 'retired');
  CREATE TABLE "fixtures_entrants" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"person_id" integer NOT NULL,
  	"side" "enum_fixtures_entrants_side"
  );
  
  CREATE TABLE "fixtures" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"slug" varchar NOT NULL,
  	"category_id" integer NOT NULL,
  	"event_id" integer,
  	"starts_on" timestamp(3) with time zone NOT NULL,
  	"shape" "enum_fixtures_shape" NOT NULL,
  	"status" "enum_fixtures_status" DEFAULT 'scheduled' NOT NULL,
  	"distance" numeric,
  	"score_unit" varchar,
  	"cricket_format" "enum_fixtures_cricket_format",
  	"cricket_role" "enum_fixtures_cricket_role",
  	"time_control" "enum_fixtures_time_control",
  	"is_demo" boolean DEFAULT false,
  	"notes" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "prediction_models" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"slug" varchar NOT NULL,
  	"version_label" varchar NOT NULL,
  	"category_id" integer NOT NULL,
  	"methodology_version_id" integer,
  	"role" "enum_prediction_models_role" DEFAULT 'candidate' NOT NULL,
  	"parameters" jsonb NOT NULL,
  	"held_out" jsonb,
  	"notes" varchar,
  	"is_demo" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "predictions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"fixture_id" integer NOT NULL,
  	"model_id" integer NOT NULL,
  	"category_id" integer NOT NULL,
  	"predicted_at" timestamp(3) with time zone NOT NULL,
  	"locked" boolean DEFAULT true,
  	"locked_at" timestamp(3) with time zone,
  	"probabilities" jsonb NOT NULL,
  	"predicted_score" jsonb,
  	"ratings_used" jsonb,
  	"replay" boolean DEFAULT false,
  	"is_demo" boolean DEFAULT false,
  	"notes" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "prediction_evaluations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"prediction_id" integer NOT NULL,
  	"model_id" integer NOT NULL,
  	"fixture_id" integer NOT NULL,
  	"category_id" integer NOT NULL,
  	"evaluated_at" timestamp(3) with time zone NOT NULL,
  	"actual_id" varchar NOT NULL,
  	"brier" numeric NOT NULL,
  	"log_loss" numeric NOT NULL,
  	"correct" boolean DEFAULT false,
  	"probability_of_actual" numeric NOT NULL,
  	"favourite_id" varchar,
  	"favourite_probability" numeric,
  	"bucket" varchar,
  	"is_demo" boolean DEFAULT false,
  	"details" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "results" ADD COLUMN "margin" numeric;
  ALTER TABLE "results" ADD COLUMN "cricket_format" "enum_results_cricket_format";
  ALTER TABLE "results" ADD COLUMN "cricket_role" "enum_results_cricket_role";
  ALTER TABLE "results" ADD COLUMN "time_control" "enum_results_time_control";
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "fixtures_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "prediction_models_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "predictions_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "prediction_evaluations_id" integer;
  ALTER TABLE "fixtures_entrants" ADD CONSTRAINT "fixtures_entrants_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "fixtures_entrants" ADD CONSTRAINT "fixtures_entrants_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."fixtures"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "prediction_models" ADD CONSTRAINT "prediction_models_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "prediction_models" ADD CONSTRAINT "prediction_models_methodology_version_id_methodology_versions_id_fk" FOREIGN KEY ("methodology_version_id") REFERENCES "public"."methodology_versions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "predictions" ADD CONSTRAINT "predictions_fixture_id_fixtures_id_fk" FOREIGN KEY ("fixture_id") REFERENCES "public"."fixtures"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "predictions" ADD CONSTRAINT "predictions_model_id_prediction_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."prediction_models"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "predictions" ADD CONSTRAINT "predictions_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "prediction_evaluations" ADD CONSTRAINT "prediction_evaluations_prediction_id_predictions_id_fk" FOREIGN KEY ("prediction_id") REFERENCES "public"."predictions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "prediction_evaluations" ADD CONSTRAINT "prediction_evaluations_model_id_prediction_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."prediction_models"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "prediction_evaluations" ADD CONSTRAINT "prediction_evaluations_fixture_id_fixtures_id_fk" FOREIGN KEY ("fixture_id") REFERENCES "public"."fixtures"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "prediction_evaluations" ADD CONSTRAINT "prediction_evaluations_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "fixtures_entrants_order_idx" ON "fixtures_entrants" USING btree ("_order");
  CREATE INDEX "fixtures_entrants_parent_id_idx" ON "fixtures_entrants" USING btree ("_parent_id");
  CREATE INDEX "fixtures_entrants_person_idx" ON "fixtures_entrants" USING btree ("person_id");
  CREATE UNIQUE INDEX "fixtures_slug_idx" ON "fixtures" USING btree ("slug");
  CREATE INDEX "fixtures_category_idx" ON "fixtures" USING btree ("category_id");
  CREATE INDEX "fixtures_event_idx" ON "fixtures" USING btree ("event_id");
  CREATE INDEX "fixtures_updated_at_idx" ON "fixtures" USING btree ("updated_at");
  CREATE INDEX "fixtures_created_at_idx" ON "fixtures" USING btree ("created_at");
  CREATE UNIQUE INDEX "prediction_models_slug_idx" ON "prediction_models" USING btree ("slug");
  CREATE INDEX "prediction_models_category_idx" ON "prediction_models" USING btree ("category_id");
  CREATE INDEX "prediction_models_methodology_version_idx" ON "prediction_models" USING btree ("methodology_version_id");
  CREATE INDEX "prediction_models_updated_at_idx" ON "prediction_models" USING btree ("updated_at");
  CREATE INDEX "prediction_models_created_at_idx" ON "prediction_models" USING btree ("created_at");
  CREATE INDEX "predictions_fixture_idx" ON "predictions" USING btree ("fixture_id");
  CREATE INDEX "predictions_model_idx" ON "predictions" USING btree ("model_id");
  CREATE INDEX "predictions_category_idx" ON "predictions" USING btree ("category_id");
  CREATE INDEX "predictions_updated_at_idx" ON "predictions" USING btree ("updated_at");
  CREATE INDEX "predictions_created_at_idx" ON "predictions" USING btree ("created_at");
  CREATE UNIQUE INDEX "prediction_evaluations_prediction_idx" ON "prediction_evaluations" USING btree ("prediction_id");
  CREATE INDEX "prediction_evaluations_model_idx" ON "prediction_evaluations" USING btree ("model_id");
  CREATE INDEX "prediction_evaluations_fixture_idx" ON "prediction_evaluations" USING btree ("fixture_id");
  CREATE INDEX "prediction_evaluations_category_idx" ON "prediction_evaluations" USING btree ("category_id");
  CREATE INDEX "prediction_evaluations_updated_at_idx" ON "prediction_evaluations" USING btree ("updated_at");
  CREATE INDEX "prediction_evaluations_created_at_idx" ON "prediction_evaluations" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_fixtures_fk" FOREIGN KEY ("fixtures_id") REFERENCES "public"."fixtures"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_prediction_models_fk" FOREIGN KEY ("prediction_models_id") REFERENCES "public"."prediction_models"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_predictions_fk" FOREIGN KEY ("predictions_id") REFERENCES "public"."predictions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_prediction_evaluations_fk" FOREIGN KEY ("prediction_evaluations_id") REFERENCES "public"."prediction_evaluations"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_fixtures_id_idx" ON "payload_locked_documents_rels" USING btree ("fixtures_id");
  CREATE INDEX "payload_locked_documents_rels_prediction_models_id_idx" ON "payload_locked_documents_rels" USING btree ("prediction_models_id");
  CREATE INDEX "payload_locked_documents_rels_predictions_id_idx" ON "payload_locked_documents_rels" USING btree ("predictions_id");
  CREATE INDEX "payload_locked_documents_rels_prediction_evaluations_id_idx" ON "payload_locked_documents_rels" USING btree ("prediction_evaluations_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "fixtures_entrants" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "fixtures" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "prediction_models" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "predictions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "prediction_evaluations" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "fixtures_entrants" CASCADE;
  DROP TABLE "fixtures" CASCADE;
  DROP TABLE "prediction_models" CASCADE;
  DROP TABLE "predictions" CASCADE;
  DROP TABLE "prediction_evaluations" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_fixtures_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_prediction_models_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_predictions_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_prediction_evaluations_fk";
  
  DROP INDEX "payload_locked_documents_rels_fixtures_id_idx";
  DROP INDEX "payload_locked_documents_rels_prediction_models_id_idx";
  DROP INDEX "payload_locked_documents_rels_predictions_id_idx";
  DROP INDEX "payload_locked_documents_rels_prediction_evaluations_id_idx";
  ALTER TABLE "results" DROP COLUMN "margin";
  ALTER TABLE "results" DROP COLUMN "cricket_format";
  ALTER TABLE "results" DROP COLUMN "cricket_role";
  ALTER TABLE "results" DROP COLUMN "time_control";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "fixtures_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "prediction_models_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "predictions_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "prediction_evaluations_id";
  DROP TYPE "public"."enum_results_cricket_format";
  DROP TYPE "public"."enum_results_cricket_role";
  DROP TYPE "public"."enum_results_time_control";
  DROP TYPE "public"."enum_fixtures_entrants_side";
  DROP TYPE "public"."enum_fixtures_shape";
  DROP TYPE "public"."enum_fixtures_status";
  DROP TYPE "public"."enum_fixtures_cricket_format";
  DROP TYPE "public"."enum_fixtures_cricket_role";
  DROP TYPE "public"."enum_fixtures_time_control";
  DROP TYPE "public"."enum_prediction_models_role";`)
}
