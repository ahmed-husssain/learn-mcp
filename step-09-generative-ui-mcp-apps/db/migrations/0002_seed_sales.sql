-- Realistic 1-year Stockroom distributor sample data for demo tenant.
-- Note: staging.flat_sales includes deliberate anomalies:
--   1. Karachi Foods appears with two cities ('Karachi' and 'Lahore') -> update anomaly.
--   2. ORD-1003 has a multi-product cell ('Cooking Oil 5L, Basmati Rice 10kg') -> breaks 1NF.

INSERT INTO staging.flat_sales
  (org_id, order_code, order_date, order_status, customer_name, customer_email, customer_city, product_cell, category_name, quantity, unit_price)
VALUES
  ('demo-stockroom', 'ORD-1001', '2026-01-14', 'paid',      'Karachi Foods',    'ali@karachifoods.pk',  'Karachi',   'Cooking Oil 5L',                    'Edible Oils', 20, 2400.00),
  ('demo-stockroom', 'ORD-1001', '2026-01-14', 'paid',      'Karachi Foods',    'ali@karachifoods.pk',  'Karachi',   'Basmati Rice 10kg',                 'Grains',      15, 3200.00),
  ('demo-stockroom', 'ORD-1002', '2026-02-09', 'paid',      'Lahore Mart',      'sara@lahoremart.pk',   'Lahore',    'Sugar 50kg Bag',                    'Staples',     10, 6800.00),
  ('demo-stockroom', 'ORD-1003', '2026-03-18', 'paid',      'Karachi Foods',    'ali@karachifoods.pk',  'Lahore',    'Cooking Oil 5L, Basmati Rice 10kg', 'Edible Oils',  8, 2450.00),
  ('demo-stockroom', 'ORD-1004', '2026-04-22', 'paid',      'Islamabad Cash',   'omar@isbcash.pk',      'Islamabad', 'Black Tea 1kg',                     'Beverages',   30, 1450.00),
  ('demo-stockroom', 'ORD-1005', '2026-05-11', 'paid',      'Multan Traders',   'hina@multantraders.pk','Multan',    'Wheat Flour 20kg',                  'Grains',      25, 2100.00),
  ('demo-stockroom', 'ORD-1006', '2026-06-19', 'pending',   'Lahore Mart',      'sara@lahoremart.pk',   'Lahore',    'Cooking Oil 5L',                    'Edible Oils', 12, 2500.00),
  ('demo-stockroom', 'ORD-1007', '2026-07-07', 'paid',      'Peshawar Supply',  'bilal@peshawar.pk',    'Peshawar',  'Red Chili Powder 5kg',              'Spices',      14, 1900.00),
  ('demo-stockroom', 'ORD-1008', '2026-08-25', 'paid',      'Karachi Foods',    'ali@karachifoods.pk',  'Karachi',   'Sugar 50kg Bag',                    'Staples',     18, 6950.00),
  ('demo-stockroom', 'ORD-1009', '2026-09-12', 'cancelled', 'Multan Traders',   'hina@multantraders.pk','Multan',    'Black Tea 1kg',                     'Beverages',   10, 1450.00),
  ('demo-stockroom', 'ORD-1010', '2026-10-03', 'paid',      'Islamabad Cash',   'omar@isbcash.pk',      'Islamabad', 'Basmati Rice 10kg',                 'Grains',      22, 3300.00),
  ('demo-stockroom', 'ORD-1011', '2026-11-19', 'paid',      'Lahore Mart',      'sara@lahoremart.pk',   'Lahore',    'Wheat Flour 20kg',                  'Grains',      40, 2150.00),
  ('demo-stockroom', 'ORD-1012', '2026-12-01', 'paid',      'Karachi Foods',    'ali@karachifoods.pk',  'Karachi',   'Cooking Oil 5L',                    'Edible Oils', 35, 2550.00);

-- Normalize into 3NF for demo-stockroom
INSERT INTO public.customers (org_id, id, name, email, city) VALUES
  ('demo-stockroom', 'cust-1', 'Karachi Foods',   'ali@karachifoods.pk',   'Karachi'),
  ('demo-stockroom', 'cust-2', 'Lahore Mart',     'sara@lahoremart.pk',    'Lahore'),
  ('demo-stockroom', 'cust-3', 'Islamabad Cash',  'omar@isbcash.pk',       'Islamabad'),
  ('demo-stockroom', 'cust-4', 'Multan Traders',  'hina@multantraders.pk', 'Multan'),
  ('demo-stockroom', 'cust-5', 'Peshawar Supply', 'bilal@peshawar.pk',     'Peshawar')
ON CONFLICT DO NOTHING;

INSERT INTO public.categories (org_id, id, name) VALUES
  ('demo-stockroom', 'cat-1', 'Edible Oils'),
  ('demo-stockroom', 'cat-2', 'Grains'),
  ('demo-stockroom', 'cat-3', 'Staples'),
  ('demo-stockroom', 'cat-4', 'Beverages'),
  ('demo-stockroom', 'cat-5', 'Spices')
ON CONFLICT DO NOTHING;

INSERT INTO public.products (org_id, id, category_id, sku, name, catalog_price) VALUES
  ('demo-stockroom', 'prod-1', 'cat-1', 'OIL-5L',   'Cooking Oil 5L',       2550.00),
  ('demo-stockroom', 'prod-2', 'cat-2', 'RICE-10K', 'Basmati Rice 10kg',    3300.00),
  ('demo-stockroom', 'prod-3', 'cat-3', 'SUG-50K',  'Sugar 50kg Bag',       6950.00),
  ('demo-stockroom', 'prod-4', 'cat-4', 'TEA-1K',   'Black Tea 1kg',        1450.00),
  ('demo-stockroom', 'prod-5', 'cat-2', 'FLR-20K',  'Wheat Flour 20kg',     2150.00),
  ('demo-stockroom', 'prod-6', 'cat-5', 'CHL-5K',   'Red Chili Powder 5kg', 1900.00)
ON CONFLICT DO NOTHING;

INSERT INTO public.orders (org_id, id, customer_id, order_date, status) VALUES
  ('demo-stockroom', 'ORD-1001', 'cust-1', '2026-01-14', 'paid'),
  ('demo-stockroom', 'ORD-1002', 'cust-2', '2026-02-09', 'paid'),
  ('demo-stockroom', 'ORD-1003', 'cust-1', '2026-03-18', 'paid'),
  ('demo-stockroom', 'ORD-1004', 'cust-3', '2026-04-22', 'paid'),
  ('demo-stockroom', 'ORD-1005', 'cust-4', '2026-05-11', 'paid'),
  ('demo-stockroom', 'ORD-1006', 'cust-2', '2026-06-19', 'pending'),
  ('demo-stockroom', 'ORD-1007', 'cust-5', '2026-07-07', 'paid'),
  ('demo-stockroom', 'ORD-1008', 'cust-1', '2026-08-25', 'paid'),
  ('demo-stockroom', 'ORD-1009', 'cust-4', '2026-09-12', 'cancelled'),
  ('demo-stockroom', 'ORD-1010', 'cust-3', '2026-10-03', 'paid'),
  ('demo-stockroom', 'ORD-1011', 'cust-2', '2026-11-19', 'paid'),
  ('demo-stockroom', 'ORD-1012', 'cust-1', '2026-12-01', 'paid')
ON CONFLICT DO NOTHING;

-- ORD-1003 split into 2 atomic rows (1NF fix) with historical sale unit_price preserved.
INSERT INTO public.order_items (org_id, order_id, product_id, quantity, unit_price) VALUES
  ('demo-stockroom', 'ORD-1001', 'prod-1', 20, 2400.00),
  ('demo-stockroom', 'ORD-1001', 'prod-2', 15, 3200.00),
  ('demo-stockroom', 'ORD-1002', 'prod-3', 10, 6800.00),
  ('demo-stockroom', 'ORD-1003', 'prod-1',  8, 2450.00),
  ('demo-stockroom', 'ORD-1003', 'prod-2',  5, 3200.00),
  ('demo-stockroom', 'ORD-1004', 'prod-4', 30, 1450.00),
  ('demo-stockroom', 'ORD-1005', 'prod-5', 25, 2100.00),
  ('demo-stockroom', 'ORD-1006', 'prod-1', 12, 2500.00),
  ('demo-stockroom', 'ORD-1007', 'prod-6', 14, 1900.00),
  ('demo-stockroom', 'ORD-1008', 'prod-3', 18, 6950.00),
  ('demo-stockroom', 'ORD-1009', 'prod-4', 10, 1450.00),
  ('demo-stockroom', 'ORD-1010', 'prod-2', 22, 3300.00),
  ('demo-stockroom', 'ORD-1011', 'prod-5', 40, 2150.00),
  ('demo-stockroom', 'ORD-1012', 'prod-1', 35, 2550.00)
ON CONFLICT DO NOTHING;
