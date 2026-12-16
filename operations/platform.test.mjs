import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { once } from "node:events";
import pg from "pg";
import { chromium } from "playwright-core";
import { migrate } from "./migrate.mjs";
import { createApp } from "./server.mjs";
import { classify } from "./agents.mjs";
import { readFile } from "node:fs/promises";

test("rechaza secreto corto y orígenes sin TLS", () => {
  assert.throws(() => createApp(null, { token: "x" }));
  assert.throws(() =>
    createApp(null, { token: "x".repeat(32), origin: "http://example.org" }),
  );
});
test("clasificación local por las siete áreas", () => {
  const examples = {
    administrator: "estado general",
    sales: "ventas",
    logistics: "stock y envío",
    support: "reclamo cliente",
    finance: "margen y costos",
    marketing: "campaña",
    security: "permisos",
  };
  for (const [role, q] of Object.entries(examples))
    assert.equal(classify(q), role);
});
const connectionString = process.env.TEST_DATABASE_URL;
test("PostgreSQL y API privada", { skip: !connectionString }, async (t) => {
  delete process.env.OLLAMA_MODEL;
  const schema = "sm_" + randomBytes(8).toString("hex");
  const pool = new pg.Pool({
    connectionString,
    options: "-c search_path=" + schema,
  });
  const token = randomBytes(32).toString("hex");
  await pool.query("CREATE SCHEMA " + schema);
  t.after(async () => {
    await pool.query("DROP SCHEMA " + schema + " CASCADE");
    await pool.end();
  });
  await pool.query(
    await readFile(new URL("schema.sql", import.meta.url), "utf8"),
  );
  await migrate(pool);
  await migrate(pool);
  const server = createApp(pool, { token, origin: "" });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  let cookie = "";
  async function request(path, b, status = 200, headers = {}) {
    const r = await fetch(origin + "/api/" + path, {
      method: b ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        origin,
        cookie,
        ...headers,
      },
      body: b ? JSON.stringify(b) : undefined,
    });
    const result = await r.json();
    assert.equal(r.status, status, path + " " + (result.error || ""));
    if (r.headers.has("set-cookie")) {
      const c = r.headers.get("set-cookie");
      assert.match(c, /HttpOnly; SameSite=Strict/);
      cookie = c.split(";")[0];
    }
    return result;
  }
  const state = () => request("state");
  const product = {
    name: "<img onerror=alert(1)>",
    description: "prueba",
    price_clp: 10000,
    cost_clp: 4000,
    freight_clp: 1500,
    sku: "TEST",
    status: "active",
  };
  await t.test(
    "acceso privado, sesión, CSRF, campos públicos y rutas de pago",
    async () => {
      await request("state", null, 401);
      await request("login", { token: "bad" }, 401);
      await request("login", { token }, 403, {
        origin: "https://other.invalid",
      });
      await request("login", { token }, 415, { "Content-Type": "text/plain" });
      await request("login", { token });
      await request("payment", {}, 404);
      await request("product", product, 403, { origin: "null" });
      assert.equal((await state()).products.length, 3);
      assert.deepEqual((await request("catalog")).products, []);
    },
  );
  const { id } = await request("product", product);
  const draft = (qty = 1) => ({
    email: "demo@example.invalid",
    items: [{ id, qty, price: 10000 }],
    key: randomUUID(),
  });
  await t.test(
    "gestión, referencias, validación y consultas parametrizadas",
    async () => {
      await request("stock", { id: "1' OR true", delta: 3, reason: "a" }, 400);
      await request("stock", { id, delta: -1, reason: "b" }, 409);
      await request("stock", { id, delta: 3, reason: "test" });
      await request("product", { ...product, id, revision: 1 }, 409);
      await request("quote", { id }, 400);
      await request("product", product, 409);
      const { products } = await request("catalog");
      assert.equal(products.length, 1);
      assert.equal(products[0].cost_clp, undefined);
      const customer = await request("customer", {
        name: "O'Hara",
        email: "hola@example.invalid",
      });
      await request("customer", {
        ...customer,
        email: "nuevo@example.invalid",
        name: "Nueva",
      });
      assert.equal((await state()).customers[0].name, "Nueva");
    },
  );
  await t.test(
    "precio adulterado, cantidad negativa y reversión total",
    async () => {
      const b = draft();
      b.items[0].price = 1;
      await request("draft", b, 409);
      await request("draft", draft(-2), 400);
      const partial = draft();
      partial.items.push({ id: "9999", qty: 1, price: 5 });
      await request("draft", partial, 409);
      const s = await state();
      assert.equal(s.orders.length, 0);
      assert.equal(s.customers.length, 1);
      assert.equal(s.products.at(-1).stock, 3);
    },
  );
  await t.test(
    "concurrencia, idempotencia, costos históricos y cancelación única",
    async () => {
      const b = draft(2);
      const [first, retry] = await Promise.all([
        request("draft", b, 201),
        request("draft", b, 201),
      ]);
      assert.equal(first.id, retry.id);
      await request("draft", { ...b, email: "changed@example.invalid" }, 409);
      await request("draft", draft(2), 409);
      const row = (await state()).products.at(-1);
      await request("product", {
        ...product,
        id,
        revision: row.revision,
        cost_clp: 8000,
      });
      assert.equal(Number((await state()).orders[0].margin), 9000);
      await request("order", { ...first, status: "reviewed" });
      await request("order", { ...first, status: "cancelled" });
      await request("order", { ...first, status: "cancelled" }, 409);
      assert.equal((await state()).products.at(-1).stock, 3);
      const results = await Promise.all(
        [1, 2].map(() =>
          fetch(origin + "/api/draft", {
            method: "POST",
            headers: { origin, "Content-Type": "application/json" },
            body: JSON.stringify(draft(3)),
          }),
        ),
      );
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      await request("order", {
        id: (await state()).orders[0].id,
        status: "cancelled",
      });
    },
  );
  await t.test(
    "agentes desactivados, revocación, mensajes, aislamiento y auditoría",
    async () => {
      const run = { agent: "auto", action: "run", question: "margen" };
      const config = {
        action: "configure",
        enabled: true,
        analyze: true,
        send: true,
      };
      await request("agent", run, 403);
      for (const a of (await state()).agents) {
        await request("agent", { ...config, agent: a.id });
        assert.equal(
          (await request("agent", { ...run, agent: a.id })).role,
          a.id,
        );
      }
      await request("agent", { ...run, to: "sales" });
      const message = (await state()).messages[0];
      assert.equal(message.sender, "finance");
      await request("agent", { ...run, agent: "sales", message: message.id });
      await request(
        "agent",
        { ...run, agent: "security", message: message.id },
        403,
      );
      await request("agent", { ...config, agent: "finance", send: false });
      await request("agent", { ...run, to: "sales" }, 403);
      await request("agent", { ...config, agent: "finance", analyze: false });
      await request("agent", run, 403);
      const s = await state();
      assert.equal(s.messages.length, 1);
      assert.ok(s.activity.some((e) => e.action === "send.sales"));
      assert.ok(!JSON.stringify(s).includes(token));
    },
  );
  await t.test(
    "URLs privadas, cuerpo excesivo y exclusión de información de proveedor",
    async () => {
      await request(
        "product",
        { ...product, sku: "internal", image_url: "http://localhost/private" },
        400,
      );
      await request("customer", { name: "a".repeat(17000) }, 413);
      const list = await request("catalog");
      assert.deepEqual(Object.keys(list.products[0]).sort(), [
        "category",
        "description",
        "id",
        "image_url",
        "name",
        "price_clp",
        "stock",
      ]);
    },
  );
  await t.test(
    "contrato con modelo local sin credenciales ni datos personales",
    async () => {
      const original = globalThis.fetch;
      let prompt;
      process.env.OLLAMA_MODEL = "stub";
      globalThis.fetch = (url, opts) => {
        if (url !== "http://127.0.0.1:11434/api/generate")
          return original(url, opts);
        prompt = opts.body;
        return Response.json({ response: "Informe local de ventas" });
      };
      try {
        const result = await request("agent", {
          action: "run",
          agent: "sales",
          question: "Analizar ventas",
        });
        assert.equal(result.answer, "Informe local de ventas");
        assert.equal(result.engine, "ollama");
        assert.ok(
          !prompt.includes(token) && !prompt.includes("@example.invalid"),
        );
      } finally {
        globalThis.fetch = original;
        delete process.env.OLLAMA_MODEL;
      }
    },
  );
  await t.test("cierre e invalidación de sesión", async () => {
    const old = cookie;
    await request("logout", {});
    await request("state", null, 401, { cookie: old });
  });
  await t.test(
    "Chromium móvil, panel privado y carrito persistente",
    { skip: !process.env.CHROMIUM_PATH },
    async () => {
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
        headless: true,
      });
      try {
        const page = await browser.newPage({
          viewport: { width: 375, height: 820 },
        });
        page.setDefaultTimeout(5000);
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("console", (m) => {
          if (m.text().includes("Content Security Policy"))
            errors.push(m.text());
        });
        await page.route("**/*", (route) =>
          route
            .request()
            .url()
            .startsWith(origin + "/")
            ? route.continue()
            : route.abort(),
        );
        await page.goto(origin + "/admin");
        await page.fill("input[name=token]", token);
        await page.click("#login button");
        await page.waitForSelector("article");
        assert.equal(await page.locator("article img").count(), 0);
        for (const tab of [
          "Inventario",
          "Clientes",
          "Pedidos",
          "Agentes",
          "Actividad",
          "Productos",
        ]) {
          await page.getByRole("button", { name: tab, exact: true }).click();
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            tab,
          );
        }
        await page.getByText("+ Nuevo producto").click();
        await page.fill('[name="sku"]', "PHONE");
        await page.fill('[name="name"]', "Alimentador de prueba");
        await page.selectOption('[name="category"]', "Smart Feed");
        await page.selectOption('[name="status"]', "active");
        await page.fill('[name="price_clp"]', "12990");
        await page.getByText("Guardar", { exact: true }).click();
        await page
          .getByText("Alimentador de prueba", { exact: true })
          .waitFor();
        await page.getByText("Inventario", { exact: true }).click();
        const option = await page
          .locator("select option")
          .filter({ hasText: "Alimentador" })
          .getAttribute("value");
        await page.selectOption('[name="id"]', option);
        await page.fill('[name="delta"]', "6");
        await page.fill('[name="reason"]', "Ingreso móvil");
        await page.getByText("Guardar", { exact: true }).click();
        await page.getByText(/Ingreso móvil/).waitFor();
        await page.goto(origin + "/");
        await page.waitForSelector("#products article");
        await page.locator("#nav").getByText("Smart Feed").click();
        assert.equal(
          await page.locator("#products h3").textContent(),
          "Alimentador de prueba",
        );

        await page.click("#products .orange");
        await page.reload();
        await page.waitForSelector("#products article");
        assert.equal(await page.textContent("#count"), "1");
        await page.click("#cart");
        await page.fill("dialog input", "mobile@example.invalid");
        await page.getByText("Crear pedido de prueba").click();
        await page.getByText(/registrado. Sin cobro/).waitFor();
        assert.equal(await page.textContent("#count"), "0");
        await page.goto(origin + "/admin");
        await page.getByText("Pedidos", { exact: true }).click();
        await page.getByText(/mobile@example.invalid/).waitFor();
        page.once("dialog", (d) => d.accept());
        await page.getByText("Cancelar y reponer").first().click();
        await page.getByText(/Cambio registrado/).waitFor();
        await page.getByText("Productos", { exact: true }).click();
        await page.getByText(/PHONE.*6 unidades/).waitFor();
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    },
  );
});
