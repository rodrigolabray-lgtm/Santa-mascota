ALTER TABLE products
 ADD COLUMN stock integer NOT NULL DEFAULT 0 CHECK(stock>=0),
 ADD COLUMN cost_clp integer NOT NULL DEFAULT 0 CHECK(cost_clp>=0),
 ADD COLUMN freight_clp integer NOT NULL DEFAULT 0 CHECK(freight_clp>=0),
 ADD COLUMN description text NOT NULL DEFAULT '',
 ADD COLUMN revision integer NOT NULL DEFAULT 1,
 ADD COLUMN cj_pid text, ADD COLUMN cj_variant text,
 ADD CONSTRAINT available_price CHECK(status!='active' OR (price_clp IS NOT NULL AND price_clp>0));
ALTER TABLE customers ADD COLUMN name text NOT NULL DEFAULT '';
ALTER TABLE orders DROP CONSTRAINT orders_status_check,
 ADD CONSTRAINT orders_status_check CHECK(status IN ('draft','reviewed','cancelled')),
 ADD COLUMN request_id uuid UNIQUE,
 ADD COLUMN fingerprint text;
ALTER TABLE order_items ADD COLUMN unit_cost_clp bigint NOT NULL DEFAULT 0,
 ADD COLUMN title text NOT NULL DEFAULT '';
CREATE TABLE stock_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 product_id bigint NOT NULL REFERENCES products, delta integer NOT NULL,
 reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE agent_messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 sender text NOT NULL REFERENCES agents, recipient text NOT NULL REFERENCES agents,
 task_id bigint NOT NULL REFERENCES agent_tasks, body text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), CHECK(sender<>recipient)
);
CREATE TABLE revoked_permissions (
 agent_id text REFERENCES agents, capability text NOT NULL, PRIMARY KEY(agent_id,capability)
);
INSERT INTO agent_permissions SELECT id,'analyze' FROM agents
UNION ALL SELECT id,'send' FROM agents ON CONFLICT DO NOTHING;
