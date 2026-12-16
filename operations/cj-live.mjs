// Opt-in network check. The historical sample is isolated from the store.
import pg from "pg";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { migrate } from "./migrate.mjs";
import { createApp } from "./server.mjs";
import assert from "node:assert/strict";
const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString || !process.env.CJ_API_KEY)
  throw Error("Faltan TEST_DATABASE_URL o CJ_API_KEY");
const schema = "cj_" + randomBytes(10).toString("hex");
const pool = new pg.Pool({
  connectionString,
  options: "-c search_path=" + schema,
});
const token = randomBytes(32).toString("hex");
const server = createApp(pool, { token, origin: "" });
await pool.query("CREATE SCHEMA " + schema);
try {
  await migrate(pool);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  let cookie = "";
  async function post(path, body) {
    const r = await fetch(origin + "/api/" + path, {
      method: "POST",
      headers: { origin, cookie, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(r.status, 200, path + " HTTP " + r.status);
    if (r.headers.has("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    return r.json();
  }
  await post("login", { token });
  const product = await post("product", {
    sku: "LAB-ONLY",
    name: "Muestra técnica",
    description: "",
    price_clp: 0,
    cost_clp: 0,
    freight_clp: 0,
    status: "draft",
    cj_pid: "1746705645098774528",
    supplier_ref: "CJMY194834801AZ",
    cj_variant: "Blue",
  });
  const report = await post("quote", product);
  const item = report.results[0].samples[0];
  assert.ok(item?.priceUSD > 0 && item.unitsCN > 0 && item.shipping.length);
  assert.ok(!JSON.stringify(report).includes(process.env.CJ_API_KEY));
  assert.equal((await pool.query("SELECT 1 FROM orders")).rowCount, 0);
  console.log(
    "CJ OK · precio y stock positivos · tarifas a Chile",
    item.shipping.length,
  );
} finally {
  server.close();
  await pool.query("DROP SCHEMA " + schema + " CASCADE");
  await pool.end();
}
