import { describe, expect, it } from "vitest";
import { pointsFor, speedrunPoints, survivalPoints } from "./scoring";

describe("speedrunPoints", () => {
  it("gives 150 at zero response time", () => {
    expect(speedrunPoints(0)).toBe(150);
  });

  it("decays linearly to the 100 floor at 8s", () => {
    expect(speedrunPoints(4000)).toBe(125);
    expect(speedrunPoints(8000)).toBe(100);
  });

  it("never drops below 100 for slow responses", () => {
    expect(speedrunPoints(60_000)).toBe(100);
    expect(speedrunPoints(8000)).toBe(100);
  });
});

describe("survivalPoints", () => {
  it("starts at 100 and grows 10% per combo step", () => {
    expect(survivalPoints(0)).toBe(100);
    expect(survivalPoints(1)).toBe(110);
    expect(survivalPoints(10)).toBe(200);
  });

  it("caps the multiplier at x3.0", () => {
    expect(survivalPoints(25)).toBe(300);
    expect(survivalPoints(100)).toBe(300);
  });

  it("treats negative combo as zero", () => {
    expect(survivalPoints(-5)).toBe(100);
  });
});

describe("pointsFor", () => {
  it("dispatches on round mode", () => {
    expect(pointsFor("speedrun", 0, 0)).toBe(150);
    expect(pointsFor("survival", 10, 0)).toBe(200);
  });
});
