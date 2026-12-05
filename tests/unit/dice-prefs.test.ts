import { describe, expect, it } from "vitest";
import { parseStoredPrefs, resolveDicePrefs, withIllustration, withPref, withSkipMode } from "../../src/ui/dice-prefs";

describe("dice settings", () => {
  it("follows reduced motion and keeps sound on when nothing was stored", () => {
    expect(resolveDicePrefs(parseStoredPrefs(null), true)).toEqual({ anim: false, sound: true, illus: "inline", skip: "never" });
    expect(resolveDicePrefs(parseStoredPrefs("{}"), false)).toEqual({ anim: true, sound: true, illus: "inline", skip: "never" });
    expect(parseStoredPrefs("not json")).toEqual({});
    expect(parseStoredPrefs('{"anim":"yes","sound":0,"extra":true}')).toEqual({});
  });

  it("keeps an explicit choice, including off", () => {
    expect(resolveDicePrefs(parseStoredPrefs('{"sound":false}'), false)).toEqual({ anim: true, sound: false, illus: "inline", skip: "never" });
    expect(resolveDicePrefs(parseStoredPrefs('{"anim":true}'), true)).toEqual({ anim: true, sound: true, illus: "inline", skip: "never" });
    expect(resolveDicePrefs(parseStoredPrefs('{"illus":"hidden","illusExtra":1}'), false).illus).toBe("hidden");
    expect(parseStoredPrefs('{"illus":"poster"}')).toEqual({});
    expect(withPref({ sound: false }, "anim", false)).toEqual({ sound: false, anim: false });
    expect(withIllustration({ anim: false }, "link")).toEqual({ anim: false, illus: "link" });
  });

  it("P37: Skipped sections is Never skip with no saved key, and a saved choice is kept", () => {
    expect(resolveDicePrefs(parseStoredPrefs(null), false).skip).toBe("never");
    expect(resolveDicePrefs(parseStoredPrefs('{"sound":false}'), false).skip).toBe("never");
    expect(resolveDicePrefs(parseStoredPrefs('{"skip":"note"}'), false).skip).toBe("note");
    expect(resolveDicePrefs(parseStoredPrefs('{"skip":"never"}'), false).skip).toBe("never");
    expect(parseStoredPrefs('{"skip":"silent"}')).toEqual({});
    expect(withSkipMode({ anim: false, illus: "link" }, "note")).toEqual({ anim: false, illus: "link", skip: "note" });
  });
});
