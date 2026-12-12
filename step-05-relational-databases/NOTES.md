Live MCP URL: `https://learn-mcp-step-05.aptech356.workers.dev/mcp`

# Step 05 Notes: Relational Databases & Normal Forms with Neon

## What This Server Does
Connects the authenticated MCP server (Better Auth + D1 `learn-mcp-step-05-auth`) to **Neon Postgres** (`pg` driver) with 3 read-only, fixed-SQL tools scoped to `tenant.orgId`:
- `describe_schema`: Lists columns across `staging.flat_sales` and the 3NF `public` tables.
- `answer_business_question`: Runs 1 of 10 predefined parameterized queries (`$1 = orgId`), never accepting raw SQL.
- `compare_designs`: Exposes city & 1NF multi-product anomalies in `staging.flat_sales` vs. the normalized 3NF tables.

## Normalization Walkthrough (1NF -> 2NF -> 3NF)
- **Staging (`staging.flat_sales`)**: Flat spreadsheet with repeating customer details (Karachi Foods has both `Karachi` and `Lahore`) and comma-separated products (`Cooking Oil 5L, Basmati Rice 10kg` in `ORD-1003`).
- **1NF**: Atomic cells — `ORD-1003` split into individual rows in `order_items`.
- **2NF & 3NF**: Separated `customers`, `categories`, `products`, `orders`, and `order_items`, each with composite `(org_id, id)` primary & foreign keys for strict tenant isolation.
- **Intentional Denormalization**: `order_items.unit_price` is copied at sale time so catalog price changes never alter historical revenue.

```mermaid
erDiagram
  categories ||--o{ products : "org_id, category_id"
  customers ||--o{ orders : "org_id, customer_id"
  orders ||--o{ order_items : "org_id, order_id"
  products ||--o{ order_items : "org_id, product_id"
```

## Verification
- `npm run typecheck`: Pass
- `npm run migrate`: Applied `0001_staging_and_3nf.sql` & `0002_seed_sales.sql` to Neon `step-05`
- `npm test`: 2/2 passing via Vitest Workers pool
