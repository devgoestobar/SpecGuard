import { test } from "node:test";
import assert from "node:assert/strict";
import { applyAllowList, parseAllowList } from "../src/compare/allow.ts";
import { compare } from "../src/compare/diff.ts";
import { fn, iface } from "./helpers.ts";

const report = () => compare(iface({ functions: [fn("a"), fn("b")] }), iface({ functions: [fn("c")] }));

test("allowed changes keep their reason and leave the verdict", () => {
  const { report: r, unused } = applyAllowList(report(), [
    { path: "fn a", reason: "moved" },
    { path: "fn b", rule: "fn-removed", reason: "dropped on purpose" },
  ]);
  assert.equal(r.verdict, "compatible");
  assert.equal(r.allowed, 2);
  assert.equal(r.summary.breaking, 0);
  assert.equal(r.changes.find((c) => c.path === "fn a")?.allowed, "moved");
  assert.deepEqual(unused, []);
});

test("a rule filter only matches that rule", () => {
  const { report: r, unused } = applyAllowList(report(), [{ path: "fn a", rule: "fn-input-type", reason: "x" }]);
  assert.equal(r.verdict, "breaking");
  assert.equal(unused.length, 1);
});

test("entries that match nothing are reported as unused", () => {
  assert.equal(applyAllowList(report(), [{ path: "fn zzz", reason: "x" }]).unused.length, 1);
});

test("parse requires a path and a reason", () => {
  assert.deepEqual(parseAllowList({}, "f"), []);
  assert.throws(() => parseAllowList({ allow: [{ path: "fn a" }] }, "f"), /reason/);
  assert.throws(() => parseAllowList({ allow: {} }, "f"), /must be a list/);
});
