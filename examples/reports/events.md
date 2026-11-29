### SpecGuard: breaking

| | Source | Wasm hash |
|---|---|---|
| old | `events_v1.wasm` | `6a8320e7b2d8408f` |
| new | `events_v2.wasm` | `eea077c3ff2eb6d0` |

4 breaking, 3 risky, 2 compatible, 0 info

| Severity | Where | Change | Detail |
|---|---|---|---|
| breaking | `fn pause` | function removed | was `pause(by: Address)` |
| breaking | `event Closed` | prefix topics changed; topic filters stop matching | `vault, closed` → `vault, shut` |
| breaking | `event Deposited.amount` | data field removed | was `i128` |
| breaking | `event Deposited.value` | data field added | + `i128` |
| risky | `fn deposit(amount)` | argument renamed | `amount` → `value` |
| risky | `event Paused` | event removed; indexers stop receiving it | was `["paused"] single_value(by: Address)` |
| risky | `event Withdrawn.fee` | data field renamed | `fee` → `charge` |
| compatible | `fn claim` | function added | + `claim(owner: Address, amount: i128)` |
| compatible | `event Claimed` | event added | + `["claimed", owner: Address] map(amount: i128)` |
