import {
  formatNotesAsMarkdown,
  formatSummaryAsMarkdown,
  type NotesDto,
  type SummaryDto
} from "@learntube/shared";
import { describe, expect, it } from "vitest";

describe("Summary and Notes Markdown formatters", () => {
  it("formats a SummaryDto into readable Markdown with timestamps", () => {
    const summary: SummaryDto = {
      id: "sum_1",
      videoId: "dQw4w9WgXcQ",
      transcriptRef: "tr_1",
      depth: "chapter_wise",
      language: "english",
      overview: "Covers database normalization.",
      keyTakeaways: ["1NF removes repeating groups", "2NF removes partial dependencies"],
      sections: [
        {
          title: "Second Normal Form",
          startSeconds: 65,
          endSeconds: 180,
          summary: "Requires full functional dependency.",
          bulletPoints: ["Applies to composite keys"]
        }
      ],
      hierarchicalUsed: true,
      isSaved: false,
      modelUsed: "gpt-4o-mini",
      createdAt: "2026-12-17T00:00:00.000Z",
      updatedAt: "2026-12-17T00:00:00.000Z"
    };

    const md = formatSummaryAsMarkdown(summary, "DBMS Normalization");
    expect(md).toContain("# DBMS Normalization — Summary (chapter_wise)");
    expect(md).toContain("### [01:05] Second Normal Form");
    expect(md).toContain("- 1NF removes repeating groups");
  });

  it("formats structured NotesDto or preserves customMarkdown", () => {
    const notes: NotesDto = {
      id: "notes_1",
      videoId: "dQw4w9WgXcQ",
      transcriptRef: "tr_1",
      language: "english",
      definitions: [{ term: "ACID", definition: "Atomicity, Consistency, Isolation, Durability", startSeconds: 12 }],
      importantConcepts: [],
      examples: [],
      formulas: [{ name: "Binary Search", expression: "T(n) = O(log n)", explanation: "Halves search space" }],
      technicalExplanations: [],
      examOrientedNotes: [{ point: "ACID ensures transaction safety", highYieldReason: "Core DBMS topic" }],
      timestampReferences: [],
      isSaved: false,
      modelUsed: "gpt-4o-mini",
      createdAt: "2026-12-17T00:00:00.000Z",
      updatedAt: "2026-12-17T00:00:00.000Z"
    };

    const md = formatNotesAsMarkdown(notes, "Transactions");
    expect(md).toContain("**ACID** [00:12]");
    expect(md).toContain("`T(n) = O(log n)`");

    const custom = formatNotesAsMarkdown({ ...notes, customMarkdown: "# My Custom Note" });
    expect(custom).toBe("# My Custom Note");
  });
});
