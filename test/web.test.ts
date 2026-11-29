// The browser entry, run in Node with File objects instead of a page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareSides } from "../src/web.ts";

const file = (name: string) => ({ file: new File([readFileSync(new URL(`../fixtures/wasm/${name}.wasm`, import.meta.url))], `${name}.wasm`) });

test("compares two uploaded Wasm files", async () => {
  const r = await compareSides(file("vault_v1"), file("vault_v2_breaking"));
  assert.equal(r.verdict, "breaking");
  assert.equal(r.summary.breaking, 5);
  assert.equal(r.old.source, "vault_v1.wasm");
});

test("applies an allow list pasted in the page", async () => {
  const allow = JSON.stringify({ allow: [{ path: "fn pause", reason: "moved" }] });
  const r = await compareSides(file("events_v1"), file("events_v2"), allow);
  assert.equal(r.allowed, 1);
});

test("rejects something that is neither a contract id nor a hash", async () => {
  await assert.rejects(compareSides({ id: "hello", rpcUrl: "https://example.invalid", network: "testnet" }, file("vault_v1")), /not a contract id/);
});
