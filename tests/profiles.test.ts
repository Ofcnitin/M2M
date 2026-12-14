import test from "node:test";
import assert from "node:assert/strict";
import { normalizeUsername, usernameErrorMessage, usernameSkeleton, validateUsernameSyntax } from "../src/lib/username";
import { isOwnProfileKey, parseSocialLinks, profileImageKey, sniffImageType, validateStoredImage } from "../src/lib/profile-media";

const U = "00000000-0000-0000-0000-000000000001";
const V = "11111111-1111-1111-1111-111111111111";
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const webp = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")]);

test("username: normalization strips @, case and whitespace", () => {
  assert.equal(normalizeUsername("  @OfcNitin "), "ofcnitin");
  assert.equal(normalizeUsername(null), "");
});

test("username: syntax accepts valid and rejects invalid names", () => {
  for (const ok of ["abc", "ofcnitin", "a_b_c", "user123", "x".repeat(30)]) assert.equal(validateUsernameSyntax(ok).ok, true, ok);
  for (const bad of ["ab", "x".repeat(31), "has space", "dash-name", "_lead", "trail_", "dou__ble", "émile", "a.b", ""]) assert.equal(validateUsernameSyntax(bad).ok, false, bad);
});

test("username: look-alike skeleton catches impersonation", () => {
  assert.equal(usernameSkeleton("admin"), usernameSkeleton("adm1n"));
  assert.equal(usernameSkeleton("m2m"), usernameSkeleton("rn2rn".replace("rn2rn", "m2m")));
  assert.equal(usernameSkeleton("support"), usernameSkeleton("supp0rt"));
  assert.equal(usernameSkeleton("nick"), usernameSkeleton("n1ck"));
  assert.equal(usernameSkeleton("ofc_nitin"), usernameSkeleton("ofcnitin"));
  assert.notEqual(usernameSkeleton("nick"), usernameSkeleton("mick"));
});

test("username: DB error codes map to readable messages", () => {
  assert.match(usernameErrorMessage({ message: "username_cooldown" }), /30 days/);
  assert.match(usernameErrorMessage({ message: "username_unavailable:similar" }), /similar/);
  assert.match(usernameErrorMessage({ code: "23505", message: "dup" }), /taken/);
  assert.match(usernameErrorMessage({ code: "23514", message: "check" }), /not valid/);
  assert.match(usernameErrorMessage(null), /Could not change/);
});

test("media: keys are bound to kind and owner", () => {
  const k = profileImageKey("avatar", U, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "image/webp");
  assert.equal(k, `avatars/${U}/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp`);
  assert.equal(isOwnProfileKey("avatar", U, k), true);
  assert.equal(isOwnProfileKey("banner", U, k), false);
  assert.equal(isOwnProfileKey("avatar", V, k), false);
  assert.equal(isOwnProfileKey("avatar", U, `avatars/${U}/../${V}/x.png`), false);
  assert.equal(isOwnProfileKey("avatar", U, `restricted/avatars/${U}/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png`), false);
  assert.equal(isOwnProfileKey("avatar", U, 42), false);
});

test("media: magic bytes decide the type, not the declared header", () => {
  assert.equal(sniffImageType(png), "image/png");
  assert.equal(sniffImageType(jpg), "image/jpeg");
  assert.equal(sniffImageType(webp), "image/webp");
  assert.equal(sniffImageType(new Uint8Array(Buffer.from("<svg onload=alert(1)>"))), null);
  assert.equal(sniffImageType(new Uint8Array(Buffer.from("GIF89a......"))), null);
  assert.equal(sniffImageType(new Uint8Array([])), null);
});

test("media: stored-object validation enforces size, content and declared type", () => {
  assert.equal(validateStoredImage("avatar", "image/png", 1000, png).ok, true);
  assert.equal(validateStoredImage("avatar", "image/png", 3 * 1024 * 1024, png).ok, false);   // avatar cap 2 MB
  assert.equal(validateStoredImage("banner", "image/png", 3 * 1024 * 1024, png).ok, true);    // banner cap 5 MB
  assert.equal(validateStoredImage("banner", "image/png", 6 * 1024 * 1024, png).ok, false);
  assert.equal(validateStoredImage("avatar", "image/jpeg", 1000, png).ok, false);             // declared jpeg, actually png
  assert.equal(validateStoredImage("avatar", "image/png", 0, png).ok, false);
  assert.equal(validateStoredImage("avatar", "image/png", 10, new Uint8Array(Buffer.from("<html>"))).ok, false);
});

test("social links: https only, no credentials, max 6", () => {
  const ok = parseSocialLinks({ Website: "https://ofcnitin.dev", YouTube: "https://youtube.com/@ofcnitin" });
  assert.equal(ok.ok, true);
  assert.equal(parseSocialLinks({ x: "http://insecure.example" }).ok, false);
  assert.equal(parseSocialLinks({ x: "javascript:alert(1)" }).ok, false);
  assert.equal(parseSocialLinks({ x: "https://user:pw@example.com" }).ok, false);
  assert.equal(parseSocialLinks({ x: "not a url" }).ok, false);
  const seven = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`l${i}`, `https://e${i}.example`]));
  assert.equal(parseSocialLinks(seven).ok, false);
  assert.deepEqual(parseSocialLinks(null), { ok: true, links: {} });
  assert.equal(parseSocialLinks(["a"]).ok, false);
});
