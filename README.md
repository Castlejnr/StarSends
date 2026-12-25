# ★ StarSends

**Send money to anyone on WhatsApp. It arrives as promised, or it comes back to you.**

StarSends is a WhatsApp money bot built on [Stellar](https://stellar.org). Your phone number is your account, like Telegram's built-in wallet but for WhatsApp, where most of Stellar's real users already chat. Every transfer is held by a Soroban smart contract that only pays out once delivery is confirmed, and refunds the sender if it isn't delivered in time.

Built for **Stellar Hacks: Full Orbit**. Everything runs on Stellar **testnet**; no real money moves.

| | |
| --- | --- |
| Try it in your browser (no WhatsApp needed) | https://starsends.vercel.app/try |
| Website | https://starsends.vercel.app |
| Bot server (status and contract ids) | https://bot-production-878945ae.up.railway.app/api/status |
| Guarantee contract (testnet) | [`CDQSRLVL7XQT35NNGCIRFAHFN3USIUSPRWXO2H2D4XBGRFJ4CNSOP5ZI`](https://stellar.expert/explorer/testnet/contract/CDQSRLVL7XQT35NNGCIRFAHFN3USIUSPRWXO2H2D4XBGRFJ4CNSOP5ZI) |
| Full transfers, card in to payout | [keep as dollars](https://starsends.vercel.app/r/3A24BCM8) · [bank payout](https://starsends.vercel.app/r/YPTSJZC5) |
| Demo video (68 s) | [docs/demo.mp4](docs/demo.mp4) |

## Who it's for

People who send money home: a worker in Lagos paying family in Kano, a student abroad covering rent at home. They already live in WhatsApp. They don't want a wallet app, a seed phrase or a token name. They want to know the money arrives, and to get it back if it doesn't.

StarSends pays out in **Nigeria (NGN), Mexico (MXN), Colombia (COP) and Argentina (ARS)**. The last three are where Stellar is already used to move and cash out money: Mexico and Colombia are among MoneyGram's busiest Stellar cash-out countries and Colombia is where MoneyGram's Stellar app launched first; Argentina is home to most users of Stellar wallets like Vesseo. In all four, WhatsApp is the main messaging app. The receiver's country code picks the money (demo numbers name it: `send 5 to +1… mxn`). Each currency has its own payout partner registered in the contract.

## How it works

1. **Chat the bot.** The sender types `send 50 to +234…`. The bot answers with what the receiver gets in local money, using a rate the contract will accept. The home page shows the same quote live, read from the contract's `oracle_rate` (`GET /api/quote?usd=50`).
2. **Pay.** By card or bank through a Stellar anchor (SEP-10 + SEP-24), or from the dollars already in their StarSends balance (`pay CODE`).
3. **Locked in the guarantee contract.** The dollars (USDC) move from the sender's own Stellar account into the contract. The quoted rate is checked on chain against a SEP-40 price feed (max deviation and max age). The receiver is stored only as a hash of their phone number.
4. **The receiver taps the forwarded message.** It opens WhatsApp with `claim CODE`; the bot replies with a collect link that only works for that number. They choose bank or mobile money, or keep the dollars in StarSends.
5. **The payout partner accepts, pays, and confirms on chain.** Only then does the contract pay the partner (minus a 1% fee to the treasury). If the deadline (3 days) passes first, anyone can trigger a full refund; the server does it itself. The sender can `cancel CODE` until a partner accepts, and the receiver can say no (`decline CODE`, or "Not for me, send it back" on the collect page): the contract returns the money to the sender at once.

Every step leaves a transaction hash on the receipt page.

### Crypto stays out of the chat, but it's all yours

WhatsApp's rules don't allow currency bots to talk crypto, so the bot only speaks dollars and local money. On the web, each user can sign in with a code sent to their own WhatsApp, reveal their standard Stellar 12-word phrase (SEP-5) or secret key, import it into Freighter, LOBSTR or any Stellar wallet, and tell StarSends to delete its copy.

## What is real and what is simulated

| Part | On testnet |
| --- | --- |
| Accounts | Real Stellar accounts, one per phone number (SEP-5 key, encrypted at rest with AES-256-GCM). Funded by friendbot; on mainnet StarSends would sponsor the reserve. |
| Card or bank payment | Real SEP-10 + SEP-24 flow with **Stellar's test anchor** (testanchor.stellar.org). It sends real testnet USDC; the card itself is simulated by the anchor. The test anchor keeps a 10% fee, so a $10 payment locks $9, and the bot tells the sender. |
| Dollars | Circle's testnet USDC (the anchor's asset), through its Stellar Asset Contract. |
| Guarantee contract | Real Soroban contract, deployed by the server on first start. |
| Exchange rate | **Simulated.** Reflector's testnet FX feed has none of these currencies, so the server deploys a labelled mock SEP-40 feed (`contracts/mock-oracle`) with mid-market rates from Dec 24, 2026 (about 1,515 NGN, 19.93 MXN, 3,480 COP, 1,629 ARS per USD; `apps/bot/src/currencies.ts`) and refreshes it every 6 hours. Point it at Reflector for a currency it covers. |
| Payout partner | **Simulated by StarSends' own key.** "Keep as dollars" is a real on-chain payment to the receiver. Bank or mobile money payout is a simulated reference (`SIM-…`) recorded as the delivery proof; a licensed partner (SEP-31 receiving anchor) would pay it and put its own receipt there. |
| WhatsApp | Real WhatsApp Cloud API client and webhook (signature-checked). The `/try` page talks to the same bot through fictional 555-01xx numbers, so anyone can try it without being added to a Meta test number. |

## Repository layout

| Path | What it is |
| --- | --- |
| `contracts/guarantee` | Soroban delivery-guarantee contract (Rust, soroban-sdk 30), 13 unit tests |
| `contracts/mock-oracle` | Labelled stand-in SEP-40 price feed for currencies Reflector lacks |
| `apps/bot` | Bot server (Node, Hono): WhatsApp webhook, accounts, payments, payouts, refunds, self-setup on testnet |
| `apps/web` | Next.js site on Vercel: try page, pay, claim, receipt, account and key export |
| `scripts/testnet-smoke.sh` | Standalone testnet run of the contract with the Stellar CLI (CI job "Testnet run") |

## Run it

```bash
# contract tests and wasm
cargo test
stellar contract build              # stellar-cli 30+

# bot server tests
cd apps/bot && npm ci && npm test

# bot server, on testnet (deploys its own contract on first start)
docker build -f apps/bot/Dockerfile -t starsends-bot .
docker run -p 8080:8080 -v starsends-data:/data starsends-bot
# then open http://localhost:8080/api/status

# website
cd apps/web && npm ci
NEXT_PUBLIC_API_URL=http://localhost:8080 npm run dev   # open /try
```

Bot settings (environment variables, see `apps/bot/src/config.ts`): `WEB_URL`, `PAYOUT_CURRENCY` (default NGN), `MASTER_KEY` (64 hex chars; generated once on the volume if missing), and for WhatsApp `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `BOT_NUMBER`. The webhook URL is `<server>/webhook`.

## The guarantee contract

States: `Funded -> Accepted -> Delivered`, or `Refunded` (after the deadline, anyone can call), or `Cancelled` (sender, before a partner accepts; StarSends also uses this when the receiver declines).

- `create`: locks USDC, checks the quoted rate against the oracle, records the promised local amount and a hash of the receiver.
- `accept` / `confirm(proof)`: only the registered partner for that currency; `confirm` pays the partner minus the fee, which goes to the treasury, and stores the 32-byte delivery proof.
- `refund` / `cancel`: send everything back to the sender.

## Not done yet

- Real payout partners per country (SEP-31) and a live NGN price feed.
- Sponsored account reserves instead of friendbot.
- Postgres instead of a JSON file for the bot's store.

## License

MIT
