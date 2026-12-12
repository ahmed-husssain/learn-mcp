import type pg from "pg";

const EMBED_MODEL = "@cf/baai/bge-m3";

export function chunkText(text: string, maxChars = 450): string[] {
  const clean = text.trim();
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  for (let i = 0; i < clean.length; i += maxChars - 50) {
    chunks.push(clean.slice(i, i + maxChars).trim());
  }
  return chunks.filter(Boolean);
}

export function toPgVector(vec: number[]): string {
  return `[${vec.join(",")}]`;
}

export async function embedText(env: Env, text: string): Promise<number[]> {
  const ai = (env as Env & { AI: Ai }).AI;
  const res = (await ai.run(EMBED_MODEL, { text: [text] })) as {
    data?: number[][];
  };
  const vec = res.data?.[0];
  if (!vec || vec.length !== 1024) {
    throw new Error("Workers AI embedding failed or returned unexpected dimensions.");
  }
  return vec;
}

const STARTER_DOCS: Array<{ title: string; content: string }> = [
  {
    title: "Return & Spoilage Policy",
    content:
      "Damaged or expired edible oil and grain cartons must be reported within 48 hours of delivery with a photo. Approved claims receive a 100% credit note on the next invoice; cash refunds are not issued for opened bags.",
  },
  {
    title: "Wholesale Credit Terms",
    content:
      "Verified distributors receive Net-15 credit up to PKR 500,000. Orders exceeding the credit limit or overdue by more than 7 days require advance bank transfer before dispatch.",
  },
  {
    title: "Delivery SLA & Late Dispatch",
    content:
      "Same-city deliveries in Karachi, Lahore, and Islamabad arrive within 24 hours. Inter-city freight takes 48-72 hours. If a confirmed paid order is delayed beyond 72 hours, the customer gets a 5% shipping waiver.",
  },
];

export async function ensureKnowledgeSeeded(
  env: Env,
  client: pg.Client,
  orgId: string,
): Promise<void> {
  const { rows } = await client.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM public.knowledge_chunks WHERE org_id = $1",
    [orgId],
  );
  if (Number(rows[0]?.count ?? 0) > 0) return;

  for (const doc of STARTER_DOCS) {
    const vec = await embedText(env, `${doc.title}\n${doc.content}`);
    await client.query(
      `INSERT INTO public.knowledge_chunks (org_id, id, doc_title, chunk_index, content, embedding)
       VALUES ($1, $2, $3, 0, $4, $5::vector)`,
      [orgId, crypto.randomUUID(), doc.title, doc.content, toPgVector(vec)],
    );
  }
}
