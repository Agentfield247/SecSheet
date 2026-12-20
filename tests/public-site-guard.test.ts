import { test } from "node:test";
import assert from "node:assert/strict";
import { isPublicSite, isLocalOnlyPath, shouldBlock } from "../src/core/public-site-guard.ts";

test("guard is off locally, so studio and APIs work as before", () => {
  assert.equal(isPublicSite({}), false);
  assert.equal(shouldBlock({}, "/studio"), false);
  assert.equal(shouldBlock({}, "/api/upload"), false);
});

test("guard turns on with the explicit flag or on Vercel", () => {
  assert.equal(isPublicSite({ SECSHEET_PUBLIC_SITE: "1" }), true);
  assert.equal(isPublicSite({ VERCEL: "1" }), true);
  assert.equal(isPublicSite({ SECSHEET_PUBLIC_SITE: "0" }), false);
});

test("only studio and API paths are local-only", () => {
  assert.equal(isLocalOnlyPath("/studio"), true);
  assert.equal(isLocalOnlyPath("/studio/anything"), true);
  assert.equal(isLocalOnlyPath("/api/upload"), true);
  assert.equal(isLocalOnlyPath("/"), false);
  assert.equal(isLocalOnlyPath("/studios"), false);
  assert.equal(isLocalOnlyPath("/apiary"), false);
});

test("public deployment blocks local-only routes, homepage stays up", () => {
  const env = { VERCEL: "1" };
  assert.equal(shouldBlock(env, "/studio"), true);
  assert.equal(shouldBlock(env, "/api/export"), true);
  assert.equal(shouldBlock(env, "/"), false);
});
