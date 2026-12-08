import { describe, expect, it } from "vitest";
import { chunkDocument } from "../src/lib/evidence/chunk";
import { labelEvidence, scrubInlineCitations, validateCitations } from "../src/lib/evidence/citations";
import { MemoryRetriever } from "../src/lib/evidence/memoryRetriever";
import { DEMO_DOCUMENTS } from "../src/lib/demo/redRiver";

const chunksOf = () => DEMO_DOCUMENTS.flatMap((d) => chunkDocument(d.name, d.text).map((c) => ({ ...c, id: `${d.name}#${c.ordinal}` })));

describe("evidence", () => {
  it("chunks on paragraph boundaries, deterministically, within the size limit", () => {
    const text = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} ${"word ".repeat(30)}`).join("\n\n");
    const a = chunkDocument("doc", text, 500);
    expect(a).toEqual(chunkDocument("doc", text, 500));
    expect(a.every((c) => c.text.length <= 500)).toBe(true);
    expect(a.map((c) => c.ordinal)).toEqual(a.map((_, i) => i));
  });
  it("splits a single huge paragraph", () => {
    expect(chunkDocument("doc", "x".repeat(2000), 900).length).toBe(3);
  });
  it("ignores empty documents", () => { expect(chunkDocument("doc", "  \n\n ")).toEqual([]); });

  it("keeps only citations the agent was shown", () => {
    const { labels } = labelEvidence(chunksOf().slice(0, 2));
    expect(validateCitations(["E1", "[e2]", "E9", "E1"], labels)).toEqual({ kept: ["E1", "E2"], dropped: ["E9"] });
    expect(validateCitations(undefined, labels)).toEqual({ kept: [], dropped: [] });
    expect(scrubInlineCitations("CSV [E1] and [E7].", labels)).toEqual({ text: "CSV [E1] and .", dropped: 1 });
  });

  it("labels an empty evidence set honestly", () => {
    expect(labelEvidence([]).block).toMatch(/no customer documents/);
  });

  it("BM25 retrieval ranks the matching document first", async () => {
    const r = new MemoryRetriever(chunksOf());
    const hits = await r.search("AI vendor review dashboards logging", 2);
    expect(hits[0].documentName).toMatch(/IT note/);
    expect(await r.search("zzzz qqqq", 3)).toEqual([]);
  });
});
