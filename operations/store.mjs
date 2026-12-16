import { createHash } from "node:crypto";
export class Invalid extends Error {
  constructor(message = "Datos inválidos", status = 400) {
    super(message);
    this.status = status;
  }
}
export function requireThat(ok, message, status) {
  if (!ok) throw new Invalid(message, status);
}
export function str(v, max = 100, min = 1) {
  requireThat(
    typeof v === "string" &&
      v.trim().length >= min &&
      v.length <= max &&
      !v.includes("\0"),
  );
  return v.trim();
}
export function num(v, max = 100000000, min = 0) {
  requireThat(Number.isSafeInteger(v) && v >= min && v <= max);
  return v;
}
export const id = (v) => {
  requireThat(typeof v === "string" && /^[1-9]\d{0,16}$/.test(v));
  return v;
};
function email(v) {
  const e = str(v, 200).toLowerCase();
  requireThat(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e), "Correo inválido");
  return e;
}
export async function transaction(pool, fn) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await fn(db);
    await db.query("COMMIT");
    return result;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
export async function audit(db, action, ref, actor = "admin") {
  await db.query(
    "INSERT INTO audit_events(actor,action,entity_ref) VALUES ($1,$2,$3)",
    [actor, action, ref],
  );
}
async function movement(db, pid, delta, reason) {
  const result = await db.query(
    "UPDATE products SET stock=stock+$2,revision=revision+1,updated_at=now() WHERE id=$1 AND stock+$2 BETWEEN 0 AND 100000000 RETURNING stock",
    [pid, delta],
  );
  requireThat(result.rowCount, "Stock insuficiente o ajuste inválido", 409);
  await db.query(
    "INSERT INTO stock_events(product_id,delta,reason) VALUES ($1,$2,$3)",
    [pid, delta, reason],
  );
}
export async function checkout(db, b) {
  requireThat(Array.isArray(b.items) && b.items.length && b.items.length <= 30);
  const mail = email(b.email),
    key = str(b.key, 36);
  requireThat(
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      key,
    ),
  );
  const items = b.items
    .map((i) => {
      requireThat(i);
      return {
        id: id(i.id),
        qty: num(i.qty, 99, 1),
        price: num(i.price, 100000000, 1),
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  requireThat(new Set(items.map((i) => i.id)).size === items.length);
  const hash = createHash("sha256")
    .update(JSON.stringify([mail, items]))
    .digest("hex");
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [key]);
  const prior = (
    await db.query("SELECT id,fingerprint FROM orders WHERE request_id=$1", [
      key,
    ])
  ).rows[0];
  if (prior) {
    requireThat(prior.fingerprint === hash, "Solicitud reutilizada", 409);
    return { id: prior.id };
  }
  const customer = (
    await db.query(
      "INSERT INTO customers(email) VALUES($1) ON CONFLICT(email) DO UPDATE SET email=excluded.email RETURNING id",
      [mail],
    )
  ).rows[0];
  const order = (
    await db.query(
      "INSERT INTO orders(customer_id,request_id,fingerprint) VALUES($1,$2,$3) RETURNING id",
      [customer.id, key, hash],
    )
  ).rows[0];
  for (const item of items) {
    const p = (
      await db.query(
        "SELECT * FROM products WHERE id=$1 AND status='active' FOR UPDATE",
        [item.id],
      )
    ).rows[0];
    requireThat(
      p && Number(p.price_clp) === item.price,
      "El catálogo cambió. Actualiza el carrito.",
      409,
    );
    await movement(db, item.id, -item.qty, "Reserva #" + order.id);
    await db.query(
      "INSERT INTO order_items(order_id,product_id,quantity,unit_price_clp,unit_cost_clp,title) VALUES($1,$2,$3,$4,$5,$6)",
      [
        order.id,
        item.id,
        item.qty,
        p.price_clp,
        p.cost_clp + p.freight_clp,
        p.name,
      ],
    );
  }
  await audit(db, "draft", order.id, "store");
  return order;
}
export async function manage(db, action, b) {
  let ref;
  if (action === "product") {
    requireThat(["draft", "verified", "active", "archived"].includes(b.status));
    const category = b.category ?? "Smart Play";
    requireThat(
      [
        "Smart Play",
        "Smart Feed",
        "Smart Care",
        "Smart Connect",
        "Smart Home",
      ].includes(category),
    );
    const image = str(b.image_url ?? "", 500, 0);
    if (image) {
      requireThat(URL.canParse(image), "URL de imagen inválida");
      const url = new URL(image);
      requireThat(
        [
          "https://cf.cjdropshipping.com",
          "https://oss-cf.cjdropshipping.com",
          "https://www.cheerble.com",
          "https://images.onlinepets.com",
        ].includes(url.origin) &&
          !url.username &&
          !url.password &&
          !url.search &&
          !url.hash,
        "Usa una URL pública de imagen permitida sin parámetros",
      );
    }
    const fields = [
      str(b.sku, 60),
      str(b.name),
      b.status,
      num(b.price_clp),
      num(b.cost_clp),
      num(b.freight_clp),
      str(b.description, 400, 0),
      ...["cj_pid", "supplier_ref", "cj_variant"].map(
        (k) => str(b[k] ?? "", 100, 0) || null,
      ),
      category,
      image,
    ];
    requireThat(
      b.status !== "active" || b.price_clp > 0,
      "Falta precio de venta",
    );
    requireThat(
      fields.slice(7, 10).every(Boolean) ||
        fields.slice(7, 10).every((x) => !x),
      "Completa los tres campos de CJ",
    );
    const result = b.id
      ? await db.query(
          "UPDATE products SET (sku,name,status,price_clp,cost_clp,freight_clp,description,cj_pid,supplier_ref,cj_variant,category,image_url)=($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12),revision=revision+1,updated_at=now() WHERE id=$13 AND revision=$14 RETURNING id",
          [...fields, id(b.id), num(b.revision)],
        )
      : await db.query(
          "INSERT INTO products(sku,name,status,price_clp,cost_clp,freight_clp,description,cj_pid,supplier_ref,cj_variant,category,image_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id",
          fields,
        );
    requireThat(
      result.rowCount,
      "Producto modificado. Actualiza el panel.",
      409,
    );
    ref = result.rows[0].id;
  } else if (action === "stock") {
    ref = id(b.id);
    const delta = num(b.delta, 100000, -100000);
    requireThat(delta !== 0);
    await movement(db, ref, delta, str(b.reason));
  } else if (action === "customer") {
    const values = [email(b.email), str(b.name, 100, 0)];
    const r = b.id
      ? await db.query(
          "UPDATE customers SET email=$1,name=$2 WHERE id=$3 RETURNING id",
          [...values, id(b.id)],
        )
      : await db.query(
          "INSERT INTO customers(email,name) VALUES($1,$2) RETURNING id",
          values,
        );
    requireThat(r.rowCount);
    ref = r.rows[0].id;
  } else if (action === "order") {
    ref = id(b.id);
    requireThat(["reviewed", "cancelled"].includes(b.status));
    const r = await db.query(
      "UPDATE orders SET status=$2 WHERE id=$1 AND (status='draft' OR (status='reviewed' AND $2='cancelled'))",
      [ref, b.status],
    );
    requireThat(r.rowCount, "Transición inválida", 409);
    if (b.status === "cancelled")
      for (const i of (
        await db.query(
          "SELECT * FROM order_items WHERE order_id=$1 ORDER BY product_id::text",
          [ref],
        )
      ).rows)
        await movement(db, i.product_id, i.quantity, "Cancelación #" + ref);
  } else throw new Invalid("Ruta inexistente", 404);
  await audit(db, action + (b.status ? "." + b.status : ""), ref);
  return { id: ref };
}
