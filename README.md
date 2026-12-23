# ★ StarSends

**Send money to anyone on WhatsApp. It arrives as promised, or it comes back to you.**

StarSends is a WhatsApp money bot built on [Stellar](https://stellar.org). Every user is a star who can send and receive money in chat. Under the hood, each transfer is held by a Soroban smart contract that only pays out once delivery is confirmed, and refunds the sender automatically if it isn't delivered in time.

Built for **Stellar Hacks: Full Orbit**.

Live site: https://starsends.vercel.app

> Status: work in progress. Everything runs on Stellar **testnet**. No real money moves.

## How it works

1. **Chat the bot.** The sender types `send 50 to +<number>` to the StarSends WhatsApp number.
2. **Pay.** The sender pays by card or bank through a Stellar anchor (SEP-24). They see the exact amount the receiver gets before paying.
3. **The money is locked in the guarantee contract.** The exchange rate is locked and checked against an on-chain price oracle (SEP-40, Reflector).
4. **The receiver taps a forwarded message**, which opens the bot. They choose their bank or mobile money (paid out through a Stellar anchor, SEP-31), or keep the dollars in their StarSends balance.
5. **The payout partner confirms delivery** on chain and only then gets paid. If the deadline passes first, anyone can trigger the refund.

In WhatsApp the bot only talks about dollars and local money. On the web, each user can open their account, reveal their key (standard Stellar 12-word phrase or secret key) and import it into any Stellar wallet such as Freighter.

## Repository layout

| Path | What it is |
| --- | --- |
| `contracts/guarantee` | Soroban delivery-guarantee contract (Rust, soroban-sdk 30) with 13 unit tests |
| `apps/web` | Next.js site deployed to Vercel |
| `apps/bot` | WhatsApp bot server (Node, Hono): webhook, one Stellar account per phone number (SEP-5 12-word phrase, encrypted at rest), quotes from the contract |

## Run it

```bash
# contract tests
cargo test

# contract wasm
stellar contract build   # needs stellar-cli 30+

# website
cd apps/web && npm ci && npm run dev

# bot (tests run offline; the server needs the env vars in apps/bot/src/config.ts)
cd apps/bot && npm ci && npm test
```

## The guarantee contract

States: `Funded -> Accepted -> Delivered`, or `Refunded` (after the deadline, anyone can call), or `Cancelled` (sender, before a partner accepts).

- `create`: locks USDC, checks the quoted rate against the oracle (max deviation and max age), records the promised local amount. The receiver is stored only as a hash of their phone number.
- `accept` / `confirm(proof)`: called by the registered payout partner; `confirm` pays the partner minus the fee, which goes to the treasury.
- `refund` / `cancel`: send everything back to the sender.

## What is real and what is mocked

To be filled in as each piece lands. Card payments and bank or mobile money payouts on testnet are simulated by Stellar's test anchor.

## License

MIT
