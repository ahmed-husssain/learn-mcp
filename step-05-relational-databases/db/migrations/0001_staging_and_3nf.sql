-- Staging flat table (deliberately unnormalized to demonstrate 1NF/2NF/3NF anomalies)
CREATE SCHEMA IF NOT EXISTS staging;

CREATE TABLE IF NOT EXISTS staging.flat_sales (
  row_id serial PRIMARY KEY,
  org_id text NOT NULL,
  order_code text NOT NULL,
  order_date date NOT NULL,
  order_status text NOT NULL,
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  customer_city text NOT NULL,
  product_cell text NOT NULL,
  category_name text NOT NULL,
  quantity integer NOT NULL,
  unit_price numeric(12, 2) NOT NULL
);

-- Normalized 3NF tables: every key includes org_id so no tenant can reference another tenant's rows.
CREATE TABLE IF NOT EXISTS public.customers (
  org_id text NOT NULL,
  id text NOT NULL,
  name text NOT NULL,
  email text NOT NULL,
  city text NOT NULL,
  PRIMARY KEY (org_id, id),
  UNIQUE (org_id, email)
);

CREATE TABLE IF NOT EXISTS public.categories (
  org_id text NOT NULL,
  id text NOT NULL,
  name text NOT NULL,
  PRIMARY KEY (org_id, id),
  UNIQUE (org_id, name)
);

CREATE TABLE IF NOT EXISTS public.products (
  org_id text NOT NULL,
  id text NOT NULL,
  category_id text NOT NULL,
  sku text NOT NULL,
  name text NOT NULL,
  catalog_price numeric(12, 2) NOT NULL CHECK (catalog_price >= 0),
  PRIMARY KEY (org_id, id),
  UNIQUE (org_id, sku),
  FOREIGN KEY (org_id, category_id) REFERENCES public.categories (org_id, id)
);

CREATE TABLE IF NOT EXISTS public.orders (
  org_id text NOT NULL,
  id text NOT NULL,
  customer_id text NOT NULL,
  order_date date NOT NULL,
  status text NOT NULL CHECK (status IN ('paid', 'pending', 'cancelled')),
  PRIMARY KEY (org_id, id),
  FOREIGN KEY (org_id, customer_id) REFERENCES public.customers (org_id, id)
);

-- unit_price is copied on purpose so catalog price updates never rewrite historical sales.
CREATE TABLE IF NOT EXISTS public.order_items (
  org_id text NOT NULL,
  order_id text NOT NULL,
  product_id text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (org_id, order_id, product_id),
  FOREIGN KEY (org_id, order_id) REFERENCES public.orders (org_id, id) ON DELETE CASCADE,
  FOREIGN KEY (org_id, product_id) REFERENCES public.products (org_id, id)
);
