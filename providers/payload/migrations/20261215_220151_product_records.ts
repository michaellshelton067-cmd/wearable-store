import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "product_records" (
    "id" serial PRIMARY KEY NOT NULL,
    "identity" varchar NOT NULL,
    "product" varchar NOT NULL,
    "kind" varchar NOT NULL,
    "actor" varchar NOT NULL,
    "record" jsonb NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE UNIQUE INDEX "product_records_identity_idx" ON "product_records" USING btree ("identity");
  CREATE INDEX "product_records_product_idx" ON "product_records" USING btree ("product");
  CREATE INDEX "product_records_updated_at_idx" ON "product_records" USING btree ("updated_at");
  CREATE INDEX "product_records_created_at_idx" ON "product_records" USING btree ("created_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "product_records" CASCADE;`)
}
