import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "brand_settings" (
    "id" serial PRIMARY KEY NOT NULL,
    "display_name" varchar NOT NULL,
    "headline" varchar NOT NULL,
    "description" varchar NOT NULL,
    "accent" varchar NOT NULL,
    "background" varchar NOT NULL,
    "updated_at" timestamp(3) with time zone,
    "created_at" timestamp(3) with time zone
  );
  `)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "brand_settings" CASCADE;`)
}
