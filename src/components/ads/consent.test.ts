import { describe, expect, it } from "vitest";
import { adModeFor, type AdPrefs, type ConsentChoice } from "./consent";

const ALL_ON: AdPrefs = { personalized: true, measurement: true };
const NPA: AdPrefs = { personalized: false, measurement: true };
const NO_MEASUREMENT: AdPrefs = { personalized: true, measurement: false };
const ALL_OFF: AdPrefs = { personalized: false, measurement: false };

const consentStates: Array<ConsentChoice | null> = [null, "denied", "granted"];

describe("adModeFor", () => {
  it("serves nothing without granted consent", () => {
    for (const prefs of [ALL_ON, NPA, NO_MEASUREMENT, ALL_OFF]) {
      expect(adModeFor(null, prefs)).toBe("none");
      expect(adModeFor("denied", prefs)).toBe("none");
    }
  });

  it("serves personalized ads only when both prefs are on", () => {
    expect(adModeFor("granted", ALL_ON)).toBe("personalized");
  });

  it("serves non-personalized ads when personalization is off but measurement is on", () => {
    expect(adModeFor("granted", NPA)).toBe("non-personalized");
  });

  it("serves nothing when measurement is off — ads have no cookieless mode", () => {
    expect(adModeFor("granted", NO_MEASUREMENT)).toBe("none");
    expect(adModeFor("granted", ALL_OFF)).toBe("none");
  });

  it("covers every consent × prefs combination", () => {
    const modes = new Set(
      consentStates.flatMap((consent) =>
        [ALL_ON, NPA, NO_MEASUREMENT, ALL_OFF].map((prefs) => adModeFor(consent, prefs)),
      ),
    );
    expect(modes).toEqual(new Set(["none", "non-personalized", "personalized"]));
  });
});
