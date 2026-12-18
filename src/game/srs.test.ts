import { describe, expect, it } from "vitest";
import {
  collectDueReviewItems,
  emptyReviewRecord,
  isItemReviewDue,
  isObjectiveReviewDue,
  isReviewDue,
  recordReview,
  reviewItemKey,
  reviewKey,
  SRS_DAY_MS,
  SRS_INTERVALS_DAYS,
  srsStats,
  withReviewRecord,
} from "./srs";

const NOW = 1_700_000_000_000;

describe("recordReview", () => {
  it("first correct grade lands on stage 0 (1-day interval)", () => {
    const rec = recordReview(undefined, true, NOW);
    expect(rec.stage).toBe(0);
    expect(rec.intervalDays).toBe(SRS_INTERVALS_DAYS[0]);
    expect(rec.dueAt).toBe(NOW + SRS_INTERVALS_DAYS[0] * SRS_DAY_MS);
    expect(rec.reviews).toBe(1);
    expect(rec.lapses).toBe(0);
  });

  it("correct grades climb the ladder and cap at the last stage", () => {
    let rec = recordReview(undefined, true, NOW);
    for (let i = 0; i < SRS_INTERVALS_DAYS.length + 2; i++) {
      rec = recordReview(rec, true, NOW + i);
    }
    expect(rec.stage).toBe(SRS_INTERVALS_DAYS.length - 1);
    expect(rec.intervalDays).toBe(SRS_INTERVALS_DAYS[SRS_INTERVALS_DAYS.length - 1]);
    expect(rec.reviews).toBe(SRS_INTERVALS_DAYS.length + 3);
  });

  it("wrong grade resets to stage 0 and counts a lapse", () => {
    let rec = recordReview(undefined, true, NOW);
    rec = recordReview(rec, true, NOW + 1);
    rec = recordReview(rec, true, NOW + 2);
    expect(rec.stage).toBe(2);
    const missed = recordReview(rec, false, NOW + 3);
    expect(missed.stage).toBe(0);
    expect(missed.intervalDays).toBe(SRS_INTERVALS_DAYS[0]);
    expect(missed.lapses).toBe(1);
    expect(missed.reviews).toBe(4);
  });

  it("emptyReviewRecord is due immediately", () => {
    const rec = emptyReviewRecord(NOW);
    expect(isReviewDue(rec, NOW)).toBe(true);
    expect(isReviewDue(rec, NOW - 1)).toBe(false);
  });
});

describe("isReviewDue / srsStats", () => {
  it("undefined records are never due", () => {
    expect(isReviewDue(undefined, NOW)).toBe(false);
  });

  it("counts due, scheduled and new cards", () => {
    const schedule = {
      "kanji-n5:一": recordReview(undefined, true, NOW - 2 * SRS_DAY_MS), // due
      "kanji-n5:二": recordReview(undefined, true, NOW), // due tomorrow
      "hiragana:hira-a": recordReview(undefined, false, NOW), // due tomorrow
    };
    const stats = srsStats(schedule, 10, NOW);
    expect(stats.due).toBe(1);
    expect(stats.scheduled).toBe(2);
    expect(stats.newCount).toBe(7);
  });
});

describe("reviewKey", () => {
  it("namespaces deck and item", () => {
    expect(reviewKey("kanji-n5", "水")).toBe("kanji-n5:水");
    expect(reviewKey("hiragana", "hira-a")).toBe("hiragana:hira-a");
  });

  it("adds an objective segment so recall skills schedule independently", () => {
    expect(reviewKey("kanji-n5", "水", "meaning")).toBe("kanji-n5:水:meaning");
    expect(reviewKey("kanji-n5", "水", "reading")).toBe("kanji-n5:水:reading");
    expect(reviewKey("kanji-n5", "水", "production-meaning")).toBe(
      "kanji-n5:水:production-meaning",
    );
    // different objectives never collide
    expect(reviewKey("kanji-n5", "水", "meaning")).not.toBe(
      reviewKey("kanji-n5", "水", "reading"),
    );
  });
});

describe("withReviewRecord", () => {
  it("keeps independent objectives on independent schedules", () => {
    let schedule: Record<string, ReturnType<typeof recordReview>> = {};
    schedule = withReviewRecord(schedule, "kanji-n5", "水", "meaning", true, NOW);
    schedule = withReviewRecord(schedule, "kanji-n5", "水", "reading", false, NOW);
    // the meaning success must not be overwritten by the reading lapse
    expect(schedule["kanji-n5:水:meaning"].lapses).toBe(0);
    expect(schedule["kanji-n5:水:reading"].lapses).toBe(1);
    expect(schedule["kanji-n5:水:reading"].stage).toBe(0);
  });

  it("migrates a legacy deck:item record into the first objective slot", () => {
    const legacy = recordReview(undefined, true, NOW - 10 * SRS_DAY_MS);
    const schedule = withReviewRecord(
      { "hiragana:き": legacy },
      "hiragana",
      "き",
      "recognition",
      true,
      NOW,
    );
    expect(schedule["hiragana:き"]).toBeUndefined();
    const migrated = schedule["hiragana:き:recognition"];
    // history carried over: the legacy stage advanced once more
    expect(migrated.reviews).toBe(legacy.reviews + 1);
    expect(migrated.lapses).toBe(legacy.lapses);
  });

  it("objective-less writes keep the legacy key untouched", () => {
    const schedule = withReviewRecord({}, "kanji-n5", "水", undefined, true, NOW);
    expect(schedule["kanji-n5:水"]).toBeDefined();
    expect(schedule["kanji-n5:水:meaning"]).toBeUndefined();
  });
});

describe("item-level due checks", () => {
  it("isItemReviewDue matches legacy and any objective record", () => {
    const schedule = {
      "kanji-n5:水:meaning": recordReview(undefined, true, NOW - 2 * SRS_DAY_MS), // due
      "kanji-n5:水:reading": recordReview(undefined, true, NOW), // not due
      "kanji-n5:火:meaning": recordReview(undefined, true, NOW), // not due
    };
    expect(isItemReviewDue(schedule, "kanji-n5", "水", NOW)).toBe(true);
    expect(isItemReviewDue(schedule, "kanji-n5", "火", NOW)).toBe(false);
    expect(isItemReviewDue(schedule, "kanji-n5", "木", NOW)).toBe(false);
    // legacy key still counts
    expect(
      isItemReviewDue({ "hiragana:き": recordReview(undefined, true, NOW - SRS_DAY_MS) }, "hiragana", "き", NOW),
    ).toBe(true);
  });

  it("collectDueReviewItems returns item-level keys for any due objective", () => {
    const schedule = {
      "kanji-n5:水:meaning": recordReview(undefined, true, NOW - 2 * SRS_DAY_MS),
      "kanji-n5:水:reading": recordReview(undefined, true, NOW),
      "hiragana:き:recognition": recordReview(undefined, true, NOW - 3 * SRS_DAY_MS),
    };
    const due = collectDueReviewItems(schedule, NOW);
    expect(due.has("kanji-n5:水")).toBe(true);
    expect(due.has("hiragana:き")).toBe(true);
    expect(due.has("kanji-n5:水:meaning")).toBe(false); // item-level, not record-level
    expect(due.size).toBe(2);
  });

  it("reviewItemKey strips only the objective segment", () => {
    expect(reviewItemKey("kanji-n5:水:meaning")).toBe("kanji-n5:水");
    expect(reviewItemKey("kanji-n5:水")).toBe("kanji-n5:水");
    expect(reviewItemKey("hiragana:hira-a:production")).toBe("hiragana:hira-a");
  });

  it("srsStats counts distinct items, not objective records", () => {
    const schedule = {
      "kanji-n5:水:meaning": recordReview(undefined, true, NOW - 2 * SRS_DAY_MS),
      "kanji-n5:水:reading": recordReview(undefined, true, NOW - 2 * SRS_DAY_MS),
      "hiragana:き": recordReview(undefined, true, NOW),
    };
    const stats = srsStats(schedule, 10, NOW);
    expect(stats.due).toBe(2); // two due records (both 水 objectives)
    expect(stats.scheduled).toBe(1);
    expect(stats.newCount).toBe(8); // 水 + き = 2 items seen, not 3 keys
  });
});

describe("isObjectiveReviewDue", () => {
  it("exact objective record decides independently", () => {
    const schedule = {
      "kanji-n5:水:meaning": recordReview(undefined, true, NOW - 2 * SRS_DAY_MS),
      "kanji-n5:水:reading": recordReview(undefined, true, NOW),
    };
    expect(isObjectiveReviewDue(schedule, "kanji-n5", "水", "meaning", NOW)).toBe(true);
    expect(isObjectiveReviewDue(schedule, "kanji-n5", "水", "reading", NOW)).toBe(false);
    // never-reviewed objective with siblings present → not due
    expect(isObjectiveReviewDue(schedule, "kanji-n5", "水", "production-meaning", NOW)).toBe(false);
  });

  it("falls back to the legacy item record only when no objectives exist", () => {
    const legacy = { "kanji-n5:水": recordReview(undefined, true, NOW - 2 * SRS_DAY_MS) };
    expect(isObjectiveReviewDue(legacy, "kanji-n5", "水", "meaning", NOW)).toBe(true);
    // once objective records exist the legacy record no longer applies
    const mixed = {
      ...legacy,
      "kanji-n5:水:reading": recordReview(undefined, true, NOW),
    };
    expect(isObjectiveReviewDue(mixed, "kanji-n5", "水", "meaning", NOW)).toBe(false);
    expect(isObjectiveReviewDue(mixed, "kanji-n5", "水", "reading", NOW)).toBe(false);
  });
});
