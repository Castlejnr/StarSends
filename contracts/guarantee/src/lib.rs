#![no_std]
//! StarSends delivery-guarantee contract.
//!
//! A sender's dollars (USDC) wait here until a registered payout partner
//! confirms that the receiver got the promised local-currency amount.
//!
//! * Funded   -> the money is locked; the sender can still cancel.
//! * Accepted -> a payout partner has committed to deliver at the locked rate.
//! * Delivered-> the partner confirmed the payout with a proof hash and was paid.
//! * Refunded -> the deadline passed without delivery; anyone can trigger the
//!               refund and the money goes back to the sender's refund address.
//! * Cancelled-> the sender cancelled before a partner accepted.
//!
//! The exchange rate shown to the sender ("Ada gets N75,000") is locked when the
//! transfer is created, and the contract refuses quotes that are stale or too far
//! from a SEP-40 price oracle (for example Reflector's fiat exchange-rate feed).
//! No phone numbers or names go on chain: the receiver is identified by a hash.

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, token, Address, BytesN, Env, Symbol,
};

/// Rates are "local currency units per 1 USDC", scaled by 10^7.
pub const RATE_SCALE: i128 = 10_000_000;
const MAX_FEE_BPS: u32 = 500; // 5%
const BPS: i128 = 10_000;
const MIN_TTL_SECS: u64 = 60;
const MAX_TTL_SECS: u64 = 7 * 24 * 60 * 60;
const DAY_LEDGERS: u32 = 17_280;
const KEEP_LEDGERS: u32 = 60 * DAY_LEDGERS;

// ---------------------------------------------------------------- SEP-40 oracle

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

/// The subset of SEP-40 this contract reads. Prices are in the oracle's base
/// asset (USD for Reflector's fiat feed), so `lastprice(NGN)` is USD per 1 NGN.
#[contractclient(name = "OracleClient")]
pub trait Sep40Oracle {
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
    fn decimals(env: Env) -> u32;
}

// ---------------------------------------------------------------- types

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotFound = 1,
    BadAmount = 2,
    BadTtl = 3,
    UnknownPartner = 4,
    WrongStatus = 5,
    DeadlinePassed = 6,
    NotExpired = 7,
    NoOraclePrice = 8,
    StalePrice = 9,
    RateOutOfBand = 10,
    BadConfig = 11,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Funded,
    Accepted,
    Delivered,
    Refunded,
    Cancelled,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub token: Address,
    pub oracle: Address,
    pub treasury: Address,
    pub fee_bps: u32,
    /// How far (in basis points) a quoted rate may sit from the oracle rate.
    pub max_dev_bps: u32,
    /// How old (in seconds) the oracle price may be.
    pub max_age_secs: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Transfer {
    pub id: u64,
    pub funder: Address,
    pub refund_to: Address,
    pub partner: Address,
    /// USDC locked, 7 decimals.
    pub amount: i128,
    /// Part of `amount` that goes to the treasury on delivery.
    pub fee: i128,
    pub currency: Symbol,
    /// Local currency per 1 USDC, scaled by RATE_SCALE.
    pub rate: i128,
    /// Promised local amount, scaled by RATE_SCALE (7 decimals).
    pub payout_amount: i128,
    /// sha256 of the receiver's normalised phone number plus a salt.
    pub receiver_hash: BytesN<32>,
    pub created_at: u64,
    pub deadline: u64,
    pub status: Status,
    /// Hash of the partner's payout reference, set on delivery.
    pub proof: Option<BytesN<32>>,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Config,
    NextId,
    Partner(Address),
    Transfer(u64),
}

// ---------------------------------------------------------------- events

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Created {
    #[topic]
    pub id: u64,
    pub partner: Address,
    pub amount: i128,
    pub currency: Symbol,
    pub payout_amount: i128,
    pub deadline: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Accepted {
    #[topic]
    pub id: u64,
    pub partner: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Delivered {
    #[topic]
    pub id: u64,
    pub partner: Address,
    pub paid: i128,
    pub fee: i128,
    pub proof: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Refunded {
    #[topic]
    pub id: u64,
    pub to: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Cancelled {
    #[topic]
    pub id: u64,
    pub to: Address,
    pub amount: i128,
}

// ---------------------------------------------------------------- contract

#[contract]
pub struct Guarantee;

#[contractimpl]
impl Guarantee {
    pub fn __constructor(
        env: Env,
        admin: Address,
        token: Address,
        oracle: Address,
        treasury: Address,
        fee_bps: u32,
        max_dev_bps: u32,
        max_age_secs: u64,
    ) {
        let cfg = Config { admin, token, oracle, treasury, fee_bps, max_dev_bps, max_age_secs };
        check_config(&env, &cfg);
        env.storage().instance().set(&Key::Config, &cfg);
        env.storage().instance().set(&Key::NextId, &1u64);
    }

    // ------------------------------------------------------------ admin

    pub fn set_config(
        env: Env,
        oracle: Address,
        treasury: Address,
        fee_bps: u32,
        max_dev_bps: u32,
        max_age_secs: u64,
    ) {
        let mut cfg = config(&env);
        cfg.admin.require_auth();
        cfg.oracle = oracle;
        cfg.treasury = treasury;
        cfg.fee_bps = fee_bps;
        cfg.max_dev_bps = max_dev_bps;
        cfg.max_age_secs = max_age_secs;
        check_config(&env, &cfg);
        env.storage().instance().set(&Key::Config, &cfg);
        bump_instance(&env);
    }

    pub fn set_admin(env: Env, new_admin: Address) {
        let mut cfg = config(&env);
        cfg.admin.require_auth();
        new_admin.require_auth();
        cfg.admin = new_admin;
        env.storage().instance().set(&Key::Config, &cfg);
        bump_instance(&env);
    }

    /// Registers a payout partner (a licensed receiving anchor) for a currency.
    pub fn add_partner(env: Env, partner: Address, currency: Symbol) {
        config(&env).admin.require_auth();
        let key = Key::Partner(partner);
        env.storage().persistent().set(&key, &currency);
        env.storage().persistent().extend_ttl(&key, KEEP_LEDGERS, KEEP_LEDGERS);
        bump_instance(&env);
    }

    pub fn remove_partner(env: Env, partner: Address) {
        config(&env).admin.require_auth();
        env.storage().persistent().remove(&Key::Partner(partner));
        bump_instance(&env);
    }

    // ------------------------------------------------------------ transfers

    /// Locks `amount` USDC from `funder` for delivery by `partner` at `rate`.
    /// Returns the transfer id.
    pub fn create(
        env: Env,
        funder: Address,
        refund_to: Address,
        partner: Address,
        amount: i128,
        currency: Symbol,
        rate: i128,
        receiver_hash: BytesN<32>,
        ttl_secs: u64,
    ) -> u64 {
        funder.require_auth();
        let cfg = config(&env);

        if amount <= 0 || rate <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        if ttl_secs < MIN_TTL_SECS || ttl_secs > MAX_TTL_SECS {
            panic_with_error!(&env, Error::BadTtl);
        }
        match partner_currency(&env, &partner) {
            Some(c) if c == currency => {}
            _ => panic_with_error!(&env, Error::UnknownPartner),
        }
        check_rate(&env, &cfg, &currency, rate);

        let fee = amount * cfg.fee_bps as i128 / BPS;
        let payout_amount = (amount - fee) * rate / RATE_SCALE;
        if payout_amount <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }

        token::Client::new(&env, &cfg.token).transfer(
            &funder,
            &env.current_contract_address(),
            &amount,
        );

        let id: u64 = env.storage().instance().get(&Key::NextId).unwrap_or(1);
        env.storage().instance().set(&Key::NextId, &(id + 1));

        let now = env.ledger().timestamp();
        let t = Transfer {
            id,
            funder,
            refund_to,
            partner: partner.clone(),
            amount,
            fee,
            currency: currency.clone(),
            rate,
            payout_amount,
            receiver_hash,
            created_at: now,
            deadline: now + ttl_secs,
            status: Status::Funded,
            proof: None,
        };
        save(&env, &t);
        bump_instance(&env);

        Created {
            id,
            partner,
            amount,
            currency,
            payout_amount,
            deadline: t.deadline,
        }
        .publish(&env);
        id
    }

    /// The payout partner commits to deliver the locked amount before the deadline.
    pub fn accept(env: Env, id: u64) {
        let mut t = load(&env, id);
        t.partner.require_auth();
        if t.status != Status::Funded {
            panic_with_error!(&env, Error::WrongStatus);
        }
        if env.ledger().timestamp() > t.deadline {
            panic_with_error!(&env, Error::DeadlinePassed);
        }
        t.status = Status::Accepted;
        save(&env, &t);
        Accepted { id, partner: t.partner }.publish(&env);
    }

    /// The partner confirms the receiver was paid. Only now does the partner get
    /// the dollars (minus the fee, which goes to the treasury).
    pub fn confirm(env: Env, id: u64, proof: BytesN<32>) {
        let mut t = load(&env, id);
        t.partner.require_auth();
        if t.status != Status::Accepted {
            panic_with_error!(&env, Error::WrongStatus);
        }
        if env.ledger().timestamp() > t.deadline {
            panic_with_error!(&env, Error::DeadlinePassed);
        }
        let cfg = config(&env);
        let tok = token::Client::new(&env, &cfg.token);
        let paid = t.amount - t.fee;
        tok.transfer(&env.current_contract_address(), &t.partner, &paid);
        if t.fee > 0 {
            tok.transfer(&env.current_contract_address(), &cfg.treasury, &t.fee);
        }
        t.status = Status::Delivered;
        t.proof = Some(proof.clone());
        save(&env, &t);
        Delivered { id, partner: t.partner, paid, fee: t.fee, proof }.publish(&env);
    }

    /// After the deadline, anyone can send an undelivered transfer back in full.
    pub fn refund(env: Env, id: u64) {
        let mut t = load(&env, id);
        if t.status != Status::Funded && t.status != Status::Accepted {
            panic_with_error!(&env, Error::WrongStatus);
        }
        if env.ledger().timestamp() <= t.deadline {
            panic_with_error!(&env, Error::NotExpired);
        }
        let cfg = config(&env);
        token::Client::new(&env, &cfg.token).transfer(
            &env.current_contract_address(),
            &t.refund_to,
            &t.amount,
        );
        t.status = Status::Refunded;
        save(&env, &t);
        Refunded { id, to: t.refund_to, amount: t.amount }.publish(&env);
    }

    /// The sender can cancel until a partner accepts.
    pub fn cancel(env: Env, id: u64) {
        let mut t = load(&env, id);
        t.refund_to.require_auth();
        if t.status != Status::Funded {
            panic_with_error!(&env, Error::WrongStatus);
        }
        let cfg = config(&env);
        token::Client::new(&env, &cfg.token).transfer(
            &env.current_contract_address(),
            &t.refund_to,
            &t.amount,
        );
        t.status = Status::Cancelled;
        save(&env, &t);
        Cancelled { id, to: t.refund_to, amount: t.amount }.publish(&env);
    }

    // ------------------------------------------------------------ reads

    pub fn get(env: Env, id: u64) -> Transfer {
        load(&env, id)
    }

    pub fn config(env: Env) -> Config {
        config(&env)
    }

    pub fn partner_currency(env: Env, partner: Address) -> Option<Symbol> {
        partner_currency(&env, &partner)
    }

    /// The oracle's rate for `currency` (local units per 1 USDC, scaled by 10^7),
    /// so a front end can show the sender a quote the contract will accept.
    pub fn oracle_rate(env: Env, currency: Symbol) -> i128 {
        let cfg = config(&env);
        oracle_rate(&env, &cfg, &currency)
    }
}

// ---------------------------------------------------------------- helpers

fn config(env: &Env) -> Config {
    env.storage()
        .instance()
        .get(&Key::Config)
        .unwrap_or_else(|| panic_with_error!(env, Error::BadConfig))
}

fn check_config(env: &Env, cfg: &Config) {
    if cfg.fee_bps > MAX_FEE_BPS || cfg.max_dev_bps == 0 || cfg.max_dev_bps > 2_000 || cfg.max_age_secs == 0 {
        panic_with_error!(env, Error::BadConfig);
    }
}

fn partner_currency(env: &Env, partner: &Address) -> Option<Symbol> {
    env.storage().persistent().get(&Key::Partner(partner.clone()))
}

fn oracle_rate(env: &Env, cfg: &Config, currency: &Symbol) -> i128 {
    let oracle = OracleClient::new(env, &cfg.oracle);
    let data = oracle
        .lastprice(&Asset::Other(currency.clone()))
        .unwrap_or_else(|| panic_with_error!(env, Error::NoOraclePrice));
    let now = env.ledger().timestamp();
    if data.price <= 0 {
        panic_with_error!(env, Error::NoOraclePrice);
    }
    if now > data.timestamp && now - data.timestamp > cfg.max_age_secs {
        panic_with_error!(env, Error::StalePrice);
    }
    let decimals = oracle.decimals();
    if decimals > 24 {
        panic_with_error!(env, Error::BadConfig);
    }
    // price = USD per 1 local unit (scaled by 10^decimals)
    // rate  = local units per 1 USD (scaled by 10^7)
    10i128.pow(decimals) * RATE_SCALE / data.price
}

fn check_rate(env: &Env, cfg: &Config, currency: &Symbol, rate: i128) {
    let reference = oracle_rate(env, cfg, currency);
    if reference <= 0 {
        panic_with_error!(env, Error::NoOraclePrice);
    }
    let diff = (rate - reference).abs();
    if diff * BPS > reference * cfg.max_dev_bps as i128 {
        panic_with_error!(env, Error::RateOutOfBand);
    }
}

fn load(env: &Env, id: u64) -> Transfer {
    env.storage()
        .persistent()
        .get(&Key::Transfer(id))
        .unwrap_or_else(|| panic_with_error!(env, Error::NotFound))
}

fn save(env: &Env, t: &Transfer) {
    let key = Key::Transfer(t.id);
    env.storage().persistent().set(&key, t);
    env.storage().persistent().extend_ttl(&key, KEEP_LEDGERS, KEEP_LEDGERS);
}

fn bump_instance(env: &Env) {
    env.storage().instance().extend_ttl(KEEP_LEDGERS, KEEP_LEDGERS);
}

#[cfg(test)]
mod test;
