-- Santa Mascota operations core: initial PostgreSQL schema.
BEGIN;
CREATE TABLE products (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 sku text UNIQUE NOT NULL, name text NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','verified','active','archived')),
 price_clp bigint CHECK(price_clp >= 0), supplier_ref text,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE customers (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 email text UNIQUE NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE orders (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 customer_id bigint NOT NULL REFERENCES customers(id),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE order_items (
 order_id bigint REFERENCES orders(id), product_id bigint REFERENCES products(id),
 quantity integer NOT NULL CHECK(quantity > 0),
 unit_price_clp bigint NOT NULL CHECK(unit_price_clp >= 0),
 PRIMARY KEY(order_id,product_id)
);
CREATE TABLE agents (
 id text PRIMARY KEY, enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE agent_permissions (
 agent_id text REFERENCES agents(id), capability text NOT NULL,
 PRIMARY KEY(agent_id,capability)
);
CREATE TABLE agent_tasks (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 agent_id text NOT NULL REFERENCES agents(id),
 capability text NOT NULL, payload jsonb NOT NULL DEFAULT '{}',
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','running','done','failed','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(agent_id,capability) REFERENCES agent_permissions(agent_id,capability)
);
CREATE TABLE audit_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor text NOT NULL, action text NOT NULL, entity_ref text,
 created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO agents(id) VALUES ('administrator'),('support'),('sales'),('logistics'),('marketing'),('finance'),('security');
INSERT INTO products(sku,name) VALUES ('SM-HUNT','Santa Hunt'),('SM-FETCH','Santa Fetch'),('SM-MOTION','Santa Motion');
COMMIT;
