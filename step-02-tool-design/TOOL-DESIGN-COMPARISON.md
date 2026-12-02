# Tool Design Comparison: Good vs. Bad (`step-02-tool-design`)

## Bad Design (`src/bad-tool-example.ts`)
- **Name**: `do_note` — ambiguous; the model cannot tell if it reads, creates, or deletes.
- **Description**: Missing — the model has to guess when to use it.
- **Input Schema**: `action?: string`, `data?: string` — no required fields, no enum, no length limits. The model frequently passes wrong keys or empty strings.
- **Annotations**: None — Claude/ChatGPT cannot distinguish safe read calls from destructive deletes.
- **Errors**: `throw new Error("bad input")` — opaque failure with no hint on how to recover.

## Good Design (`src/index.ts`)
- **Split by intent**: `list_notes`, `get_note`, `create_note`, `delete_note` — each tool has one clear job.
- **Descriptions as prompts**: Explicitly tells the model when to use each tool (e.g., *"Call `list_notes` first when you need to find a note ID"*).
- **Tight Zod schemas**: Required fields, `.trim().min(1).max(...)`, and `NoteCategory` enum (`call | follow_up | pricing | issue | general`).
- **Annotations**: `readOnlyHint: true` on `list_notes` / `get_note`, `destructiveHint: true` on `delete_note` so hosts prompt the user before deleting.
- **Structured output + recoverable errors**: Returns `structuredContent` alongside text, and missing-ID errors tell the model to call `list_notes` to recover.
