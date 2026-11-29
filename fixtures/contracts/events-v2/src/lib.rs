#![no_std]
use soroban_sdk::{contract, contractevent, contractimpl, Address, Env};

// `amount` renamed to `value`: data is a map, so the key changes.
#[contractevent]
pub struct Deposited {
    #[topic]
    pub from: Address,
    pub value: i128,
}

// `fee` renamed to `charge`: data is a vec, only position matters.
#[contractevent(data_format = "vec")]
pub struct Withdrawn {
    #[topic]
    pub to: Address,
    pub amount: i128,
    pub charge: i128,
}

// Prefix topic changed: indexers filtering on "closed" stop matching.
#[contractevent(topics = ["vault", "shut"])]
pub struct Closed {
    #[topic]
    pub owner: Address,
}

// New event.
#[contractevent]
pub struct Claimed {
    #[topic]
    pub owner: Address,
    pub amount: i128,
}

// Paused removed.

#[contract]
pub struct Ledger;

#[contractimpl]
impl Ledger {
    pub fn deposit(env: Env, from: Address, value: i128) {
        from.require_auth();
        Deposited { from, value }.publish(&env);
    }

    pub fn withdraw(env: Env, to: Address, amount: i128) {
        to.require_auth();
        Withdrawn { to, amount, charge: 0 }.publish(&env);
    }

    pub fn close(env: Env, owner: Address) {
        owner.require_auth();
        Closed { owner }.publish(&env);
    }

    pub fn claim(env: Env, owner: Address, amount: i128) {
        owner.require_auth();
        Claimed { owner, amount }.publish(&env);
    }
}
