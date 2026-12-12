Live MCP URL: `https://learn-mcp-step-08.aptech356.workers.dev/mcp`

# Step 08 Notes: Semantic Search (RAG) with pgvector and Workers AI

## What This Server Does
Adds tenant-isolated semantic search (RAG) on top of Step 07's multi-tenant Neon + Hyperdrive + RLS stack:
- **Schema (`db/migrations/0004_pgvector_knowledge.sql`)**: Enables `vector` extension and creates `public.knowledge_chunks` with `embedding vector(1024)`, an HNSW cosine index, and forced RLS (`org_id = current_setting('app.tenant_id', true)`).
- **Embeddings (`src/rag.ts`)**: Uses Cloudflare Workers AI (`@cf/baai/bge-m3`, 1024 dimensions) to embed company documents and user queries.
- **Tools (`src/index.ts`)**:
  - `index_document`: Chunks a document, embeds each chunk with `bge-m3`, and inserts into `knowledge_chunks` under `forTenant`.
  - `search_knowledge` (`readOnlyHint: true`): Runs cosine similarity (`1 - (embedding <=> $2::vector)`) filtered by `minScore` (default `0.45`), returning cited chunks or abstaining when nothing meets the threshold.

## Verification
- `npm run typecheck`: Pass
- `npm run migrate`: Applied `0001`–`0004` on Neon `step-08`
- `npm test`: Passing via Vitest Workers pool (`test/rag.test.ts`, `test/tenancy.test.ts`)
