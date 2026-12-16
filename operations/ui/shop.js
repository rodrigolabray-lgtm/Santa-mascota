const demo = Object.freeze(
  [
    {
      id: "mouse",
      name: "Santa Hunt Mouse",
      desc: "Proyección interactiva de ratón",
      price: 24990,
    },
    {
      id: "aqua",
      name: "Santa Hunt Aqua",
      desc: "Proyección interactiva de pez",
      price: 24990,
    },
    {
      id: "wild",
      name: "Santa Hunt Wild",
      desc: "Proyección interactiva de presas",
      price: 24990,
    },
  ].map(Object.freeze),
);
let products = demo;
let key = crypto.randomUUID(),
  signature = "";
const categories = [
  "Inicio",
  "Smart Play",
  "Smart Feed",
  "Smart Care",
  "Smart Connect",
  "Smart Home",
];
const $ = (id) => document.getElementById(id),
  money = (n) =>
    new Intl.NumberFormat("es-CL", {
      style: "currency",
      currency: "CLP",
    }).format(n);
let category = "Inicio",
  onlyFavorites = false;
const favorites = new Set(),
  cart = new Map();
function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function btn(text, fn, cls) {
  const e = el("button", text, cls);
  e.type = "button";
  e.addEventListener("click", fn);
  return e;
}
function select(c) {
  category = c;
  onlyFavorites = false;
  render();
}
for (const c of categories) {
  $("nav").append(btn(c, () => select(c)));
  if (c !== "Inicio") $("categories").append(btn(c, () => select(c)));
}
function render() {
  const q = $("search").value.trim().toLocaleLowerCase("es");
  $("products").replaceChildren();
  $("heading").textContent = onlyFavorites
    ? "Tus favoritos"
    : category === "Inicio"
      ? "🐾 Productos destacados"
      : category;
  for (const p of products.filter(
    (p) =>
      (category === "Inicio" || category === (p.category ?? "Smart Play")) &&
      (!onlyFavorites || favorites.has(p.id)) &&
      (p.name + " " + p.desc + " " + (p.category ?? "Smart Play"))
        .toLowerCase()
        .includes(q),
  )) {
    const card = el("article", undefined, "product"),
      img = el("img");
    img.referrerPolicy = "no-referrer";
    img.src = p.image_url || images[p.id] || images.logo;
    img.addEventListener(
      "error",
      () => {
        img.src = images.logo;
      },
      { once: true },
    );
    img.alt = p.name + " — imagen conceptual";
    const actions = el("div", undefined, "actions");
    const f = btn(favorites.has(p.id) ? "♥" : "♡", () => {
      favorites.has(p.id) ? favorites.delete(p.id) : favorites.add(p.id);
      render();
    });
    f.setAttribute("aria-label", "Favorito " + p.name);
    f.setAttribute("aria-pressed", String(favorites.has(p.id)));
    actions.append(
      btn(
        "Agregar al carrito",
        () => {
          cart.set(
            p.id,
            Math.min(p.stock ?? 99, 99, (cart.get(p.id) || 0) + 1),
          );
          update();
          $("status").textContent = p.name + " agregado al carrito";
        },
        "orange",
      ),
      f,
    );
    if (p.stock === 0) {
      actions.firstChild.disabled = true;
      actions.firstChild.textContent = "Agotado";
    }
    card.append(
      img,
      el("h3", p.name),
      el("p", p.desc),
      el("p", money(p.price) + (p.stock === 0 ? " · Agotado" : ""), "price"),
      actions,
    );
    $("products").append(card);
  }
  if (!$("products").children.length)
    $("products").append(
      el("p", "No hay productos disponibles en esta selección."),
    );
  $("favorites").setAttribute("aria-pressed", String(onlyFavorites));
}
function update() {
  const next = JSON.stringify([...cart]);
  if (signature !== next) {
    signature = next;
    key = crypto.randomUUID();
  }
  localStorage.setItem("sm-cart", JSON.stringify([...cart]));
  let count = 0,
    total = 0;
  $("items").replaceChildren();
  for (const p of products) {
    const n = cart.get(p.id) || 0;
    if (!n) continue;
    count += n;
    total += n * p.price;
    const line = el("div", undefined, "line");
    line.append(
      el("span", p.name + " × " + n),
      btn("−", () => {
        if (n === 1) cart.delete(p.id);
        else cart.set(p.id, n - 1);
        update();
      }),
      btn("+", () => {
        cart.set(p.id, Math.min(p.stock ?? 99, 99, n + 1));
        update();
      }),
    );
    $("items").append(line);
  }
  $("count").textContent = String(count);
  $("total").textContent = "Total referencial: " + money(total);
  submit.disabled = !count || products === demo;
  if (!count) $("items").append(el("p", "Tu carrito está vacío."));
}
$("search").addEventListener("input", render);
$("favorites").addEventListener("click", () => {
  onlyFavorites = !onlyFavorites;
  category = "Inicio";
  render();
});
$("cart").addEventListener("click", () => {
  update();
  $("basket").showModal();
});
$("close").addEventListener("click", () => $("basket").close());
$("discover").addEventListener("click", () => {
  select("Smart Play");
  $("heading").scrollIntoView();
});
const email = el("input");
email.type = "email";
email.placeholder = "Correo de prueba";
email.setAttribute("aria-label", "Correo de prueba");
const receipt = el("p");
receipt.setAttribute("role", "status");
const submit = btn(
  "Crear pedido de prueba",
  async () => {
    if (!email.value || !email.checkValidity()) {
      receipt.textContent = "Ingresa un correo de prueba válido.";
      return;
    }
    const items = products
      .filter((p) => cart.get(p.id))
      .map((p) => ({ id: p.id, qty: cart.get(p.id), price: p.price }));
    submit.disabled = true;
    const controls = [
      ...$("basket").querySelectorAll("#items button, #close, input"),
    ];
    controls.forEach((c) => (c.disabled = true));
    try {
      const response = await fetch("/api/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, email: email.value, items }),
      });
      const result = await response.json();
      if (!response.ok) {
        receipt.textContent = result.error;
        return;
      }
      cart.clear();
      update();
      email.value = "";
      receipt.textContent =
        "Pedido de prueba #" + result.id + " registrado. Sin cobro.";
      await load();
    } catch {
      receipt.textContent =
        "No se pudo verificar el pedido. Reintenta sin cambiar el carrito.";
    } finally {
      controls.forEach((c) => (c.disabled = false));
      submit.disabled = !cart.size || products === demo;
    }
  },
  "orange",
);
$("close").before(email, submit, receipt);
async function load() {
  try {
    const res = await fetch("/api/catalog");
    if (!res.ok) throw Error();
    const data = await res.json();
    products = data.products.length
      ? data.products.map((p) => ({
          ...p,
          desc: p.description,
          price: Number(p.price_clp),
        }))
      : demo;
    const saved = new Map(JSON.parse(localStorage.getItem("sm-cart") || "[]"));
    cart.clear();
    for (const p of products) {
      const n = saved.get(p.id);
      if (Number.isInteger(n) && n > 0 && p.stock !== 0)
        cart.set(p.id, Math.min(n, p.stock ?? 99, 99));
    }
  } catch {
    $("status").textContent = "Catálogo temporalmente no disponible.";
  }
  email.hidden = submit.hidden = products === demo;
  if (products === demo)
    $("heading").nextElementSibling.textContent =
      "Vista previa con precios de ejemplo. Sin pedidos disponibles.";
  render();
  update();
}
load();
