#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, BytesN, Env, Symbol,
};

// A tiny SEP-40 oracle stand-in: one fiat price, 14 decimals like Reflector.
#[contract]
pub struct MockOracle;

#[contracttype]
enum OKey {
    Price,
    Ts,
}

#[contractimpl]
impl MockOracle {
    pub fn set(env: Env, price: i128, ts: u64) {
        env.storage().instance().set(&OKey::Price, &price);
        env.storage().instance().set(&OKey::Ts, &ts);
    }
    pub fn lastprice(env: Env, _asset: Asset) -> Option<PriceData> {
        let price: Option<i128> = env.storage().instance().get(&OKey::Price);
        let ts: u64 = env.storage().instance().get(&OKey::Ts).unwrap_or(0);
        price.map(|p| PriceData { price: p, timestamp: ts })
    }
    pub fn decimals(_env: Env) -> u32 {
        14
    }
}

const USDC: i128 = 10_000_000; // 1 USDC, 7 decimals
// 1 NGN = 0.00066 USD at 14 decimals -> about 1,515.15 NGN per USD
const NGN_PRICE: i128 = 66_000_000_000;

struct Setup<'a> {
    env: Env,
    c: GuaranteeClient<'a>,
    token: TokenClient<'a>,
    oracle: MockOracleClient<'a>,
    funder: Address,
    sender: Address,
    partner: Address,
    treasury: Address,
}

fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);

    let admin = Address::generate(&env);
    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let token = TokenClient::new(&env, &sac.address());
    let mint = StellarAssetClient::new(&env, &sac.address());

    let oracle_id = env.register(MockOracle, ());
    let oracle = MockOracleClient::new(&env, &oracle_id);
    oracle.set(&NGN_PRICE, &1_000_000);

    let treasury = Address::generate(&env);
    let id = env.register(
        Guarantee,
        (
            admin.clone(),
            sac.address(),
            oracle_id.clone(),
            treasury.clone(),
            100u32, // 1% fee
            200u32, // 2% band
            3_600u64,
        ),
    );
    let c = GuaranteeClient::new(&env, &id);

    let funder = Address::generate(&env);
    let sender = Address::generate(&env);
    let partner = Address::generate(&env);
    mint.mint(&funder, &(1_000 * USDC));
    c.add_partner(&partner, &Symbol::new(&env, "NGN"));

    Setup { env, c, token, oracle, funder, sender, partner, treasury }
}

fn ngn(env: &Env) -> Symbol {
    Symbol::new(env, "NGN")
}

fn hash(env: &Env, b: u8) -> BytesN<32> {
    BytesN::from_array(env, &[b; 32])
}

fn new_transfer(s: &Setup, amount: i128) -> u64 {
    let rate = s.c.oracle_rate(&ngn(&s.env));
    s.c.create(
        &s.funder,
        &s.sender,
        &s.partner,
        &amount,
        &ngn(&s.env),
        &rate,
        &hash(&s.env, 7),
        &3_600,
    )
}

#[test]
fn oracle_rate_inverts_usd_price() {
    let s = setup();
    // 1e14 * 1e7 / 66e9 = 15_151_515_151 -> 1,515.1515151 NGN per USD
    assert_eq!(s.c.oracle_rate(&ngn(&s.env)), 15_151_515_151);
}

#[test]
fn happy_path_pays_partner_and_fee_on_delivery() {
    let s = setup();
    let id = new_transfer(&s, 50 * USDC);
    assert_eq!(s.token.balance(&s.c.address), 50 * USDC);

    let t = s.c.get(&id);
    assert_eq!(t.status, Status::Funded);
    assert_eq!(t.fee, 5_000_000); // 0.5 USDC
    // 49.5 USDC * 1,515.15... NGN
    assert_eq!(t.payout_amount, 495_000_000 * 15_151_515_151 / RATE_SCALE);

    s.c.accept(&id);
    assert_eq!(s.c.get(&id).status, Status::Accepted);
    // money is still held while the partner pays out
    assert_eq!(s.token.balance(&s.partner), 0);

    s.c.confirm(&id, &hash(&s.env, 9));
    let t = s.c.get(&id);
    assert_eq!(t.status, Status::Delivered);
    assert_eq!(t.proof, Some(hash(&s.env, 9)));
    assert_eq!(s.token.balance(&s.partner), 49_5 * USDC / 10);
    assert_eq!(s.token.balance(&s.treasury), 5_000_000);
    assert_eq!(s.token.balance(&s.c.address), 0);
}

#[test]
fn refund_after_deadline_returns_everything() {
    let s = setup();
    let id = new_transfer(&s, 20 * USDC);
    s.c.accept(&id);
    s.env.ledger().with_mut(|l| l.timestamp += 3_601);
    s.c.refund(&id);
    assert_eq!(s.c.get(&id).status, Status::Refunded);
    assert_eq!(s.token.balance(&s.sender), 20 * USDC);
    assert_eq!(s.token.balance(&s.partner), 0);
}

#[test]
fn refund_before_deadline_fails() {
    let s = setup();
    let id = new_transfer(&s, 20 * USDC);
    assert_eq!(s.c.try_refund(&id), Err(Ok(Error::NotExpired.into())));
}

#[test]
fn confirm_after_deadline_fails_so_refund_wins() {
    let s = setup();
    let id = new_transfer(&s, 20 * USDC);
    s.c.accept(&id);
    s.env.ledger().with_mut(|l| l.timestamp += 3_601);
    assert_eq!(
        s.c.try_confirm(&id, &hash(&s.env, 1)),
        Err(Ok(Error::DeadlinePassed.into()))
    );
}

#[test]
fn confirm_needs_accept_first() {
    let s = setup();
    let id = new_transfer(&s, 20 * USDC);
    assert_eq!(
        s.c.try_confirm(&id, &hash(&s.env, 1)),
        Err(Ok(Error::WrongStatus.into()))
    );
}

#[test]
fn sender_can_cancel_until_accepted() {
    let s = setup();
    let id = new_transfer(&s, 10 * USDC);
    s.c.cancel(&id);
    assert_eq!(s.c.get(&id).status, Status::Cancelled);
    assert_eq!(s.token.balance(&s.sender), 10 * USDC);

    let id2 = new_transfer(&s, 10 * USDC);
    s.c.accept(&id2);
    assert_eq!(s.c.try_cancel(&id2), Err(Ok(Error::WrongStatus.into())));
}

#[test]
fn no_double_payout() {
    let s = setup();
    let id = new_transfer(&s, 10 * USDC);
    s.c.accept(&id);
    s.c.confirm(&id, &hash(&s.env, 1));
    assert_eq!(
        s.c.try_confirm(&id, &hash(&s.env, 1)),
        Err(Ok(Error::WrongStatus.into()))
    );
    s.env.ledger().with_mut(|l| l.timestamp += 10_000);
    assert_eq!(s.c.try_refund(&id), Err(Ok(Error::WrongStatus.into())));
}

#[test]
fn rate_far_from_oracle_is_refused() {
    let s = setup();
    let good = s.c.oracle_rate(&ngn(&s.env));
    let greedy = good * 90 / 100; // 10% worse for the receiver
    let r = s.c.try_create(
        &s.funder,
        &s.sender,
        &s.partner,
        &(10 * USDC),
        &ngn(&s.env),
        &greedy,
        &hash(&s.env, 1),
        &3_600,
    );
    assert_eq!(r, Err(Ok(Error::RateOutOfBand.into())));
    // within the 2% band is fine
    let ok = good * 99 / 100;
    s.c.create(
        &s.funder,
        &s.sender,
        &s.partner,
        &(10 * USDC),
        &ngn(&s.env),
        &ok,
        &hash(&s.env, 1),
        &3_600,
    );
}

#[test]
fn stale_oracle_price_is_refused() {
    let s = setup();
    let rate = s.c.oracle_rate(&ngn(&s.env));
    s.oracle.set(&NGN_PRICE, &(1_000_000 - 3_601));
    let r = s.c.try_create(
        &s.funder,
        &s.sender,
        &s.partner,
        &(10 * USDC),
        &ngn(&s.env),
        &rate,
        &hash(&s.env, 1),
        &3_600,
    );
    assert_eq!(r, Err(Ok(Error::StalePrice.into())));
}

#[test]
fn unknown_partner_or_wrong_currency_is_refused() {
    let s = setup();
    let rate = s.c.oracle_rate(&ngn(&s.env));
    let stranger = Address::generate(&s.env);
    let r = s.c.try_create(
        &s.funder,
        &s.sender,
        &stranger,
        &(10 * USDC),
        &ngn(&s.env),
        &rate,
        &hash(&s.env, 1),
        &3_600,
    );
    assert_eq!(r, Err(Ok(Error::UnknownPartner.into())));
    let r = s.c.try_create(
        &s.funder,
        &s.sender,
        &s.partner,
        &(10 * USDC),
        &Symbol::new(&s.env, "KES"),
        &rate,
        &hash(&s.env, 1),
        &3_600,
    );
    assert_eq!(r, Err(Ok(Error::UnknownPartner.into())));
}

#[test]
fn bad_amount_and_ttl_are_refused() {
    let s = setup();
    let rate = s.c.oracle_rate(&ngn(&s.env));
    let r = s.c.try_create(
        &s.funder, &s.sender, &s.partner, &0, &ngn(&s.env), &rate, &hash(&s.env, 1), &3_600,
    );
    assert_eq!(r, Err(Ok(Error::BadAmount.into())));
    let r = s.c.try_create(
        &s.funder, &s.sender, &s.partner, &USDC, &ngn(&s.env), &rate, &hash(&s.env, 1), &10,
    );
    assert_eq!(r, Err(Ok(Error::BadTtl.into())));
}

#[test]
fn only_the_named_partner_can_accept() {
    let s = setup();
    let id = new_transfer(&s, 10 * USDC);
    // Drop the blanket auth mock and authorise someone else: accept must fail.
    s.env.set_auths(&[]);
    assert!(s.c.try_accept(&id).is_err());
}
