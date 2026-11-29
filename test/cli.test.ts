import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const wasm = (name: string) => `fixtures/wasm/${name}.wasm`;

function run(...args: string[]) {
  const r = spawnSync(process.execPath, ["src/cli.ts", ...args], { cwd: root, encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

test("exits 0 for a compatible upgrade", () => {
  const r = run("diff", wasm("vault_v1"), wasm("vault_v2_compatible"));
  assert.equal(r.code, 0);
  assert.match(r.stdout, /result: compatible/);
});

test("exits 0 for risky changes by default", () => {
  assert.equal(run("diff", wasm("vault_v1"), wasm("vault_v2_risky")).code, 0);
});

test("exits 1 for risky changes with --fail-on risky", () => {
  assert.equal(run("diff", wasm("vault_v1"), wasm("vault_v2_risky"), "--fail-on", "risky").code, 1);
});

test("exits 1 for a breaking upgrade", () => {
  const r = run("diff", wasm("vault_v1"), wasm("vault_v2_breaking"));
  assert.equal(r.code, 1);
  assert.match(r.stdout, /BREAKING\s+fn last_action\s+function removed/);
  assert.match(r.stdout, /result: breaking/);
});

test("prints a JSON report", () => {
  const r = run("diff", wasm("vault_v1"), wasm("vault_v2_breaking"), "--format", "json");
  const report = JSON.parse(r.stdout);
  assert.equal(report.schema, 1);
  assert.equal(report.verdict, "breaking");
  assert.equal(report.summary.breaking, 5);
  assert.equal(report.old.source, "vault_v1.wasm");
  assert.match(report.old.wasmHash, /^[0-9a-f]{64}$/);
});

test("exits 2 on bad input", () => {
  assert.equal(run("diff", "missing.wasm", wasm("vault_v1")).code, 2);
  assert.equal(run("diff", wasm("vault_v1")).code, 2);
  assert.equal(run("diff", wasm("vault_v1"), wasm("vault_v1"), "--format", "xml").code, 2);
  assert.equal(run("nope").code, 2);
});

test("asks for a network when given a contract id", () => {
  const r = run("diff", "C" + "A".repeat(55), wasm("vault_v1"));
  assert.equal(r.code, 2);
  assert.match(r.stderr, /--network or --rpc-url/);
});

test("renders a saved report as markdown", () => {
  const dir = mkdtempSync(join(tmpdir(), "specguard-"));
  const file = join(dir, "report.json");
  assert.equal(run("diff", wasm("vault_v1"), wasm("vault_v2_breaking"), "--out", file).code, 1);
  const r = run("render", file, "--format", "markdown");
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^### SpecGuard: breaking/);
  assert.match(r.stdout, /\| breaking \| `fn last_action` \| function removed \|/);
  assert.match(r.stdout, /`i128` → `u64`/);
});

test("render rejects files that are not reports", () => {
  const dir = mkdtempSync(join(tmpdir(), "specguard-"));
  const file = join(dir, "other.json");
  writeFileSync(file, "{}");
  assert.equal(run("render", file).code, 2);
});

test("snapshot round trip: a build compared to its own snapshot has no changes", () => {
  const dir = mkdtempSync(join(tmpdir(), "specguard-"));
  const snap = join(dir, "snap.json");
  const w = run("snapshot", wasm("events_v1"), "--out", snap);
  assert.equal(w.code, 0);
  assert.match(w.stdout, /4 functions, 0 types, 4 events/);
  const r = run("diff", snap, wasm("events_v1"), "--format", "json");
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(r.stdout).changes.length, 0);
});

test("allow list from --config turns allowed breaks into a pass", () => {
  const dir = mkdtempSync(join(tmpdir(), "specguard-"));
  const config = join(dir, "specguard.json");
  writeFileSync(config, JSON.stringify({ allow: [
    { path: "fn deposit(amount)", reason: "x" }, { path: "fn position", reason: "x" }, { path: "fn last_action", reason: "x" },
    { path: "struct Position.fee", reason: "x" }, { path: "error VaultError::NotFound", reason: "x" },
  ] }));
  const r = run("diff", wasm("vault_v1"), wasm("vault_v2_breaking"), "--config", config);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /5 allowed/);
});

test("shows the stellar subcommand name when run as stellar-specguard", () => {
  // The Stellar CLI runs any `stellar-<name>` on PATH as `stellar <name>`.
  const dir = mkdtempSync(join(tmpdir(), "specguard-"));
  const link = join(dir, "stellar-specguard");
  symlinkSync(join(root, "src/cli.ts"), link);
  const r = spawnSync(process.execPath, [link, "--help"], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^Usage: stellar specguard diff/);
});
