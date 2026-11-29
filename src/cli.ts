#!/usr/bin/env node
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { applyAllowList, parseAllowList } from "./compare/allow.ts";
import { compare } from "./compare/diff.ts";
import { loadInterface, toSnapshot } from "./extract/source.ts";
import { renderMarkdown } from "./report/markdown.ts";
import { renderText } from "./report/text.ts";
import type { Report } from "./model.ts";

// Installed as `stellar-specguard` too, which the Stellar CLI runs as `stellar specguard`.
const PROG = basename(process.argv[1] ?? "").startsWith("stellar-specguard") ? "stellar specguard" : "specguard";

const USAGE = `Usage: ${PROG} diff <old> <new> [options]
       ${PROG} snapshot <source> [--out specguard.snapshot.json]
       ${PROG} render <report.json> [--format text|markdown]

diff compares the public interface of two Soroban contract versions.
Each side can be a .wasm file, a contract id (C...), a Wasm hash, or a
snapshot .json written by snapshot.

snapshot saves a contract's interface to a file you can commit, so later
builds can be compared against it without the network.

render prints a saved JSON report in another format.

Options:
  --format <text|json|markdown>
                           Output format (default: text)
  --out <file>             Also write the JSON report to a file
  --fail-on <breaking|risky>
                           Lowest severity that fails the run (default: breaking)
  --network <name>         testnet or futurenet, for contract ids and hashes
  --rpc-url <url>          RPC endpoint, overrides --network (needed for mainnet)
  --config <file>          Allow list of intentional changes (default: specguard.json if present)
  --no-color               Plain text output
  -h, --help               Show this help

Exit codes:
  0  passed
  1  changes at or above --fail-on found
  2  invalid input or runtime error
`;

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      format: { type: "string", default: "text" },
      out: { type: "string" },
      "fail-on": { type: "string", default: "breaking" },
      network: { type: "string" },
      "rpc-url": { type: "string" },
      config: { type: "string" },
      "no-color": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });

  if (values.help || positionals.length === 0) {
    process.stdout.write(USAGE);
    return 0;
  }

  const [command, oldArg, newArg, ...rest] = positionals;
  const format = values.format;
  if (format !== "text" && format !== "json" && format !== "markdown") return usageError(`unknown format: ${format}`);

  if (command === "render") {
    if (!oldArg || newArg) return usageError("render takes one report file");
    const report = JSON.parse(await readFile(oldArg, "utf8")) as Report;
    if (report.schema !== 1) throw new Error(`${oldArg}: not a SpecGuard report`);
    process.stdout.write(output(report, format, values["no-color"]));
    return 0;
  }

  const opts = { network: values.network, rpcUrl: values["rpc-url"] };

  if (command === "snapshot") {
    if (!oldArg || newArg) return usageError("snapshot takes one source");
    const out = values.out ?? "specguard.snapshot.json";
    const iface = await loadInterface(oldArg, opts);
    await writeFile(out, JSON.stringify(toSnapshot(iface), null, 2) + "\n");
    process.stdout.write(`wrote ${out}: ${iface.functions.length} functions, ${iface.types.length} types, ${iface.events.length} events\n`);
    return 0;
  }

  if (command !== "diff") return usageError(`unknown command: ${command}`);
  if (!oldArg || !newArg || rest.length) return usageError("diff takes exactly two arguments");
  if (values["fail-on"] !== "breaking" && values["fail-on"] !== "risky") return usageError(`--fail-on must be breaking or risky`);

  const [a, b] = await Promise.all([loadInterface(oldArg, opts), loadInterface(newArg, opts)]);
  let report = compare(a, b);

  const configFile = values.config ?? (existsSync("specguard.json") ? "specguard.json" : undefined);
  if (configFile) {
    const text = await readFile(configFile, "utf8").catch(() => {
      throw new Error(`cannot read ${configFile}`);
    });
    const result = applyAllowList(report, parseAllowList(JSON.parse(text), configFile));
    report = result.report;
    for (const u of result.unused) {
      process.stderr.write(`warning: ${configFile}: allow entry "${u.path}" did not match any change\n`);
    }
  }

  if (values.out) await writeFile(values.out, JSON.stringify(report, null, 2) + "\n");
  process.stdout.write(output(report, format, values["no-color"]));

  const failing = values["fail-on"] === "risky" ? report.verdict !== "compatible" : report.verdict === "breaking";
  return failing ? 1 : 0;
}

function output(report: Report, format: "text" | "json" | "markdown", noColor?: boolean): string {
  if (format === "json") return JSON.stringify(report, null, 2) + "\n";
  if (format === "markdown") return renderMarkdown(report);
  const color = !noColor && !process.env.NO_COLOR && process.stdout.isTTY === true;
  return renderText(report, color);
}

// RPC failures can arrive as plain objects ({ code, message }) rather than Errors.
function describe(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) return String((err as { message: unknown }).message);
  return typeof err === "object" ? JSON.stringify(err) : String(err);
}

function usageError(message: string): number {
  process.stderr.write(`error: ${message}\n\n${USAGE}`);
  return 2;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    process.stderr.write(`error: ${describe(err)}\n`);
    process.exitCode = 2;
  },
);
