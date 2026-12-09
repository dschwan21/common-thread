#!/usr/bin/env node
/**
 * Applies SQL migrations in packages/schema/migrations/ to a Postgres database
 * specified by DATABASE_URL.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const migrationsDir = resolve(__dirname, "../packages/schema/migrations");

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.log(
    "DATABASE_URL is not set. Running in zero-setup embedded local mode — no Postgres migration required."
  );
  console.log("To migrate PostgreSQL 16 + pgvector, run:");
  console.log("  DATABASE_URL=postgres://... npm run db:migrate");
  process.exit(0);
}

const { Client } = await import("pg");
const client = new Client({ connectionString: databaseUrl });
await client.connect();

try {
  await client.query(`
    CREATE TABLE IF NOT EXISTS _schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const appliedRes = await client.query("SELECT filename FROM _schema_migrations");
  const applied = new Set(appliedRes.rows.map((r) => r.filename));

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`Skipping already applied migration: ${file}`);
      continue;
    }
    console.log(`Applying migration: ${file}`);
    const sql = readFileSync(join(migrationsDir, file), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query(
        "INSERT INTO _schema_migrations (filename) VALUES ($1)",
        [file]
      );
      await client.query("COMMIT");
      console.log(`Applied: ${file}`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  }
} finally {
  await client.end();
}
