#![no_std]
//! A MOCK SEP-40 oracle, used only on testnet when the live Reflector feed
//! has no price for a currency. Its admin sets prices by hand. The StarSends
//! README says plainly when this mock is in use.

use soroban_sdk::{contract, contractimpl, contracttype, Address, Env, Symbol};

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

#[contracttype]
enum Key {
    Admin,
    Price(Symbol),
}

#[contract]
pub struct MockOracle;

#[contractimpl]
impl MockOracle {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
    }

    /// Sets the USD price of one unit of `code`, with 14 decimals like Reflector.
    pub fn set_price(env: Env, code: Symbol, price: i128) {
        let admin: Address = env.storage().instance().get(&Key::Admin).unwrap();
        admin.require_auth();
        let data = PriceData { price, timestamp: env.ledger().timestamp() };
        env.storage().persistent().set(&Key::Price(code), &data);
    }

    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        match asset {
            Asset::Other(code) => env.storage().persistent().get(&Key::Price(code)),
            Asset::Stellar(_) => None,
        }
    }

    pub fn decimals(_env: Env) -> u32 {
        14
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Address as _, Env};

    #[test]
    fn stores_and_reads_a_price() {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let id = env.register(MockOracle, (admin,));
        let c = MockOracleClient::new(&env, &id);
        let ngn = Symbol::new(&env, "NGN");
        assert_eq!(c.lastprice(&Asset::Other(ngn.clone())), None);
        c.set_price(&ngn, &66_000_000_000);
        assert_eq!(c.lastprice(&Asset::Other(ngn)).unwrap().price, 66_000_000_000);
        assert_eq!(c.decimals(), 14);
    }
}
