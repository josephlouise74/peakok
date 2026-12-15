import { describe, expect, it } from "vitest";
import { normalizeMatchDetail, normalizeMyMatches, normalizeRoomArchive } from "./mpApi";

/**
 * History normalizers — the rooms-api history endpoints return snake_case
 * rows; these tests pin the camelCase shapes MpHistoryScreen renders.
 */

describe("normalizeMyMatches", () => {
  it("maps entries and preserves the pagination cursor", () => {
    const res = normalizeMyMatches({
      matches: [
        {
          matchId: "m1",
          matchIndex: 3,
          roomId: "r1",
          roomName: "Japanese Buddies",
          roomCode: "ABCD",
          roomStatus: "in_progress",
          status: "completed",
          startedAt: "2026-12-01T10:00:00Z",
          endedAt: "2026-12-01T10:05:00Z",
          questionCount: 20,
          deckId: "hiragana",
          playerCount: 3,
          me: {
            rank: 1,
            score: 1540,
            correct_count: 18,
            answered_count: 20,
            duration_ms: 300000,
            status: "finished",
          },
        },
      ],
      nextBefore: "2026-12-01T10:05:00Z",
    });

    expect(res.nextBefore).toBe("2026-12-01T10:05:00Z");
    expect(res.matches).toHaveLength(1);
    const e = res.matches[0];
    expect(e.matchId).toBe("m1");
    expect(e.matchIndex).toBe(3);
    expect(e.roomName).toBe("Japanese Buddies");
    expect(e.me?.rank).toBe(1);
    expect(e.me?.correctCount).toBe(18);
    expect(e.me?.durationMs).toBe(300000);
  });

  it("handles an empty page", () => {
    const res = normalizeMyMatches({ matches: [], nextBefore: null });
    expect(res.matches).toEqual([]);
    expect(res.nextBefore).toBeNull();
  });

  it("tolerates missing optional fields", () => {
    const res = normalizeMyMatches({
      matches: [{ matchId: "m2", status: "in_progress", startedAt: "2026-12-02T00:00:00Z" }],
    });
    const e = res.matches[0];
    expect(e.roomName).toBe("Room");
    expect(e.endedAt).toBeNull();
    expect(e.me).toBeNull();
    expect(e.playerCount).toBe(0);
  });
});

describe("normalizeRoomArchive", () => {
  it("maps room metadata, stats, and per-match standings", () => {
    const res = normalizeRoomArchive({
      room: {
        id: "r1",
        name: "Japanese Buddies",
        code: "ABCD",
        status: "waiting",
        createdAt: "2026-11-30T09:00:00Z",
        settings: { deckId: "katakana", questionCount: 15, maxPlayers: 4 },
      },
      stats: { totalMatches: 2, totalParticipants: 3, lastMatchAt: "2026-12-01T10:05:00Z" },
      matches: [
        {
          matchId: "m1",
          matchIndex: 1,
          status: "completed",
          startedAt: "2026-12-01T09:00:00Z",
          endedAt: "2026-12-01T09:05:00Z",
          questionCount: 15,
          deckId: "katakana",
          playerCount: 2,
          me: { rank: 2, score: 900 },
          standings: [
            { id: "mp1", display_name: "Ana", score: 1200, rank: 1, status: "finished" },
            { id: "mp2", display_name: "Ben", score: 900, rank: 2, status: "finished" },
          ],
        },
      ],
    });

    expect(res.room.name).toBe("Japanese Buddies");
    expect(res.room.settings.deckId).toBe("katakana");
    expect(res.stats.totalMatches).toBe(2);
    expect(res.matches).toHaveLength(1);
    const m = res.matches[0];
    expect(m.matchIndex).toBe(1);
    expect(m.me?.rank).toBe(2);
    expect(m.standings[0].displayName).toBe("Ana");
    expect(m.standings[0].rank).toBe(1);
  });
});

describe("normalizeMatchDetail", () => {
  it("adds matchIndex and room to the standard match shape", () => {
    const res = normalizeMatchDetail({
      match: {
        id: "m1",
        matchIndex: 4,
        status: "completed",
        questionCount: 20,
        startedAt: "2026-12-01T10:00:00Z",
        endedAt: "2026-12-01T10:05:00Z",
        settings: { deckId: "hiragana", questionCount: 20, maxPlayers: 4 },
        standings: [{ id: "mp1", display_name: "Ana", score: 1200, rank: 1, status: "finished" }],
        me: {
          id: "mp2",
          display_name: "Ben",
          score: 900,
          rank: 2,
          status: "finished",
          duration_ms: 290000,
        },
        review: [
          {
            index: 0,
            prompt: "あ",
            itemLabel: "a",
            options: ["a", "i"],
            answerIndex: 0,
            answerLabel: "a",
            picks: [],
          },
        ],
      },
      room: { id: "r1", name: "Japanese Buddies", code: "ABCD", status: "in_progress" },
    });

    expect(res.match.matchIndex).toBe(4);
    expect(res.match.status).toBe("completed");
    expect(res.match.me?.duration_ms).toBe(290000);
    expect(res.match.review).toHaveLength(1);
    expect(res.room?.name).toBe("Japanese Buddies");
  });
});
