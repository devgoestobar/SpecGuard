// Browser entry for the viewer: the same engine as the CLI, bundled by
// `npm run build:web` into viewer/engine.js. Nothing here touches the file
// system, and the only network calls are read-only RPC requests.

import { Server } from "@stellar/stellar-sdk/rpc";
import { compare } from "./compare/diff.ts";
import { applyAllowList, parseAllowList } from "./compare/allow.ts";
import { interfaceFromWasm } from "./extract/spec.ts";
import type { ContractInterface, Report } from "./model.ts";

export const RPC_URLS: Record<string, string> = {
  testnet: "https://soroban-testnet.stellar.org",
  futurenet: "https://rpc-futurenet.stellar.org",
};

const CONTRACT_ID = /^C[A-Z2-7]{55}$/;
const WASM_HASH = /^[0-9a-f]{64}$/i;

export type Side = { file: File } | { id: string; rpcUrl: string; network: string };

export async function loadSide(side: Side): Promise<ContractInterface> {
  if ("file" in side) {
    const bytes = new Uint8Array(await side.file.arrayBuffer());
    return interfaceFromWasm(bytes, side.file.name);
  }
  const id = side.id.trim();
  if (!CONTRACT_ID.test(id) && !WASM_HASH.test(id)) throw new Error(`"${id}" is not a contract id (C...) or a Wasm hash`);
  const server = new Server(side.rpcUrl, { allowHttp: side.rpcUrl.startsWith("http://") });
  const bytes = CONTRACT_ID.test(id) ? await server.getContractWasmByContractId(id) : await server.getContractWasmByHash(id, "hex");
  return interfaceFromWasm(new Uint8Array(bytes), `${side.network}:${id}`);
}

export async function compareSides(oldSide: Side, newSide: Side, allowJson?: string): Promise<Report> {
  const [a, b] = await Promise.all([loadSide(oldSide), loadSide(newSide)]);
  const report = compare(a, b);
  if (!allowJson?.trim()) return report;
  return applyAllowList(report, parseAllowList(JSON.parse(allowJson), "allow list")).report;
}
