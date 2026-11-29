import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { compare } from "../src/compare/diff.ts";
import type { EventSpec } from "../src/model.ts";
import { iface } from "./helpers.ts";

const ev = (name: string, params: [string, string, "topic" | "data"][], format: EventSpec["format"] = "map", topics = [name.toLowerCase()]): EventSpec => ({
  name,
  doc: "",
  topics,
  params: params.map(([n, t, location]) => ({ name: n, type: t, location })),
  format,
  refs: [],
});

const rules = (a: EventSpec[], b: EventSpec[]) => compare(iface({ events: a }), iface({ events: b })).changes.map((c) => `${c.severity}:${c.rule}`).sort();

describe("events", () => {
  test("added event is compatible, removed event is risky", () => {
    assert.deepEqual(rules([ev("A", [])], [ev("B", [])]), ["compatible:event-added", "risky:event-removed"]);
  });

  test("changed prefix topics are breaking", () => {
    assert.deepEqual(rules([ev("A", [], "map", ["a"])], [ev("A", [], "map", ["a2"])]), ["breaking:event-topics"]);
  });

  test("changed data format is breaking", () => {
    assert.deepEqual(rules([ev("A", [["x", "u32", "data"]], "map")], [ev("A", [["x", "u32", "data"]], "vec")]), ["breaking:event-format"]);
  });

  test("map data is keyed by name: rename is a removal plus an addition", () => {
    assert.deepEqual(rules([ev("A", [["amount", "i128", "data"]])], [ev("A", [["value", "i128", "data"]])]), ["breaking:event-field-added", "breaking:event-field-removed"]);
  });

  test("map data field order does not matter", () => {
    assert.deepEqual(rules([ev("A", [["a", "u32", "data"], ["b", "u32", "data"]])], [ev("A", [["b", "u32", "data"], ["a", "u32", "data"]])]), []);
  });

  test("vec data is positional: rename is risky, type change is breaking", () => {
    assert.deepEqual(rules([ev("A", [["fee", "i128", "data"]], "vec")], [ev("A", [["charge", "i128", "data"]], "vec")]), ["risky:event-field-renamed"]);
    assert.deepEqual(rules([ev("A", [["fee", "i128", "data"]], "vec")], [ev("A", [["fee", "u64", "data"]], "vec")]), ["breaking:event-field-type"]);
  });

  test("topic params are positional", () => {
    assert.deepEqual(rules([ev("A", [["from", "Address", "topic"]])], [ev("A", [["from", "Address", "topic"], ["to", "Address", "topic"]])]), ["breaking:event-field-added"]);
    assert.deepEqual(rules([ev("A", [["from", "Address", "topic"]])], [ev("A", [["sender", "Address", "topic"]])]), ["risky:event-field-renamed"]);
  });

  test("moving a field from topics to data is breaking", () => {
    assert.deepEqual(rules([ev("A", [["x", "u32", "topic"]])], [ev("A", [["x", "u32", "data"]])]), ["breaking:event-field-added", "breaking:event-field-removed"]);
  });

  test("a type carried only by an event counts as used", () => {
    const struct = { kind: "struct" as const, name: "P", doc: "", fields: [{ name: "a", type: "u32" }], refs: [] };
    const r = compare(iface({ events: [{ ...ev("A", [["p", "P", "data"]]), refs: ["P"] }], types: [struct] }), iface({ events: [{ ...ev("A", [["p", "P", "data"]]), refs: ["P"] }] }));
    assert.equal(r.changes[0]?.rule, "type-removed");
    assert.deepEqual(r.changes[0]?.usedBy, ["event A"]);
  });
});
