// Renders a SpecGuard JSON report, and compares two contract versions in the
// page with the same engine as the CLI (engine.js, loaded on first use).
// Reports and Wasm files never leave the browser; contract ids are fetched
// read-only from the chosen RPC.

const SEVERITIES = ["breaking", "risky", "compatible", "info"];
const $ = (id) => document.getElementById(id);

let current = null;
const hidden = new Set();

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) {
    if (c == null) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

function showError(message) {
  $("error").textContent = message;
  $("error").hidden = false;
}

function load(report, label) {
  if (!report || report.schema !== 1 || !Array.isArray(report.changes)) {
    showError(`${label}: not a SpecGuard report`);
    return;
  }
  current = report;
  $("error").hidden = true;
  $("empty").hidden = true;
  $("compare").hidden = true;
  $("report").hidden = false;
  document.title = `${report.verdict} · ${report.new.source} · SpecGuard`;
  render();
}

function render() {
  const r = current;

  const verdict = $("verdict");
  verdict.className = `verdict sev-${r.verdict}`;
  verdict.textContent = r.verdict;

  $("counts").replaceChildren(
    ...SEVERITIES.map((s) => el("span", { class: r.summary[s] ? `sev-${s}` : "dim" }, `${r.summary[s]} ${s}`)),
    ...(r.allowed ? [el("span", { class: "dim" }, `${r.allowed} allowed`)] : []),
  );

  $("old-source").textContent = r.old.source;
  $("old-hash").textContent = r.old.wasmHash;
  $("new-source").textContent = r.new.source;
  $("new-hash").textContent = r.new.wasmHash;

  $("filters").replaceChildren(
    ...SEVERITIES.filter((s) => r.summary[s] > 0).map((s) => {
      const box = el("input", { type: "checkbox" });
      box.checked = !hidden.has(s);
      box.addEventListener("change", () => {
        box.checked ? hidden.delete(s) : hidden.add(s);
        render();
      });
      return el("label", { class: `sev-${s}` }, box, s);
    }),
  );

  const rows = r.changes
    .filter((c) => !hidden.has(c.severity))
    .map((c) =>
      el("tr", {},
        el("td", {}, el("span", { class: c.allowed ? "sev sev-info" : `sev sev-${c.severity}` }, c.allowed ? "allowed" : c.severity)),
        el("td", { class: "where" }, c.path),
        el("td", {}, c.message),
        el("td", { class: "detail" }, ...detail(c)),
      ),
    );
  $("rows").replaceChildren(...rows);
  $("none").hidden = r.changes.length > 0;
}

function detail(c) {
  const out = [];
  if (c.before !== undefined && c.after !== undefined) {
    out.push(el("div", {}, c.before, el("span", { class: "arrow" }, "→"), c.after));
  } else if (c.before !== undefined) {
    out.push(el("div", {}, `was ${c.before}`));
  } else if (c.after !== undefined) {
    out.push(el("div", {}, `+ ${c.after}`));
  }
  if (c.usedBy?.length) out.push(el("div", {}, `used by ${c.usedBy.join(", ")}`));
  if (c.allowed) out.push(el("div", {}, `allowed (${c.severity}): ${c.allowed}`));
  return out;
}

async function readFile(file) {
  try {
    load(JSON.parse(await file.text()), file.name);
  } catch {
    showError(`${file.name}: could not read JSON`);
  }
}

for (const id of ["file", "file2"]) {
  $(id).addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) readFile(file);
  });
}

let depth = 0;
window.addEventListener("dragenter", (e) => { e.preventDefault(); depth++; $("drop").hidden = false; });
window.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; $("drop").hidden = true; } });
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault();
  depth = 0;
  $("drop").hidden = true;
  const file = e.dataTransfer?.files?.[0];
  if (file) readFile(file);
});

// ------------------------------------------------------------ comparing

const RPC = { testnet: "https://soroban-testnet.stellar.org", futurenet: "https://rpc-futurenet.stellar.org" };
const files = { old: null, new: null };
let shareUrl = null;

for (const side of ["old", "new"]) {
  $(`${side}-file`).addEventListener("change", (e) => {
    files[side] = e.target.files?.[0] ?? null;
    if (files[side]) $(`${side}-id`).value = files[side].name;
  });
  $(`${side}-id`).addEventListener("input", () => {
    files[side] = null;
  });
}

$("network").addEventListener("change", () => {
  $("rpc").hidden = $("network").value !== "mainnet";
});

function sideFor(name, network, rpcUrl) {
  if (files[name]) return { file: files[name] };
  const id = $(`${name}-id`).value.trim();
  if (!id) throw new Error(`${name}: enter a contract id or choose a .wasm file`);
  return { id, rpcUrl, network };
}

async function runCompare() {
  const network = $("network").value;
  const rpcUrl = network === "mainnet" ? $("rpc").value.trim() : RPC[network];
  $("error").hidden = true;
  try {
    if (!rpcUrl) throw new Error("mainnet needs an RPC URL");
    const oldSide = sideFor("old", network, rpcUrl);
    const newSide = sideFor("new", network, rpcUrl);
    $("run").disabled = true;
    $("status").textContent = "comparing...";
    const engine = await import("./engine.js");
    const report = await engine.compareSides(oldSide, newSide, $("allow").value);

    shareUrl = null;
    if ("id" in oldSide && "id" in newSide) {
      const q = new URLSearchParams({ old: oldSide.id, new: newSide.id, network });
      if (network === "mainnet") q.set("rpc", rpcUrl);
      shareUrl = `${location.origin}${location.pathname}?${q}`;
      history.replaceState(null, "", `?${q}`);
    }
    $("share").hidden = !shareUrl;
    load(report, "comparison");
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  } finally {
    $("run").disabled = false;
    $("status").textContent = "";
  }
}

$("compare-form").addEventListener("submit", (e) => {
  e.preventDefault();
  runCompare();
});

$("download").addEventListener("click", () => {
  if (!current) return;
  const blob = new Blob([JSON.stringify(current, null, 2) + "\n"], { type: "application/json" });
  const a = el("a", { href: URL.createObjectURL(blob), download: "specguard-report.json" });
  a.click();
  URL.revokeObjectURL(a.href);
});

$("share").addEventListener("click", async () => {
  if (!shareUrl) return;
  try {
    await navigator.clipboard.writeText(shareUrl);
    $("share").textContent = "link copied";
  } catch {
    prompt("Copy this link", shareUrl);
  }
});

const query = new URLSearchParams(location.search);
if (query.get("old") && query.get("new")) {
  $("old-id").value = query.get("old");
  $("new-id").value = query.get("new");
  const net = query.get("network") ?? "testnet";
  $("network").value = net in RPC || net === "mainnet" ? net : "testnet";
  if (query.get("rpc")) $("rpc").value = query.get("rpc");
  $("rpc").hidden = $("network").value !== "mainnet";
  runCompare();
}

const param = query.get("report");
if (param) {
  fetch(param)
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((json) => load(json, param))
    .catch((err) => showError(`${param}: ${err.message}`));
}
