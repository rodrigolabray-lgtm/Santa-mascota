export async function state(db) {
  const queries = {
    products:
      "SELECT *, price_clp-cost_clp-freight_clp AS margin FROM products ORDER BY id",
    customers: "SELECT id,name,email FROM customers ORDER BY id DESC",
    orders: `SELECT o.id,o.status,o.created_at,c.email,
 sum(i.quantity*i.unit_price_clp) AS total,
 sum(i.quantity*(i.unit_price_clp-i.unit_cost_clp)) AS margin,
 string_agg(i.title||' × '||i.quantity,', ' ORDER BY i.product_id) AS items
 FROM orders o JOIN order_items i ON i.order_id=o.id JOIN customers c ON c.id=o.customer_id GROUP BY o.id,c.email ORDER BY o.id DESC`,
    agents: `SELECT a.*,array(SELECT capability FROM agent_permissions WHERE agent_id=a.id EXCEPT SELECT capability FROM revoked_permissions WHERE agent_id=a.id) AS permissions FROM agents a ORDER BY id`,
    tasks: "SELECT * FROM agent_tasks ORDER BY id DESC LIMIT 50",
    messages: "SELECT * FROM agent_messages ORDER BY id DESC LIMIT 50",
    activity: "SELECT * FROM audit_events ORDER BY id DESC LIMIT 100",
    movements:
      "SELECT s.*,p.sku FROM stock_events s JOIN products p ON p.id=s.product_id ORDER BY s.id DESC LIMIT 50",
  };
  const result = {};
  for (const [k, sql] of Object.entries(queries))
    result[k] = (await db.query(sql)).rows;
  return result;
}
