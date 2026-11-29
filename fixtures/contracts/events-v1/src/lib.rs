#![no_std]
use soroban_sdk::{contract, contractevent, contractimpl, Address, Env};

#[contractevent]
pub struct Deposited {
    #[topic]
    pub from: Address,
    pub amount: i128,
}

#[contractevent(data_format = "vec")]
pub struct Withdrawn {
    #[topic]
    pub to: Address,
    pub amount: i128,
    pub fee: i128,
}

#[contractevent(topics = ["vault", "closed"])]
pub struct Closed {
    #[topic]
    pub owner: Address,
}

#[contractevent(data_format = "single-value")]
pub struct Paused {
    pub by: Address,
}

#[contract]
pub struct Ledger;

#[contractimpl]
impl Ledger {
    pub fn deposit(env: Env, from: Address, amount: i128) {
        from.require_auth();
        Deposited { from, amount }.publish(&env);
    }

    pub fn withdraw(env: Env, to: Address, amount: i128) {
        to.require_auth();
        Withdrawn { to, amount, fee: 0 }.publish(&env);
    }

    pub fn close(env: Env, owner: Address) {
        owner.require_auth();
        Closed { owner }.publish(&env);
    }

    pub fn pause(env: Env, by: Address) {
        by.require_auth();
        Paused { by }.publish(&env);
    }
}
