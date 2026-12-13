import type pg from "pg";

export const SUMMARY_GROUPS = ["month", "product", "customer"] as const;
export type SummaryGroup = (typeof SUMMARY_GROUPS)[number];

export const SUMMARY_QUERIES: Record<SummaryGroup, string> = {
  month: `SELECT to_char(o.order_date, 'YYYY-MM') AS label,
                 COUNT(DISTINCT o.id)::int AS orders,
                 SUM(oi.quantity * oi.unit_price)::numeric(12,2) AS revenue
          FROM public.orders o
          JOIN public.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
          WHERE o.org_id = $1 AND o.status = 'paid'
          GROUP BY 1 ORDER BY 1`,
  product: `SELECT p.name AS label,
                   SUM(oi.quantity)::int AS units,
                   SUM(oi.quantity * oi.unit_price)::numeric(12,2) AS revenue
            FROM public.order_items oi
            JOIN public.orders o ON o.org_id = oi.org_id AND o.id = oi.order_id
            JOIN public.products p ON p.org_id = oi.org_id AND p.id = oi.product_id
            WHERE oi.org_id = $1 AND o.status = 'paid'
            GROUP BY p.name ORDER BY revenue DESC`,
  customer: `SELECT c.name AS label,
                    COUNT(DISTINCT o.id)::int AS orders,
                    SUM(oi.quantity * oi.unit_price)::numeric(12,2) AS revenue
             FROM public.customers c
             JOIN public.orders o ON o.org_id = c.org_id AND o.customer_id = c.id
             JOIN public.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
             WHERE c.org_id = $1 AND o.status = 'paid'
             GROUP BY c.name ORDER BY revenue DESC`,
};

/**
 * Seeds starter Stockroom rows for `orgId` inside the active RLS transaction
 * (uses VALUES rather than reading another org's rows, so FORCE RLS passes).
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

  await client.query(
    `INSERT INTO public.customers (org_id, id, name, email, city) VALUES
      ($1, 'cust-1', 'Karachi Foods',   'ali@karachifoods.pk',   'Karachi'),
      ($1, 'cust-2', 'Lahore Mart',     'sara@lahoremart.pk',    'Lahore'),
      ($1, 'cust-3', 'Islamabad Cash',  'omar@isbcash.pk',       'Islamabad')
     ON CONFLICT DO NOTHING`,
    [orgId],
  );
  await client.query(
    `INSERT INTO public.categories (org_id, id, name) VALUES
      ($1, 'cat-1', 'Edible Oils'),
      ($1, 'cat-2', 'Grains'),
      ($1, 'cat-3', 'Staples')
     ON CONFLICT DO NOTHING`,
    [orgId],
  );
  await client.query(
    `INSERT INTO public.products (org_id, id, category_id, sku, name, catalog_price) VALUES
      ($1, 'prod-1', 'cat-1', 'OIL-5L',   'Cooking Oil 5L',    2550.00),
      ($1, 'prod-2', 'cat-2', 'RICE-10K', 'Basmati Rice 10kg', 3300.00),
      ($1, 'prod-3', 'cat-3', 'SUG-50K',  'Sugar 50kg Bag',    6950.00)
     ON CONFLICT DO NOTHING`,
    [orgId],
  );
  await client.query(
    `INSERT INTO public.orders (org_id, id, customer_id, order_date, status) VALUES
      ($1, 'ORD-1001', 'cust-1', '2026-01-14', 'paid'),
      ($1, 'ORD-1002', 'cust-2', '2026-02-09', 'paid'),
      ($1, 'ORD-1003', 'cust-3', '2026-03-18', 'pending')
     ON CONFLICT DO NOTHING`,
    [orgId],
  );
  await client.query(
    `INSERT INTO public.order_items (org_id, order_id, product_id, quantity, unit_price) VALUES
      ($1, 'ORD-1001', 'prod-1', 20, 2400.00),
      ($1, 'ORD-1002', 'prod-3', 10, 6800.00),
      ($1, 'ORD-1003', 'prod-2', 15, 3300.00)
     ON CONFLICT DO NOTHING`,
    [orgId],
  );
}
