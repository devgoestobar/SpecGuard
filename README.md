# SpecGuard

Interface compatibility checker for Soroban contracts.

A Soroban contract can replace its Wasm and keep the same address. That is
convenient, but the new code can quietly change the public interface: a
removed function, a different argument type, a changed struct. Apps, generated
bindings and other contracts that call it then break after the upgrade.

SpecGuard compares the contract spec embedded in two Wasm builds (or two
deployed contracts) and reports every interface change as **breaking**,
**risky** or **compatible**. It exits non-zero on breaking changes, so it can
gate a release in CI.

## Install

```sh
npm install -g stellar-specguard
```

This installs two commands: `specguard`, and `stellar-specguard`, which the
[Stellar CLI](https://developers.stellar.org/docs/tools/cli/plugins) picks up
as a plugin, so `stellar specguard diff ...` works next to the commands you
already use. Node.js 20 or newer.

## Usage

```sh
# two local builds
specguard diff old.wasm new.wasm

# a deployed contract against a new build
specguard diff CBQ...XYZ target/wasm32v1-none/release/app.wasm --network testnet

# machine-readable report
specguard diff old.wasm new.wasm --format json > report.json

# print a saved report as markdown
specguard render report.json --format markdown

# save the interface to a file you commit, then compare builds against it
specguard snapshot target/wasm32v1-none/release/app.wasm --out specguard.snapshot.json
specguard diff specguard.snapshot.json target/wasm32v1-none/release/app.wasm
```

Intentional breaks can be listed, with a reason, in `specguard.json`; see
[Allowed changes](docs/RULES.md#allowed-changes).

Each side can be a `.wasm` file, a contract id, a Wasm hash or a snapshot file. Contract ids and
hashes are fetched read-only over RPC; `--network testnet` and
`--network futurenet` have defaults, mainnet needs `--rpc-url`.

```
$ specguard diff vault_v1.wasm vault_v2_breaking.wasm
old  vault_v1.wasm           6be7f445..0528
new  vault_v2_breaking.wasm  7cc398bc..2adf

BREAKING  fn deposit(amount)          argument type changed
          i128 -> u64
BREAKING  fn position                 return type changed
          Option<Position> -> Position
BREAKING  fn last_action              function removed
          - last_action(owner: Address) -> Option<Action>
BREAKING  struct Position.fee         field added
          + i128
          used by position
BREAKING  error VaultError::NotFound  error code changed
          1 -> 10
          used by deposit, withdraw

5 breaking, 0 risky, 0 compatible, 0 info
result: breaking
```

| Exit code | Meaning |
|---|---|
| 0 | Passed |
| 1 | Breaking changes found (or risky ones, with `--fail-on risky`) |
| 2 | Invalid input or runtime error |

## GitHub Actions

```yaml
- uses: devgoestobar/SpecGuard@v1
  with:
    old: ${{ vars.CONTRACT_ID }}        # deployed contract
    new: target/wasm32v1-none/release/my_contract.wasm
    network: testnet
```

The step fails when the new build breaks the interface (`fail-on: risky` to be
stricter), writes the report to the job summary, and on pull requests posts it
as a comment that is updated on every push (give the job
`pull-requests: write`, or set `comment: false`). Outputs: `verdict`,
`breaking`, `risky`, `report` (path to the JSON report). A complete workflow
that builds the contract first is in
[examples/github-actions/specguard.yml](examples/github-actions/specguard.yml).

## In the browser

[devgoestobar.github.io/SpecGuard/viewer](https://devgoestobar.github.io/SpecGuard/viewer/)
compares two contract versions with nothing to install: enter two contract
ids or Wasm hashes (testnet, futurenet, or mainnet through an RPC URL you
provide) or pick two `.wasm` files. It runs the same engine as the CLI inside
the page; files are never uploaded. Results can be downloaded as JSON, and a
comparison of two ids can be shared as a link.

The same page opens saved reports (`?report=<url-of-report.json>`, or drop a
file on it). The engine bundle in `viewer/engine.js` is built with
`npm run build:web`. Sample reports from the example contracts are in
[examples/reports](examples/reports).

![viewer](docs/evidence/screenshots/viewer-breaking.png)

## What it checks

Functions, arguments, return types, custom types (structs, unions, enums),
error enums, contract events and contract metadata, all read from the `contractspecv0`,
`contractmetav0` and `contractenvmetav0` sections of the Wasm. Each change is
classified as breaking, risky, compatible or info.

The full rule list, and the reasoning behind each one, is in
[docs/RULES.md](docs/RULES.md).

## What it does not check

- Storage layout or data migrations
- Business logic or security issues
- It never signs, submits or executes an upgrade

A clean report means the callable interface did not break. It does not mean
the upgrade is safe in every other respect.

## Development

Requires Node.js 22.18 or newer.

```sh
npm install
npm test
node src/cli.ts diff fixtures/wasm/vault_v1.wasm fixtures/wasm/vault_v2_breaking.wasm
```

`fixtures/contracts` holds a small vault contract and three upgraded versions
of it (compatible, risky, breaking), plus a pair of contracts whose events
change between versions. The built Wasm is committed in
`fixtures/wasm`, so tests do not need Rust. To rebuild it, install the
`stellar` CLI and run `scripts/build-fixtures.sh`.

## Evidence

| | |
|---|---|
| Comparison engine | [src/compare/diff.ts](src/compare/diff.ts), [src/extract/spec.ts](src/extract/spec.ts), rules in [docs/RULES.md](docs/RULES.md) |
| Example contracts | [fixtures/contracts](fixtures/contracts): a vault contract and three upgrades (compatible, risky, breaking) |
| Tests | 51 tests, see [docs/evidence/test-log.txt](docs/evidence/test-log.txt) and the [ci workflow runs](https://github.com/devgoestobar/SpecGuard/actions/workflows/ci.yml) |
| CI gate | [action.yml](action.yml), [example workflow](examples/github-actions/specguard.yml), and the [action self-test](https://github.com/devgoestobar/SpecGuard/actions/workflows/action.yml), which checks the step fails on the breaking upgrade |
| Reports | [examples/reports](examples/reports) in text, JSON and markdown |
| Deployed contract | v1 on testnet, compared against the upgrades: [docs/evidence/testnet](docs/evidence/testnet) |
| Screenshots | [docs/evidence/screenshots](docs/evidence/screenshots) |

## License

MIT
