import "dotenv/config";

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { Client } from "pg";

const INIT_PREFIX = "personal-site:initializing:";
const stackMigration = "prisma/migrations/20261110090000_stack/migration.sql";
const quoteIdent = (value: string) => '"' + value.replaceAll('"', '""') + '"';
const run = promisify(execFile);

async function main() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error("DATABASE_URL is required to initialize the site.");
  const schema = new URL(databaseUrl).searchParams.get("schema") ?? "public";
  if (!schema || schema === "information_schema" || schema.startsWith("pg_"))
    throw new Error("Choose a dedicated application schema.");
  const client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 5_000 });
  const schemaName = quoteIdent(schema);
  const tableName = (name: string) => schemaName + "." + quoteIdent(name);
  const relations = () =>
    client.query<{ name: string; kind: string }>(
      `SELECT c.relname AS name, c.relkind AS kind FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 ORDER BY c.relname`,
      [schema]
    );
  const describeSchema = async (description: string | null) => {
    const command = await client.query<{ sql: string }>(
      "SELECT format('COMMENT ON SCHEMA %I IS %L', $1::text, $2::text) AS sql",
      [schema, description]
    );
    await client.query(command.rows[0]!.sql);
  };
  const migrate = async () => {
    const require = createRequire(import.meta.url);
    const cli = join(dirname(require.resolve("prisma/package.json")), "build/index.js");
    const proc = run(process.execPath, [cli, "migrate", "deploy"], { maxBuffer: 1024 ** 2 });
    proc.child.stdout?.pipe(process.stdout);
    proc.child.stderr?.pipe(process.stderr);
    await proc;
  };

  await client.connect();
  try {
    // Serialize first installs and automatic starts for this database and schema.
    await client.query("SELECT pg_advisory_lock(hashtextextended($1, 0))", [
      "personal-site:initialize:" + schema
    ]);
    const namespace = await client.query<{ description: string | null }>(
      "SELECT obj_description(oid, 'pg_namespace') AS description FROM pg_namespace WHERE nspname=$1",
      [schema]
    );
    let description = namespace.rows[0]?.description ?? null;
    if (!description?.startsWith(INIT_PREFIX)) {
      if ((await relations()).rowCount) {
        if (process.argv.includes("--upgrade-existing")) await migrate();
        else console.log("Existing schema preserved. Use npm run db:deploy to apply upgrades.");
        return;
      }
      if (!namespace.rowCount) await client.query("CREATE SCHEMA " + schemaName);
      description = INIT_PREFIX + JSON.stringify(description);
      // A schema comment survives interruption without adding a table before Prisma starts.
      await describeSchema(description);
    }

    const original: unknown = JSON.parse(description.slice(INIT_PREFIX.length));
    if (original !== null && typeof original !== "string")
      throw new Error("Invalid initialization marker.");
    await migrate();

    const legacySql = await readFile(stackMigration, "utf8");
    const [categories, technologies] = legacySql.split('INSERT INTO "StackTechnology" ');
    const ids = (sql: string) =>
      [...sql.matchAll(/^\s*\('([a-f0-9-]{36})',/gm)].map((match) => match[1]!);
    const seeds = {
      StackCategory: ids(categories ?? ""),
      StackTechnology: ids(technologies ?? "")
    };
    if (seeds.StackCategory.length !== 3 || seeds.StackTechnology.length !== 14)
      throw new Error("Unexpected historical stack data. Initialization stopped.");

    await client.query("BEGIN");
    const tables = (await relations()).rows
      .filter(({ name, kind }) => name !== "_prisma_migrations" && (kind === "r" || kind === "p"))
      .map(({ name }) => name);
    await client.query(
      "LOCK TABLE " + tables.map(tableName).join(", ") + " IN SHARE ROW EXCLUSIVE MODE"
    );
    for (const table of tables) {
      const allowedIds =
        table === "StackCategory" || table === "StackTechnology" ? seeds[table] : null;
      const where = allowedIds ? " WHERE NOT (id=ANY($1::text[]))" : "";
      const check = await client.query<{ found: boolean }>(
        "SELECT EXISTS(SELECT 1 FROM " + tableName(table) + where + ") AS found",
        where ? [allowedIds] : []
      );
      if (check.rows[0]?.found)
        throw new Error("The installation schema now contains site data. No records were removed.");
    }
    for (const table of ["StackTechnology", "StackCategory"] as const) {
      await client.query("DELETE FROM " + tableName(table) + " WHERE id=ANY($1::text[])", [
        seeds[table]
      ]);
    }
    await describeSchema(original);
    await client.query("COMMIT");
    console.log("Empty site database initialized.");
  } finally {
    await client.end();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Database initialization failed.");
  process.exitCode = 1;
}
