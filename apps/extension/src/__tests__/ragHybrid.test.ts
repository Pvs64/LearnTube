import {
  computeKeywordScore,
  cosineSimilarity,
  rankChunksHybrid,
  type RetrievableChunk
} from "@learntube/shared";
import { describe, expect, it } from "vitest";

describe("Hybrid semantic + keyword RAG retrieval", () => {
  it("computes cosine similarity and keyword overlap accurately", () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0);
    expect(
      computeKeywordScore(
        "2NF and 3NF",
        "In DBMS, 2NF removes partial dependency and 3NF removes transitive dependency."
      )
    ).toBe(1);
    expect(
      computeKeywordScore(
        "What is the difference between 2NF and 3NF?",
        "In DBMS, 2NF removes partial dependency and 3NF removes transitive dependency."
      )
    ).toBeGreaterThan(0.6);
  });

  it("ranks chunks using combined semantic + keyword score", () => {
    const chunks: RetrievableChunk[] = [
      {
        chunkIndex: 0,
        startSeconds: 0,
        endSeconds: 45,
        text: "First normal form ensures atomic values in every column.",
        embedding: [0.9, 0.1, 0]
      },
      {
        chunkIndex: 1,
        startSeconds: 45,
        endSeconds: 120,
        text: "Second normal form (2NF) removes partial dependency while 3NF eliminates transitive dependency.",
        embedding: [0.1, 0.95, 0.2]
      },
      {
        chunkIndex: 2,
        startSeconds: 120,
        endSeconds: 180,
        text: "B+ trees optimize range queries in SQL indexes.",
        embedding: [0, 0.1, 0.95]
      }
    ];

    const ranked = rankChunksHybrid({
      chunks,
      query: "What is the difference between 2NF and 3NF?",
      queryEmbedding: [0.1, 0.95, 0.1],
      topK: 2
    });

    expect(ranked).toHaveLength(2);
    expect(ranked[0]?.chunkIndex).toBe(1);
    expect(ranked[0]?.startSeconds).toBe(45);
    expect(ranked[0]?.score).toBeGreaterThan(ranked[1]?.score ?? 0);
  });
});
