import {
  deduplicateByQuestion,
  evaluateQuizAttempt,
  type QuizQuestionDto
} from "@learntube/shared";
import { describe, expect, it } from "vitest";

describe("Phase 7 Flashcards & Quiz helpers", () => {
  it("deduplicates near-identical questions", () => {
    const items = [
      { question: "What is 2NF in DBMS?" },
      { question: "what is 2nf in dbms" },
      { question: "What is 3NF in DBMS?" }
    ];

    const unique = deduplicateByQuestion(items);
    expect(unique).toHaveLength(2);
  });

  it("scores quiz attempts accurately and identifies weak topics", () => {
    const questions: QuizQuestionDto[] = [
      {
        index: 0,
        question: "What does 2NF eliminate?",
        options: ["Partial dependency", "Atomicity", "Foreign keys", "Indexes"],
        correctOptionIndex: 0,
        explanation: "2NF removes partial dependencies on composite keys.",
        topic: "Normalization",
        difficulty: "easy"
      },
      {
        index: 1,
        question: "What does 3NF eliminate?",
        options: ["Atomic columns", "Transitive dependency", "Primary keys", "Joins"],
        correctOptionIndex: 1,
        explanation: "3NF removes transitive dependencies.",
        topic: "Normalization",
        difficulty: "medium"
      },
      {
        index: 2,
        question: "Which index structure is balanced?",
        options: ["Heap", "B+ Tree", "Array", "Stack"],
        correctOptionIndex: 1,
        explanation: "B+ Trees stay balanced for O(log n) lookups.",
        topic: "Indexing",
        difficulty: "medium"
      }
    ];

    const evalResult = evaluateQuizAttempt(questions, [
      { questionIndex: 0, selectedOptionIndex: 0 },
      { questionIndex: 1, selectedOptionIndex: 0 }, // wrong in Normalization (1/2 = 50% < 70%)
      { questionIndex: 2, selectedOptionIndex: 1 } // right in Indexing (100%)
    ]);

    expect(evalResult.score).toBe(2);
    expect(evalResult.totalQuestions).toBe(3);
    expect(evalResult.accuracyPercent).toBe(67);
    expect(evalResult.weakTopics).toEqual(["Normalization"]);
    expect(evalResult.results[1]?.isCorrect).toBe(false);
    expect(evalResult.results[1]?.explanation).toContain("transitive");
  });
});
