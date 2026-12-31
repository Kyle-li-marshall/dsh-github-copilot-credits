import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const manifest = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));

test("compatibility declaration includes the verified DSH 0.4 prerelease", () => {
  assert.equal(manifest.engines.dsh, "^0.3.0-rc.2 || ^0.4.0-rc.2");
});

test("DSH's installed SemVer matcher accepts supported releases and rejects unverified majors", (t) => {
  if (!process.env.DSH_INSTALL_DIR) {
    t.skip("Run from DSH to exercise the installed runtime's SemVer matcher.");
    return;
  }
  const require = createRequire(path.join(process.env.DSH_INSTALL_DIR, "package.json"));
  const semver = require("semver");
  for (const version of ["0.3.0-rc.2", "0.3.0", "0.4.0-rc.2", "0.4.0", "0.4.1"]) {
    assert.equal(semver.satisfies(version, manifest.engines.dsh), true, version);
  }
  for (const version of ["0.2.2", "0.4.0-rc.1", "0.5.0-alpha.1", "0.5.0", "1.0.0"]) {
    assert.equal(semver.satisfies(version, manifest.engines.dsh), false, version);
  }
  assert.equal(semver.satisfies("0.4.0-rc.2", "^0.3.0-rc.2"), false,
    "the previous declaration reproduces the upgrade failure");
});

test("bundle and client entrypoints exist without a build step", () => {
  for (const entry of [manifest.exports["."].default, manifest.exports["./client"].default, manifest.dsh.bundle.patch]) {
    assert.ok(fs.statSync(new URL(`../${entry}`, import.meta.url)).isFile(), entry);
  }
});
