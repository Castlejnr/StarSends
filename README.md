<img src="docs/logo.png" alt="StarSends logo" width="120" />

# StarSends

**One star sends. Another receives. Stars transacting in Stellar's Orbit.**

Send money to anyone on WhatsApp, without leaving WhatsApp. It arrives as promised, or it comes back to you.

**Same app, two chats.** You agree the deal in your usual WhatsApp chat with the seller. You pay in a separate chat, your own chat with the StarSends bot, in the same WhatsApp app. The seller's chat never sees the payment, and neither of you opens a bank app.

StarSends is a WhatsApp money bot built on [Stellar](https://stellar.org). Your phone number is your account, like Telegram's built-in wallet but for WhatsApp. Every send is held by a Soroban smart contract that pays out only once delivery is confirmed, and refunds the sender if it isn't delivered in 3 days.

Everything runs on Stellar **testnet**; no real money moves. Five parts are simulated and labelled wherever they appear: the exchange rates, the bank side of local payments in, the card charge behind auto top-up, the account name check, and bank payouts ([details](#what-is-real-and-what-is-simulated)).

| | |
| --- | --- |
| **Watch first: the StarSends film, 45 seconds** | [docs/deal-film.mp4](docs/deal-film.mp4) |
| Then: demo walkthrough, 2 minutes, recorded live | [docs/demo.mp4](docs/demo.mp4) |
| The film on X | [x.com/Mahoragapolymat/status/2137579451944759364](https://x.com/Mahoragapolymat/status/2137579451944759364) |
| Try it in your browser: the live bot in a WhatsApp-style chat | [starsends.online/try](https://starsends.online/try) |
| Guarantee contract (testnet) | [`CDQSRLVL7XQT35NNGCIRFAHFN3USIUSPRWXO2H2D4XBGRFJ4CNSOP5ZI`](https://stellar.expert/explorer/testnet/contract/CDQSRLVL7XQT35NNGCIRFAHFN3USIUSPRWXO2H2D4XBGRFJ4CNSOP5ZI) |
| Bot server (status and contract ids) | https://bot-production-878945ae.up.railway.app/api/status |
| Real testnet sends, every step on chain | [$40 to a seller, one tap from a balance](https://starsends.online/r/KWC8HTP2) · [$5 to Brazil, to a bank account](https://starsends.online/r/8583YZJX) · [to a Stellar wallet](https://starsends.online/r/AV7FKAR6) |

## The problem

A lot of buying and selling already happens inside WhatsApp. People agree a deal in their WhatsApp chat with a vendor, then have to leave WhatsApp for a banking app to pay, copy an account number, wait for a code and send a screenshot as proof. The seller has to leave too, to check that the money came in. People sending money home have the same problem, and no way to get it back if it goes wrong.

StarSends removes that step. The buyer switches to their StarSends chat (a separate chat with the StarSends bot, still inside WhatsApp), shares the seller's contact, taps the amount and approves it, with their face or fingerprint if they turned that on. The seller is told straight away in their own StarSends chat and chooses where it goes: kept as dollars, or sent to their bank or mobile money in their own money. Neither of them leaves WhatsApp, and the guarantee contract holds the money until it's delivered.

## For the judges, in one table

| Judging question | What to check |
| --- | --- |
| **Working product:** does it run and do what this README says? | Open [/try](https://starsends.online/try): it talks to the same live bot on testnet. Every receipt links each step to its transaction on stellar.expert. 49 bot tests and 13 contract tests run in CI. |
| **Innovation:** is it new for Stellar? | A Telegram-Wallet-style money account inside WhatsApp, where crypto never shows in WhatsApp; delivery guaranteed by a Soroban contract with an on-chain rate check; phone-number and WhatsApp-username Stellar addresses (SEP-2 federation); passkey (fingerprint or face) approval of each send. |
| **Market fit:** who would use it? | WhatsApp sellers and buyers, and people sending money home, in 7 countries where WhatsApp is the main messaging app and Stellar is already used to move money. Built to follow WhatsApp's rules for businesses ([what we checked](docs/FEATURES.md#built-to-follow-whatsapps-rules-for-businesses)). |
| **Code quality:** would another developer build on it? | A small Rust contract with unit tests, a typed Node bot server with tests and end-to-end scripts that run in GitHub Actions, and `AGENTS.md` for a quick tour. Everything unfinished is listed under [Not done yet](#not-done-yet). |

## How to run

**Quickest check (about 5 minutes, nothing to install):**

1. Open https://starsends.online/try and pick a country. Type `hi` in the receiver chat, then tap **+** in the sender chat, share the contact and tap **$5**.
2. Tap **Pay $5.00**, then **Pay $5.00 by bank, app or card**, pick a country and a way to pay, and tap **I've sent it** (test details only). Or choose the card and fill Stellar's test anchor form with any test details (amount 5).
3. After about a minute the receiver chat gets its own message. Tap **Get my money** and pick bank, a Stellar wallet or dollars.
4. Open the receipt and tap any step: each one opens its transaction on stellar.expert.

**Build and test it yourself.** You need Node 22 or later, Rust 1.91 or later with the `wasm32v1-none` target (`rustup target add wasm32v1-none`), stellar-cli 30 or later to build the wasm, and Docker to run the bot server. The two test commands need no network access to Stellar:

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

## How it works

1. **Chat the bot.** The sender taps + in the StarSends chat, shares a contact and taps $5, $10 or $20, or types `send 50 to +234…` or `send 50 to @username`. The sender only ever sees dollars: the amount, the 1% fee and their balance. The receiver sees their own money when they collect, at a rate the contract checks on chain (`oracle_rate`, `GET /api/quote?usd=50`).
2. **Pay.** By card or bank through a Stellar anchor (SEP-10 + SEP-24), or from the dollars already in their StarSends balance (`pay CODE`).
3. **Locked in the guarantee contract.** The dollars (USDC) move from the sender's own Stellar account into the contract. The quoted rate is checked on chain against a SEP-40 price feed (max deviation and max age). The receiver is stored only as a hash of their phone number.
4. **The receiver hears about it, with no forwarding.** WhatsApp only lets a business message people who wrote to it first (freely for 24 hours, then with an approved template), so:
   - a receiver who has used StarSends gets the bot's message straight away, with a **Get my money** button;
   - any receiver who says "hi" to StarSends sees the money waiting for their number or username, with no code to type;
   - for a first-time receiver, the sender's "Paid" message has one **Tell on WhatsApp** button that opens their chat with the friend, the note already written. After that first collect, later sends reach the friend on their own.

   The button opens a collect page that only works for the receiver. They choose bank or mobile money, their own Stellar wallet, or keep the dollars in StarSends. Optional: set `WHATSAPP_TEMPLATE_MONEY` (and `WHATSAPP_TEMPLATE_LANG`) to an approved utility template (body `{{1}}` amount, `{{2}}` sender, one URL button with the claim path as its suffix) to reach past receivers after 24 hours.
5. **The payout partner accepts, pays, and confirms on chain.** Only then does the contract pay the partner (minus a 1% fee to the treasury). If the deadline (3 days) passes first, anyone can trigger a full refund; the server does it itself. The sender can `cancel CODE` until a partner accepts, and the receiver can say no (`decline CODE`, or "Not for me, send it back" on the collect page): the contract returns the money to the sender at once.

Every step leaves a transaction hash on the receipt page.

### What people can do

- **Sender:** start a send by sharing a contact, or type `send 20 to @ana`; pay in one tap from a dollar balance, approved with face or fingerprint; or pay by bank, app, card or any Stellar wallet; optional auto top-up; cancel before it's collected; see every step on the receipt.
- **Receiver:** get a WhatsApp message with a **Get my money** button; keep it as dollars, send it to a bank or mobile money in their own money (they pick the bank, type the number and see the name on the account before it goes), or to their own Stellar wallet; or send it back; optionally pick a usual place so later money goes there on its own.

Every feature, the Stellar wallet integrations and the WhatsApp rules we checked are in [docs/FEATURES.md](docs/FEATURES.md).

## Who it's for

- **WhatsApp sellers and their customers**, who already agree deals in their WhatsApp chat with each other and want to pay and get paid without leaving WhatsApp: the buyer pays from their own StarSends chat, not the deal chat.
- **People sending money home**, who already live in WhatsApp and don't want a wallet app, a seed phrase or a token name. They want to know the money arrives, and to get it back if it doesn't.

StarSends pays out in **7 countries: Nigeria (NGN), Mexico (MXN), Colombia (COP), Argentina (ARS), Brazil (BRL), Ecuador and El Salvador (both USD)**. They follow where Stellar is already used to move and cash out money: MoneyGram names Mexico, Colombia and Ecuador among its busiest countries on Stellar, its Stellar stablecoin balance launched first in Colombia and then El Salvador, and the Stellar Development Foundation's regional push names Mexico, Argentina, Colombia and Brazil. Nigeria is one of the largest stablecoin markets. In all seven, WhatsApp is the main messaging app. Ecuador and El Salvador use the US dollar, so their receivers get dollars with no exchange. The receiver's country code picks the money (demo numbers name it: `send 5 to +1… mxn`). Each currency has its own payout partner registered in the contract.

As StarSends grows, the plan is to add more local banks and countries, starting where WhatsApp is used the most.

## One full transfer on testnet, step by step

Receipt [8583YZJX](https://starsends.online/r/8583YZJX): $5 to Brazil, started by sharing a contact, paid by card through Stellar's test anchor, collected to a bank account (simulated payout, reference SIM-4658FB56). Every step is a testnet transaction:

| Step | Transaction |
| --- | --- |
| Card or bank payment arrived (test anchor, SEP-24) | [`e16d1fd74932ab8e314e4be9d0346707d0fb02f01c2aec90ada704fd015b3cb7`](https://stellar.expert/explorer/testnet/tx/e16d1fd74932ab8e314e4be9d0346707d0fb02f01c2aec90ada704fd015b3cb7) |
| StarSends paid the card partner's fee | [`3d9d7c5e3b24ff683ab78dacc3324e5bb5fc6f759a98b53334e354ca3e82d902`](https://stellar.expert/explorer/testnet/tx/3d9d7c5e3b24ff683ab78dacc3324e5bb5fc6f759a98b53334e354ca3e82d902) |
| Money locked in the guarantee contract | [`ec1f33dd5373a6928f1ae682373503df55476f0ccf66466711b8fe972b704c16`](https://stellar.expert/explorer/testnet/tx/ec1f33dd5373a6928f1ae682373503df55476f0ccf66466711b8fe972b704c16) |
| Payout partner accepted | [`3499eb3437888d08b8e40164fb1ceeb1e673129d22789fce3bad2b4fd30d87bf`](https://stellar.expert/explorer/testnet/tx/3499eb3437888d08b8e40164fb1ceeb1e673129d22789fce3bad2b4fd30d87bf) |
| Delivery confirmed, contract paid out | [`2d6a9ce7a965ab6511b26968e2b6cc4cd0d06c3cdd226bf48b7fa7b7f13e7362`](https://stellar.expert/explorer/testnet/tx/2d6a9ce7a965ab6511b26968e2b6cc4cd0d06c3cdd226bf48b7fa7b7f13e7362) |

A second one, collected to a Stellar wallet: receipt [AV7FKAR6](https://starsends.online/r/AV7FKAR6), locked in [`8035da5e8f65160fa7025d0c8c9ae367e83d2fa8435b5c5860813d277d0749ac`](https://stellar.expert/explorer/testnet/tx/8035da5e8f65160fa7025d0c8c9ae367e83d2fa8435b5c5860813d277d0749ac), paid out in [`8324e559b3540d29bd0db4d90b0e6c65debb5b9dbd9cf2639472d1af6e48d810`](https://stellar.expert/explorer/testnet/tx/8324e559b3540d29bd0db4d90b0e6c65debb5b9dbd9cf2639472d1af6e48d810), USDC to the wallet in [`f259c2068c006f1fab90dacf0d03bdcc64085d9f0f8e42ace9409a3a3fcae26a`](https://stellar.expert/explorer/testnet/tx/f259c2068c006f1fab90dacf0d03bdcc64085d9f0f8e42ace9409a3a3fcae26a).

## What is real and what is simulated

| Part | On testnet |
| --- | --- |
| Accounts | Real Stellar accounts, one per phone number (SEP-5 key, encrypted at rest with AES-256-GCM). Funded by friendbot; on mainnet StarSends would sponsor the reserve. |
| Local bank and app payments (bank transfer, OPay, PalmPay, Moniepoint, Kuda, USSD, Pix, SPEI, PSE, Nequi, Mercado Pago) | **Bank side simulated.** No Stellar testnet anchor moves real naira, reais or pesos, so the pay page shows each country's real steps with test details that start with TEST (no real bank accepts them), and when the sender taps "I've sent it", StarSends' treasury sends the USDC a deposit anchor would, then the send is locked in the guarantee contract as usual (receipt label: "bank side simulated on the test network"). On mainnet this step becomes a SEP-24 deposit at a licensed local anchor, for example [Cowrie](https://www.stellar.org/blog/cowries-cross-border-payment-services-for-nigeria-powered-by-stellar), which takes naira by bank transfer, or [MoneyGram](https://www.stellar.org/moneygram) for cash. |
| Card payment | Real SEP-10 + SEP-24 flow with **Stellar's test anchor** (testanchor.stellar.org). It sends real testnet USDC; the card itself is simulated by the anchor. The test anchor keeps a 10% fee. When the test anchor fails (in late December 2026 it ran out of test USDC), StarSends' treasury pays the send so it never gets stuck, and the receipt says so. On sends under $20 StarSends pays that fee from its treasury, so the full amount is locked (the receipt shows "Card partner fee: Paid by StarSends"); on bigger sends what arrived is locked and the bot tells the sender. |
| Dollars | Circle's testnet USDC (the anchor's asset), through its Stellar Asset Contract. |
| Dollar balance, Add money and one-tap send | Real. A top-up is paid like a send (bank, app, card or Stellar wallet) and lands as USDC in the person's own Stellar account; "Send now" locks it from there into the guarantee contract. |
| Auto top-up | **Card charge simulated.** The trigger and the top-up are real (USDC lands in their account), but no card can be saved on testnet, so StarSends' treasury pays it (receipt label: "card charge simulated on the test network"). On mainnet the saved card would sit with a licensed payment partner. |
| Fingerprint or face approval | Real passkeys (WebAuthn, the same standard Stellar passkey wallets use). The phone signs each send, and the bot server checks the signature, the face or fingerprint check, and a one-time challenge before the balance moves (`apps/bot/src/passkeys.ts`, tested with a software device in `test/passkeys.test.ts`). The check runs on StarSends' server, not yet in a Soroban smart wallet. |
| Guarantee contract | Real Soroban contract, deployed by the server on first start. |
| Exchange rate | **Simulated.** Reflector's testnet FX feed has none of these currencies, so the server deploys a labelled mock SEP-40 feed (`contracts/mock-oracle`) with mid-market rates from Dec 24-25, 2026 (about 1,515 NGN, 19.93 MXN, 3,480 COP, 1,629 ARS, 5.65 BRL per USD, and 1 for the US dollar; `apps/bot/src/currencies.ts`) and refreshes it every 6 hours. Point it at Reflector for a currency it covers. |
| Account name check | **Simulated.** The collect page shows the name on the account once the bank and number are in, and the payout uses that name. With no bank behind the test network, the name is made up from the number and labelled. On mainnet: NIBSS name enquiry through Paystack (`GET /bank/resolve`) in Nigeria, the Pix directory in Brazil, the CLABE check in Mexico (its first 3 digits name the bank) and the CBU, CVU or alias lookup in Argentina (`apps/bot/src/namecheck.ts`). |
| Payout partner | **Simulated by StarSends' own key.** "Keep as dollars" is a real on-chain payment to the receiver. Bank or mobile money payout is a simulated reference (`SIM-…`) recorded as the delivery proof; a licensed partner (SEP-31 receiving anchor) would pay it and put its own receipt there. |
| WhatsApp | Real WhatsApp Cloud API client and webhook (signature-checked). For judging, the bot's own WhatsApp number is not connected: the `/try` page talks to the same live bot through fictional 555-01xx numbers and demo usernames, so anyone can try every flow without being added to a Meta test number. |

## Built during Stellar Hacks: Full Orbit

StarSends was started from an empty repository during the hackathon. Nothing in it was written before the event: submissions opened on December 14, 2026, and the [first commit](https://github.com/Castlejnr/StarSends/commit/525850779a8eecc391710115dfceecaf05ff55bb) is from December 23, 2026 at 08:57 UTC. Every commit since is in the [commit history](https://github.com/Castlejnr/StarSends/commits/main). No earlier project, contract or code was reused.

**The Stellar parts it uses**

| Part | Where |
| --- | --- |
| Soroban guarantee contract (holds each send, pays out on confirmed delivery, refunds after the deadline) | `contracts/guarantee`, deployed on testnet |
| SEP-40 price feed interface (a labelled mock feed on testnet) | `contracts/mock-oracle` |
| USDC through its Stellar Asset Contract | Circle's testnet USDC |
| SEP-10 sign-in and SEP-24 deposits with Stellar's test anchor (card payments) | `apps/bot/src/anchor.ts` |
| SEP-7 pay links and QR codes, and copy-the-address payments matched by memo | `apps/bot/src/flows.ts`, `apps/web/components/WalletLink.tsx` |
| Stellar Wallets Kit (Varial, xBull, LOBSTR, Albedo and others) | `apps/web/components/WalletPay.tsx` |
| SEP-1 stellar.toml and SEP-2 federation (phone number and username Stellar addresses) | `apps/web/app/.well-known/stellar.toml/route.ts`, `/federation` on the bot |
| SEP-5 keys, one Stellar account per phone number | `apps/bot/src/wallet.ts` |
| Stellar DEX path payment (StarSends buys its test USDC with test XLM) | `apps/bot/src/flows.ts` |

## Repository layout

| Path | What it is |
| --- | --- |
| `contracts/guarantee` | Soroban delivery-guarantee contract (Rust, soroban-sdk 30), 13 unit tests |
| `contracts/mock-oracle` | Labelled stand-in SEP-40 price feed for currencies Reflector lacks |
| `apps/bot` | Bot server (Node, Hono): WhatsApp webhook, accounts, payments, payouts, refunds, self-setup on testnet |
| `apps/web` | Next.js site on Vercel: try page, pay, claim, receipt, account and key export |
| `apps/bot/scripts` | End-to-end checks against a running bot on testnet (sending, wallets, countries, notifications, the usual place, three payouts through one partner at once), each also a GitHub Actions workflow |
| `AGENTS.md` | Short notes for AI agents and reviewers: layout, commands, what is simulated |
| `scripts/testnet-smoke.sh` | Standalone testnet run of the contract with the Stellar CLI (CI job "Testnet run") |

## The guarantee contract

States: `Funded -> Accepted -> Delivered`, or `Refunded` (after the deadline, anyone can call), or `Cancelled` (sender, before a partner accepts; StarSends also uses this when the receiver declines).

- `create`: locks USDC, checks the quoted rate against the oracle, records the promised local amount and a hash of the receiver.
- `accept` / `confirm(proof)`: only the registered partner for that currency; `confirm` pays the partner minus the fee, which goes to the treasury, and stores the 32-byte delivery proof.
- `refund` / `cancel`: send everything back to the sender.

## Not done yet

- Real payout partners per country (SEP-31) and live price feeds for the 7 currencies.
- Muxed (`M…`) addresses.
- Real local deposit anchors per country (bank transfer, Pix, SPEI and the rest are simulated on testnet).
- Passkey smart wallets on Soroban (secp256r1 signatures checked on chain), so the fingerprint or face approval is enforced by the contract and not only by StarSends' server.
- A real saved card for auto top-up, held by a licensed payment partner.
- Sponsored account reserves instead of friendbot.
- Postgres instead of a JSON file for the bot's store.

## License

MIT
