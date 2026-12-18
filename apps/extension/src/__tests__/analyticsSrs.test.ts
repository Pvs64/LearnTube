import { computeNextSm2Schedule, computeStudyStreak } from "@learntube/shared";
import { describe, expect, it } from "vitest";

describe("Phase 10 SM-2 Spaced Repetition & Study Streaks", () => {
  it("schedules SM-2 intervals accurately across ratings", () => {
    const now = new Date("2026-12-18T10:00:00.000Z");

    const firstGood = computeNextSm2Schedule({ easeFactor: 2.5, intervalDays: 0, repetitions: 0 }, "good", now);
    expect(firstGood.intervalDays).toBe(1);
    expect(firstGood.repetitions).toBe(1);
    expect(firstGood.status).toBe("known");

    const secondGood = computeNextSm2Schedule(firstGood, "good", now);
    expect(secondGood.intervalDays).toBe(6);
    expect(secondGood.repetitions).toBe(2);

    const thirdEasy = computeNextSm2Schedule(secondGood, "easy", now);
    expect(thirdEasy.intervalDays).toBeGreaterThan(6);
    expect(thirdEasy.easeFactor).toBeGreaterThanOrEqual(2.5);

    const lapse = computeNextSm2Schedule(thirdEasy, "again", now);
    expect(lapse.intervalDays).toBe(1);
    expect(lapse.repetitions).toBe(0);
    expect(lapse.status).toBe("unknown");
  });

  it("computes current and longest study streaks from UTC dates", () => {
    const today = new Date("2026-12-18T12:00:00.000Z");
    const streak = computeStudyStreak(
      [
        "2026-12-10",
        "2026-12-11",
        "2026-12-12",
        "2026-12-13",
        "2026-12-16",
        "2026-12-17",
        "2026-12-18"
      ],
      today
    );

    expect(streak.currentStreakDays).toBe(3);
    expect(streak.longestStreakDays).toBe(4);

    const brokenStreak = computeStudyStreak(["2026-12-01", "2026-12-02"], today);
    expect(brokenStreak.currentStreakDays).toBe(0);
    expect(brokenStreak.longestStreakDays).toBe(2);
  });
});
