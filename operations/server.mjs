import { createServer } from "node:http";
import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { inspectCatalog } from "../backend/cj.mjs";
import {
  transaction,
  manage,
  checkout,
  audit,
  Invalid,
  requireThat,
  id,
} from "./store.mjs";
import { state } from "./state.mjs";
import { agent } from "./agents.mjs";

const file = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const original = file("../index.html");
if (!original.includes("const products=Object.freeze"))
  throw Error("Revisar plantilla de tienda");
const shop =
  original
    .slice(0, original.indexOf("const products=Object.freeze"))
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]+>/, "")
    .replace(
      "Modo demostración: no se procesan pagos ni pedidos.",
      "Simulación sin compras ni cobros.",
    )
    .replace(
      "Demo comercial · Imágenes conceptuales y precios referenciales. Productos aún no disponibles para compra.",
      "Catálogo de prueba · No se procesan compras reales.",
    ) + '</script><script src="/shop.js"></script></body></html>';
const digest = (v) => createHash("sha256").update(v).digest();
const hash = (content) => digest(content).toString("base64");
const styleHash = hash(shop.split("<style>")[1].split("</style>")[0]);
const scriptHash = hash(shop.split("<script>")[1].split("</script>")[0]);
const assets = new Map([
  ["/", ["text/html", shop]],
  ["/admin", ["text/html", file("ui/admin.html")]],
  ...["shop.js", "panel.js", "panel.css"].map((name) => [
    "/" + name,
    [name.endsWith("css") ? "text/css" : "text/javascript", file("ui/" + name)],
  ]),
]);
async function body(req) {
  requireThat(
    req.headers["content-type"]?.split(";")[0] === "application/json",
    "Se requiere JSON",
    415,
  );
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    requireThat(size <= 16384, "Solicitud demasiado grande", 413);
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new Invalid();
  }
  requireThat(data && typeof data === "object" && !Array.isArray(data));
  return data;
}
export function createApp(
  pool,
  {
    token = process.env.ADMIN_TOKEN,
    origin = process.env.PUBLIC_ORIGIN,
    cj = inspectCatalog,
  } = {},
) {
  if (!token || token.length < 32 || token.length > 256)
    throw Error("ADMIN_TOKEN requiere entre 32 y 256 caracteres");
  if (
    origin &&
    (!origin.startsWith("https://") || new URL(origin).origin !== origin)
  )
    throw Error("PUBLIC_ORIGIN requiere origen HTTPS exacto");
  const sessions = new Map(),
    limits = new Map();
  const cookie = (value, seconds) =>
    "sm_session=" +
    value +
    "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
    seconds +
    (origin ? "; Secure" : "");
  let nextQuote = 0;
  return createServer(async (req, res) => {
    const path = req.url;
    const send = (status, data, type = "application/json") => {
      res.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
      res.end(type === "application/json" ? JSON.stringify(data) : data);
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; style-src 'self' ${path === "/" ? "'sha256-" + styleHash + "'" : ""}; script-src 'self' 'sha256-${scriptHash}'; img-src 'self' data: https://images.onlinepets.com https://www.cheerble.com https://cf.cjdropshipping.com https://oss-cf.cjdropshipping.com`,
    );
    try {
      const expected = origin || "http://127.0.0.1:" + req.socket.localPort;
      requireThat(
        req.headers.host === new URL(expected).host ||
          (!origin && req.headers.host === "localhost:" + req.socket.localPort),
        "Host inválido",
        403,
      );
      const post = req.method === "POST";
      requireThat(post || req.method === "GET", "Método inválido", 405);
      if (!post && assets.has(path)) {
        const [type, data] = assets.get(path);
        return send(200, data, type);
      }
      if (!post && path === "/healthz") {
        await pool.query("SELECT 1");
        return send(200, { mode: "simulation", checkoutEnabled: false });
      }
      if (!post && path === "/api/catalog")
        return send(200, {
          checkoutEnabled: false,
          products: (
            await pool.query(
              "SELECT id,name,description,price_clp,stock,category,image_url FROM products WHERE status='active' ORDER BY id",
            )
          ).rows,
        });
      const login = path === "/api/login",
        draft = path === "/api/draft";
      const sid = req.headers.cookie?.match(
        /(?:^|; *)sm_session=([a-f0-9]{64})(?:;|$)/,
      )?.[1];
      if (post) {
        requireThat(
          req.headers.origin === (origin || "http://" + req.headers.host),
          "Origen inválido",
          403,
        );
        if (login || draft) {
          const key = path + req.socket.remoteAddress,
            now = Date.now();
          for (const [k, v] of limits) if (v.end < now) limits.delete(k);
          const rate = limits.get(key) || { end: now + 60000, n: 0 };
          limits.set(key, rate);
          requireThat(
            ++rate.n <= (login ? 10 : 30),
            "Reintenta en un minuto",
            429,
          );
        }
      }
      if (post && login) {
        const b = await body(req);
        if (
          typeof b.token !== "string" ||
          !timingSafeEqual(digest(b.token), digest(token))
        ) {
          await audit(pool, "login.denied", null, "guest");
          throw new Invalid("Acceso denegado", 401);
        }
        await audit(pool, "login", null);
        for (const [k, t] of sessions) if (t < Date.now()) sessions.delete(k);
        sessions.delete(sid);
        const value = randomBytes(32).toString("hex");
        sessions.set(value, Date.now() + 3600000);
        res.setHeader("Set-Cookie", cookie(value, 3600));
        return send(200, { ok: true });
      }
      if (post && draft) {
        const b = await body(req);
        return send(201, await transaction(pool, (db) => checkout(db, b)));
      }
      requireThat(sessions.get(sid) > Date.now(), "Se requiere sesión", 401);
      if (!post && path === "/api/state") return send(200, await state(pool));
      requireThat(post, "Ruta inexistente", 404);
      const b = await body(req);
      if (path === "/api/logout") {
        sessions.delete(sid);
        res.setHeader("Set-Cookie", cookie("", 0));
        await audit(pool, "logout", null);
        return send(200, { ok: true });
      }
      if (path === "/api/quote") {
        const p = (
          await pool.query("SELECT * FROM products WHERE id=$1", [id(b.id)])
        ).rows[0];
        requireThat(
          p?.cj_pid && p.supplier_ref && p.cj_variant,
          "Falta referencia CJ",
        );
        requireThat(process.env.CJ_API_KEY, "CJ sin configurar", 503);
        requireThat(
          Date.now() >= nextQuote,
          "Espera cinco minutos entre autenticaciones",
          429,
        );
        nextQuote = Date.now() + 300000;
        await audit(pool, "cj.quote", p.id);
        try {
          return send(
            200,
            await cj(process.env.CJ_API_KEY, fetch, undefined, [
              {
                name: p.name,
                pid: p.cj_pid,
                sku: p.supplier_ref,
                color: p.cj_variant,
              },
            ]),
          );
        } catch {
          throw new Invalid("CJ no pudo cotizar la variante", 502);
        }
      }
      requireThat(
        /^\/api\/(agent|order|product|stock|customer)$/.test(path),
        "Ruta inexistente",
        404,
      );
      return send(
        200,
        await transaction(pool, (db) =>
          path === "/api/agent" ? agent(db, b) : manage(db, path.slice(5), b),
        ),
      );
    } catch (e) {
      if (e instanceof Invalid) return send(e.status, { error: e.message });
      if (e.code === "23505") return send(409, { error: "Registro duplicado" });
      return send(503, { error: "Servicio no disponible" });
    }
  });
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.DATABASE_URL) throw Error("Falta DATABASE_URL");
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  pool.on("error", () => console.error("PostgreSQL no disponible"));
  await pool.query("SELECT revision FROM products LIMIT 1");
  createApp(pool).listen(Number(process.env.PORT || 3000), "127.0.0.1");
}
