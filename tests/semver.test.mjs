// Unit tests for the semver comparison used by the auto updater.
// Uses the Node.js test runner and type stripping (Node 22.6+):
//   node --experimental-strip-types --test tests/semver.test.mjs
// On older Node versions this file is skipped by CI's verify job instead.
import { test } from "node:test";
import assert from "node:assert/strict";
import { compareVersions, isNewerVersion } from "../kornolquest/utils/version.ts";

test("equal versions", () => {
    assert.equal(compareVersions("1.1.0", "1.1.0"), 0);
    assert.equal(isNewerVersion("1.1.0", "1.1.0"), false);
});
test("minor and patch ordering", () => {
    assert.equal(isNewerVersion("1.2.0", "1.1.9"), true);
    assert.equal(isNewerVersion("1.1.1", "1.1.0"), true);
    assert.equal(isNewerVersion("1.1.0", "1.1.1"), false);
});
test("major ordering", () => {
    assert.equal(isNewerVersion("2.0.0", "1.9.9"), true);
    assert.equal(isNewerVersion("1.9.9", "2.0.0"), false);
});
test("numeric, not lexicographic", () => {
    assert.equal(isNewerVersion("1.10.0", "1.9.0"), true);
});
