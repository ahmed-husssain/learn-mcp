import type pg from "pg";

export const QUESTION_NAMES = [
  "monthly_revenue",
  "top_products",
  "best_customers",
  "revenue_by_category",
  "city_sales_breakdown",
  "average_order_value",
  "repeat_customers",
  "low_volume_products",
  "quarterly_revenue",
  "order_count_by_status",
] as const;

export type QuestionName = (typeof QUESTION_NAMES)[number];

export const BUSINESS_QUERIES: Record<
  QuestionName,
  { description: string; sql: string }
> = {
  monthly_revenue: {
    description: "Total paid revenue per month (YYYY-MM)",
    sql: `SELECT to_char(o.order_date, 'YYYY-MM') AS month,
                 SUM(oi.quantity * oi.unit_price)::numeric(12,2) AS revenue
          FROM public.orders o
          JOIN public.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
          WHERE o.org_id = $1 AND o.status = 'paid'
          GROUP BY 1 ORDER BY 1`,
  },
  top_products: {
    description: "Products ranked by paid revenue",
    sql: `SELECT p.sku, p.name, SUM(oi.quantity) AS units_sold,
                 SUM(oi.quantity * oi.unit_price)::numeric(12,2) AS revenue
          FROM public.order_items oi
          JOIN public.orders o ON o.org_id = oi.org_id AND o.id = oi.order_id
          JOIN public.products p ON p.org_id = oi.org_id AND p.id = oi.product_id
          WHERE oi.org_id = $1 AND o.status = 'paid'
          GROUP BY p.sku, p.name ORDER BY revenue DESC`,
  },
  best_customers: {
    description: "Customers ranked by total paid spend",
    sql: `SELECT c.name, c.city, COUNT(DISTINCT o.id) AS orders,
                 SUM(oi.quantity * oi.unit_price)::numeric(12,2) AS total_spend
          FROM public.customers c
          JOIN public.orders o ON o.org_id = c.org_id AND o.customer_id = c.id
          JOIN public.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
          WHERE c.org_id = $1 AND o.status = 'paid'
          GROUP BY c.id, c.name, c.city ORDER BY total_spend DESC`,
  },
  revenue_by_category: {
    description: "Paid revenue grouped by product category",
    sql: `SELECT cat.name AS category,
                 SUM(oi.quantity * oi.unit_price)::numeric(12,2) AS revenue
          FROM public.order_items oi
          JOIN public.orders o ON o.org_id = oi.org_id AND o.id = oi.order_id
          JOIN public.products p ON p.org_id = oi.org_id AND p.id = oi.product_id
          JOIN public.categories cat ON cat.org_id = p.org_id AND cat.id = p.category_id
          WHERE oi.org_id = $1 AND o.status = 'paid'
          GROUP BY cat.name ORDER BY revenue DESC`,
  },
  city_sales_breakdown: {
    description: "Paid revenue by customer city (normalized)",
    sql: `SELECT c.city, COUNT(DISTINCT o.id) AS orders,
                 SUM(oi.quantity * oi.unit_price)::numeric(12,2) AS revenue
          FROM public.customers c
          JOIN public.orders o ON o.org_id = c.org_id AND o.customer_id = c.id
          JOIN public.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
          WHERE c.org_id = $1 AND o.status = 'paid'
          GROUP BY c.city ORDER BY revenue DESC`,
  },
  average_order_value: {
    description: "Average order value across paid orders",
    sql: `SELECT COUNT(*) AS paid_orders,
                 AVG(order_total)::numeric(12,2) AS avg_order_value
          FROM (
            SELECT o.id, SUM(oi.quantity * oi.unit_price) AS order_total
            FROM public.orders o
            JOIN public.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
            WHERE o.org_id = $1 AND o.status = 'paid'
            GROUP BY o.id
          ) t`,
  },
  repeat_customers: {
    description: "Customers with 2 or more orders",
    sql: `SELECT c.name, c.email, COUNT(o.id) AS order_count
          FROM public.customers c
          JOIN public.orders o ON o.org_id = c.org_id AND o.customer_id = c.id
          WHERE c.org_id = $1
          GROUP BY c.id, c.name, c.email
          HAVING COUNT(o.id) >= 2 ORDER BY order_count DESC`,
  },
  low_volume_products: {
    description: "Products with fewest units sold",
    sql: `SELECT p.sku, p.name, COALESCE(SUM(oi.quantity), 0) AS units_sold
          FROM public.products p
          LEFT JOIN public.order_items oi ON oi.org_id = p.org_id AND oi.product_id = p.id
          WHERE p.org_id = $1
          GROUP BY p.id, p.sku, p.name ORDER BY units_sold ASC`,
  },
  quarterly_revenue: {
    description: "Paid revenue per quarter",
    sql: `SELECT to_char(o.order_date, 'YYYY-"Q"Q') AS quarter,
                 SUM(oi.quantity * oi.unit_price)::numeric(12,2) AS revenue
          FROM public.orders o
          JOIN public.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
          WHERE o.org_id = $1 AND o.status = 'paid'
          GROUP BY 1 ORDER BY 1`,
  },
  order_count_by_status: {
    description: "Order count grouped by status (paid, pending, cancelled)",
    sql: `SELECT status, COUNT(*) AS order_count
          FROM public.orders
          WHERE org_id = $1
          GROUP BY status ORDER BY order_count DESC`,
  },
};

/**
 * Lazily copies the 'demo-stockroom' dataset into a newly signed-in user's
 * company (`orgId`) once, so new accounts have realistic data immediately.
 * ponytail: one-time tenant bootstrap inside a single transaction.
 */
export async function ensureTenantSeeded(
  client: pg.Client,
  orgId: string,
): Promise<void> {
  const { rows } = await client.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM public.orders WHERE org_id = $1",
    [orgId],
  );
  if (Number(rows[0]?.count ?? 0) > 0) return;

  await client.query("BEGIN");
  try {
    await client.query(
      `INSERT INTO public.customers (org_id, id, name, email, city)
       SELECT $1, id, name, email, city FROM public.customers WHERE org_id = 'demo-stockroom' ON CONFLICT DO NOTHING`,
      [orgId],
    );
    await client.query(
      `INSERT INTO public.categories (org_id, id, name)
       SELECT $1, id, name FROM public.categories WHERE org_id = 'demo-stockroom' ON CONFLICT DO NOTHING`,
      [orgId],
    );
    await client.query(
      `INSERT INTO public.products (org_id, id, category_id, sku, name, catalog_price)
       SELECT $1, id, category_id, sku, name, catalog_price FROM public.products WHERE org_id = 'demo-stockroom' ON CONFLICT DO NOTHING`,
      [orgId],
    );
    await client.query(
      `INSERT INTO public.orders (org_id, id, customer_id, order_date, status)
       SELECT $1, id, customer_id, order_date, status FROM public.orders WHERE org_id = 'demo-stockroom' ON CONFLICT DO NOTHING`,
      [orgId],
    );
    await client.query(
      `INSERT INTO public.order_items (org_id, order_id, product_id, quantity, unit_price)
       SELECT $1, order_id, product_id, quantity, unit_price FROM public.order_items WHERE org_id = 'demo-stockroom' ON CONFLICT DO NOTHING`,
      [orgId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
}
