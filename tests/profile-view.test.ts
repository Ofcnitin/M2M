import test from "node:test";
import assert from "node:assert/strict";
import { formatCount, initials, joinedLabel, parseTab } from "../src/lib/profile-view";

test("formatCount abbreviates like the profile stats (1.2K, 286, 210K)", () => {
  assert.equal(formatCount(0), "0"); assert.equal(formatCount(286), "286"); assert.equal(formatCount(1200), "1.2K");
  assert.equal(formatCount(1000), "1K"); assert.equal(formatCount(210_000), "210K"); assert.equal(formatCount(1_500_000), "1.5M");
  assert.equal(formatCount(-5), "0"); assert.equal(formatCount("x"), "0"); assert.equal(formatCount(null), "0");
});
test("joinedLabel is stable (UTC) and tolerates bad input", () => {
  assert.equal(joinedLabel("2026-07-29T10:00:00Z"), "Jul 29, 2026"); assert.equal(joinedLabel("nope"), ""); assert.equal(joinedLabel(null), "");
});
test("tabs: unknown falls back to overview; comics is creator-only", () => {
  assert.equal(parseTab("lists", false), "lists"); assert.equal(parseTab("zzz", true), "overview");
  assert.equal(parseTab("comics", false), "overview"); assert.equal(parseTab("comics", true), "comics");
});
test("initials", () => { assert.equal(initials("Nick"), "N"); assert.equal(initials("ada lovelace x"), "AL"); assert.equal(initials(" "), "?"); });
