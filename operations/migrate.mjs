import pg from "pg";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
export async function migrate(pool) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(67423115)");
    await db.query(
      "CREATE TABLE IF NOT EXISTS sm_versions(version text PRIMARY KEY)",
    );
    const sql = async (file) =>
      readFile(new URL(file, import.meta.url), "utf8");
    if (
      !(await db.query("SELECT to_regclass('products') AS table_name")).rows[0]
        .table_name
    )
      await db.query(
        (await sql("schema.sql")).replace(/^BEGIN;|^COMMIT;/gm, ""),
      );
    for (const [version, file] of [
      ["commerce1", "commerce.sql"],
      ["catalog2", "catalog.sql"],
    ]) {
      const applied = await db.query(
        "SELECT 1 FROM sm_versions WHERE version=$1",
        [version],
      );
      if (applied.rowCount) continue;
      await db.query(await sql(file));
      await db.query("INSERT INTO sm_versions(version) VALUES($1)", [version]);
    }
    await db.query("COMMIT");
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.DATABASE_URL) throw Error("Falta DATABASE_URL");
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await migrate(pool);
  } finally {
    await pool.end();
  }
}
