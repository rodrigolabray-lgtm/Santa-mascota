const $ = (s) => document.querySelector(s);
const view = $("section"),
  login = $("#login"),
  workspace = $("#workspace");
let data,
  tab = "Productos",
  timer;
const roles = {
  administrator: "Administración",
  support: "Atención al cliente",
  sales: "Ventas",
  logistics: "Logística",
  marketing: "Marketing",
  finance: "Finanzas",
  security: "Seguridad",
};
const statuses = {
  draft: "Borrador",
  active: "Activo",
  verified: "Verificado",
  archived: "Archivado",
  reviewed: "Revisado",
  cancelled: "Cancelado",
};
const money = (v) =>
  Number(v).toLocaleString("es-CL", { style: "currency", currency: "CLP" });
const date = (v) => new Date(v).toLocaleString("es-CL");
function el(tag, text) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  return n;
}
function notice(text) {
  clearTimeout(timer);
  $("#notice").textContent = text;
  timer = setTimeout(() => ($("#notice").textContent = ""), 12000);
}
function lock() {
  data = null;
  workspace.hidden = true;
  login.hidden = false;
  view.replaceChildren();
  $("#summary").replaceChildren();
  notice("");
}
async function api(path, payload) {
  const response = await fetch(
    "/api/" + path,
    payload
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      : {},
  );
  const r = await response.json();
  if (response.status === 401) lock();
  if (!response.ok) throw Error(r.error);
  return r;
}
function button(title, fn) {
  const b = el("button", title);
  b.type = "button";
  b.onclick = async () => {
    b.disabled = true;
    notice("");
    try {
      await fn();
    } catch (e) {
      notice(e.message);
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
function card(title, ...lines) {
  const a = el("article");
  a.append(el("h3", title), ...lines.map((x) => el("p", x)));
  view.append(a);
  return a;
}
async function save(path, payload) {
  await api(path, payload);
  await refresh();
  notice("Cambio registrado");
}
function form(title, path, fields, initial = {}, fixed = {}) {
  const f = el("form");
  f.append(el("h2", title));
  for (const [key, name, type = "text", optional = false] of fields) {
    const label = el("label", name),
      input = el(typeof type === "object" ? "select" : "input");
    if (typeof type === "object")
      for (const [v, t] of Object.entries(type)) input.add(new Option(t, v));
    else input.type = type;
    input.name = key;
    input.required = !optional && type !== "checkbox";
    if (type === "checkbox") input.checked = !!initial[key];
    else if (initial[key] != null) input.value = initial[key];
    else if (type === "number") input.value = 0;
    label.append(input);
    f.append(label);
  }
  const submit = el(
    "button",
    path === "agent" && fixed.action === "run" ? "Analizar" : "Guardar",
  );
  f.append(submit);
  f.onsubmit = async (e) => {
    e.preventDefault();
    submit.disabled = true;
    const payload = { ...fixed };
    for (const [key, , type] of fields) {
      const input = f.elements.namedItem(key);
      payload[key] =
        type === "number"
          ? input.valueAsNumber
          : type === "checkbox"
            ? input.checked
            : input.value;
    }
    try {
      await save(path, payload);
    } catch (e) {
      notice(e.message);
    } finally {
      submit.disabled = false;
    }
  };
  view.append(f);
  return f;
}
function editor(p = {}) {
  view.replaceChildren();
  form(
    p.id ? "Editar ficha" : "Nuevo producto",
    "product",
    [
      ["sku", "SKU local"],
      [
        "category",
        "Categoría",
        Object.fromEntries(
          [
            "Smart Play",
            "Smart Feed",
            "Smart Care",
            "Smart Connect",
            "Smart Home",
          ].map((c) => [c, c]),
        ),
      ],
      ["image_url", "URL de imagen pública", "url", true],
      ["name", "Producto"],
      ["description", "Descripción", "text", true],
      [
        "status",
        "Estado",
        {
          draft: "Borrador",
          verified: "Verificado",
          active: "Activo",
          archived: "Archivado",
        },
      ],
      ["price_clp", "Venta CLP", "number"],
      ["cost_clp", "Costo CLP", "number"],
      ["freight_clp", "Flete unitario CLP", "number"],
      ["cj_pid", "PID de CJ", "text", true],
      ["supplier_ref", "SKU de variante CJ", "text", true],
      ["cj_variant", "Opción exacta CJ", "text", true],
    ],
    p,
    { id: p.id, revision: p.revision },
  );
  view.append(button("Volver", render));
  window.scrollTo(0, 0);
}
async function quote(p, a) {
  const r = await api("quote", { id: p.id }),
    s = r.results[0].samples[0];
  if (!s) return notice("Variante sin coincidencia exacta.");
  a.append(
    el(
      "p",
      "CJ · USD " + s.priceUSD + " · Stock CN " + (s.unitsCN ?? "sin datos"),
    ),
    el(
      "p",
      s.shipping
        .map(
          (x) => x.carrier + " · USD " + x.costUSD + " · " + x.days + " días",
        )
        .join(" / ") || "Sin tarifa a Chile",
    ),
  );
}
function customer(c = {}) {
  form(
    c.id ? "Editar cliente" : "Nuevo cliente",
    "customer",
    [
      ["name", "Nombre", "text", true],
      ["email", "Correo", "email"],
    ],
    c,
    { id: c.id },
  );
}
function render() {
  view.replaceChildren();
  $("nav").replaceChildren();
  $("#summary").replaceChildren();
  for (const name of [
    "Productos",
    "Inventario",
    "Clientes",
    "Pedidos",
    "Agentes",
    "Actividad",
  ]) {
    const b = button(name, () => {
      tab = name;
      render();
    });
    if (tab === name) b.className = "active";
    $("nav").append(b);
  }
  $("nav").append(
    button("Actualizar", refresh),
    button("Salir", async () => {
      await api("logout", {});
      lock();
    }),
  );
  const pending = data.orders.filter((o) => o.status !== "cancelled");
  for (const [title, value] of [
    ["Unidades", data.products.reduce((s, p) => s + p.stock, 0)],
    ["Pedidos de prueba", pending.length],
    [
      "Margen simulado",
      money(pending.reduce((s, o) => s + Number(o.margin), 0)),
    ],
  ]) {
    const item = el("p", title);
    item.append(el("strong", value));
    $("#summary").append(item);
  }
  if (tab === "Productos") {
    view.append(button("+ Nuevo producto", () => editor()));
    for (const p of data.products) {
      const a = card(
        p.name,
        p.sku + " · " + statuses[p.status] + " · " + p.stock + " unidades",
        "Venta " +
          money(p.price_clp) +
          " · Costo " +
          money(p.cost_clp) +
          " · Flete " +
          money(p.freight_clp),
        "Margen unitario " +
          money(p.margin) +
          (Number(p.price_clp)
            ? " (" + ((100 * p.margin) / p.price_clp).toFixed(1) + " %)"
            : ""),
      );
      a.append(button("Editar", () => editor(p)));
      if (p.cj_pid) a.append(button("Cotizar a Chile", () => quote(p, a)));
    }
  }
  if (tab === "Inventario") {
    form("Ajustar existencias", "stock", [
      [
        "id",
        "Producto",
        Object.fromEntries(
          data.products.map((p) => [p.id, p.name + " · " + p.stock]),
        ),
      ],
      ["delta", "Unidades (+ o −)", "number"],
      ["reason", "Motivo"],
    ]);
    for (const m of data.movements)
      card(
        m.sku + " · " + (m.delta > 0 ? "+" : "") + m.delta,
        m.reason + " · " + date(m.created_at),
      );
  }
  if (tab === "Clientes") {
    customer();
    for (const c of data.customers)
      card(c.name || "Cliente #" + c.id, c.email).append(
        button("Editar", () => {
          view.replaceChildren();
          customer(c);
          view.append(button("Volver", render));
        }),
      );
  }
  if (tab === "Pedidos") {
    if (!data.orders.length)
      view.append(el("p", "Aún no hay pedidos de prueba."));
    for (const o of data.orders) {
      const a = card(
        "#" + o.id + " · " + statuses[o.status],
        date(o.created_at) + " · " + o.email,
        o.items,
        "Total " + money(o.total) + " · Margen " + money(o.margin),
      );
      const change = (status) => save("order", { id: o.id, status });
      if (o.status === "draft")
        a.append(button("Revisar", () => change("reviewed")));
      if (o.status !== "cancelled")
        a.append(
          button("Cancelar y reponer", () => {
            if (confirm("¿Cancelar la simulación y reponer stock?"))
              return change("cancelled");
          }),
        );
    }
  }
  if (tab === "Agentes") {
    const enabled = Object.fromEntries(
      data.agents.filter((a) => a.enabled).map((a) => [a.id, roles[a.id]]),
    );
    view.append(
      el(
        "p",
        "Asesoría interna. El modo local clasifica la consulta y calcula indicadores por área. No incluyas datos personales ni secretos.",
      ),
    );
    form(
      "Nueva consulta",
      "agent",
      [
        ["agent", "Área", { auto: "Automática", ...enabled }],
        ["question", "Consulta"],
        ["to", "Compartir con", { "": "Sin envío", ...enabled }, true],
      ],
      {},
      { action: "run" },
    );
    for (const t of data.tasks.slice(0, 5))
      card(
        roles[t.agent_id] + " · " + t.payload.engine,
        t.payload.question,
        t.payload.answer,
        JSON.stringify(t.payload.facts),
      );
    for (const m of data.messages) {
      const a = card(roles[m.sender] + " → " + roles[m.recipient], m.body);
      a.append(
        button("Analizar en destino", () =>
          save("agent", {
            agent: m.recipient,
            action: "run",
            question: "Revisar recomendación recibida",
            message: m.id,
          }),
        ),
      );
    }
    for (const a of data.agents)
      form(
        roles[a.id],
        "agent",
        [
          ["enabled", "Habilitado", "checkbox"],
          ["analyze", "Analizar", "checkbox"],
          ["send", "Enviar", "checkbox"],
        ],
        {
          enabled: a.enabled,
          analyze: a.permissions.includes("analyze"),
          send: a.permissions.includes("send"),
        },
        { agent: a.id, action: "configure" },
      );
  }
  if (tab === "Actividad")
    for (const e of data.activity)
      card(
        e.action,
        date(e.created_at) + " · " + e.actor + " · " + (e.entity_ref || ""),
      );
}
async function refresh() {
  data = await api("state");
  workspace.hidden = false;
  login.hidden = true;
  render();
}
login.onsubmit = async (e) => {
  e.preventDefault();
  const token = login.elements.token.value;
  login.reset();
  try {
    await api("login", { token });
    await refresh();
    notice("");
  } catch (e) {
    notice(e.message);
  }
};
refresh().catch(() => lock());
