// Normalized view of a contract interface, independent of the XDR shapes.
// Both sides of a comparison are reduced to this before any rule runs.
// Types are kept as their rendered form (`Option<Position>`), which is what
// rules compare and what reports show.

export type Severity = "breaking" | "risky" | "compatible" | "info";

export const SEVERITIES: readonly Severity[] = ["breaking", "risky", "compatible", "info"];

export interface Param {
  name: string;
  type: string;
}

export interface Fn {
  name: string;
  doc: string;
  inputs: Param[];
  output: string;
  /** Custom types referenced directly by the signature. */
  refs: string[];
}

export interface StructType {
  kind: "struct";
  name: string;
  doc: string;
  fields: Param[];
  refs: string[];
}

export interface UnionType {
  kind: "union";
  name: string;
  doc: string;
  cases: { name: string; types: string[] }[];
  refs: string[];
}

export interface EnumType {
  kind: "enum" | "error";
  name: string;
  doc: string;
  cases: { name: string; value: number }[];
  refs: string[];
}

export type CustomType = StructType | UnionType | EnumType;

export interface EventParam {
  name: string;
  type: string;
  location: "topic" | "data";
}

export interface EventSpec {
  name: string;
  doc: string;
  /** Fixed symbols published before the topic params, e.g. ["deposited"]. */
  topics: string[];
  params: EventParam[];
  /** How data params are encoded: a map keyed by name, a vector, or one value. */
  format: "map" | "vec" | "single_value";
  refs: string[];
}

export interface ContractInterface {
  source: string;
  wasmHash: string;
  functions: Fn[];
  types: CustomType[];
  events: EventSpec[];
  meta: Record<string, string>;
  envMeta: { protocol?: number; preRelease?: number };
}

export interface Change {
  severity: Severity;
  rule: string;
  /** Where the change is, e.g. `fn deposit(amount)` or `struct Position.fee`. */
  path: string;
  message: string;
  before?: string;
  after?: string;
  /** Functions affected through a custom type. */
  usedBy?: string[];
  /** Set when the change is listed in the allow list; holds the stated reason. */
  allowed?: string;
}

export interface Report {
  schema: 1;
  old: { source: string; wasmHash: string };
  new: { source: string; wasmHash: string };
  verdict: Exclude<Severity, "info">;
  /** Counts exclude allowed changes. */
  summary: Record<Severity, number>;
  allowed?: number;
  changes: Change[];
}

/** A contract interface saved to a file, so it can be compared without the Wasm or the network. */
export interface Snapshot extends ContractInterface {
  specguardSnapshot: 1;
}

export interface AllowEntry {
  /** Exact change path as printed in a report, e.g. `fn last_action`. */
  path: string;
  /** Optional rule id; when set, only that rule at that path is allowed. */
  rule?: string;
  reason: string;
}
