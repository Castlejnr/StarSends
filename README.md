<img src="docs/logo.png" alt="StarSends logo" width="120" />

# StarSends

**Send money to anyone on WhatsApp. It arrives as promised, or it comes back to you.**

StarSends is a WhatsApp money bot built on [Stellar](https://stellar.org). Your phone number is your account, like Telegram's built-in wallet but for WhatsApp, where most of Stellar's real users already chat. Every transfer is held by a Soroban smart contract that only pays out once delivery is confirmed, and refunds the sender if it isn't delivered in time.

Built for **Stellar Hacks: Full Orbit**. Everything runs on Stellar **testnet**; no real money moves. Four parts are simulated, and said so wherever they appear: the exchange rates come from a labelled mock price feed, the bank side of local payments in (bank transfer, OPay, Pix and the rest) is played by StarSends' test money, the card charge behind auto top-up is played by StarSends' test money, and bank and mobile money payouts are a recorded reference rather than a real bank transfer (see [What is real and what is simulated](#what-is-real-and-what-is-simulated)).

| | |
| --- | --- |
| Watch first: motion film, 51 seconds | [docs/motion-film.mp4](docs/motion-film.mp4) |
| Then: demo walkthrough, 2 minutes, recorded live | [docs/demo.mp4](docs/demo.mp4) |
| Try it in your browser: the live bot in a WhatsApp-style chat | [StarSends /try](https://starsends.vercel.app/try) |
| Website | https://starsends.vercel.app |
| Bot server (status and contract ids) | https://bot-production-878945ae.up.railway.app/api/status |
| Guarantee contract (testnet) | [`CDQSRLVL7XQT35NNGCIRFAHFN3USIUSPRWXO2H2D4XBGRFJ4CNSOP5ZI`](https://stellar.expert/explorer/testnet/contract/CDQSRLVL7XQT35NNGCIRFAHFN3USIUSPRWXO2H2D4XBGRFJ4CNSOP5ZI) |
| Full transfers, card in to payout | [keep as dollars](https://starsends.vercel.app/r/3A24BCM8) · [bank payout](https://starsends.vercel.app/r/YPTSJZC5) · [Brazil, sent by username, collected to a Stellar wallet](https://starsends.vercel.app/r/HVR7JB7H) · [receiver told by the bot, no forwarding](https://starsends.vercel.app/r/8H698G9P) · [started by sharing a contact, no card fee, to a wallet](https://starsends.vercel.app/r/44VEGXFE) · [same, to a bank account in reais](https://starsends.vercel.app/r/8583YZJX) |

### One full transfer on testnet, step by step

Receipt [8583YZJX](https://starsends.vercel.app/r/8583YZJX): $5 to Brazil, started by sharing a contact, paid by card through Stellar's test anchor, collected to a bank account (simulated payout, reference SIM-4658FB56). Every step is a testnet transaction:

| Step | Transaction |
| --- | --- |
| Card or bank payment arrived (test anchor, SEP-24) | [`e16d1fd74932ab8e314e4be9d0346707d0fb02f01c2aec90ada704fd015b3cb7`](https://stellar.expert/explorer/testnet/tx/e16d1fd74932ab8e314e4be9d0346707d0fb02f01c2aec90ada704fd015b3cb7) |
| StarSends paid the card partner's fee | [`3d9d7c5e3b24ff683ab78dacc3324e5bb5fc6f759a98b53334e354ca3e82d902`](https://stellar.expert/explorer/testnet/tx/3d9d7c5e3b24ff683ab78dacc3324e5bb5fc6f759a98b53334e354ca3e82d902) |
| Money locked in the guarantee contract | [`ec1f33dd5373a6928f1ae682373503df55476f0ccf66466711b8fe972b704c16`](https://stellar.expert/explorer/testnet/tx/ec1f33dd5373a6928f1ae682373503df55476f0ccf66466711b8fe972b704c16) |
| Payout partner accepted | [`3499eb3437888d08b8e40164fb1ceeb1e673129d22789fce3bad2b4fd30d87bf`](https://stellar.expert/explorer/testnet/tx/3499eb3437888d08b8e40164fb1ceeb1e673129d22789fce3bad2b4fd30d87bf) |
| Delivery confirmed, contract paid out | [`2d6a9ce7a965ab6511b26968e2b6cc4cd0d06c3cdd226bf48b7fa7b7f13e7362`](https://stellar.expert/explorer/testnet/tx/2d6a9ce7a965ab6511b26968e2b6cc4cd0d06c3cdd226bf48b7fa7b7f13e7362) |

A second one, collected to a Stellar wallet: receipt [AV7FKAR6](https://starsends.vercel.app/r/AV7FKAR6), locked in [`8035da5e8f65160fa7025d0c8c9ae367e83d2fa8435b5c5860813d277d0749ac`](https://stellar.expert/explorer/testnet/tx/8035da5e8f65160fa7025d0c8c9ae367e83d2fa8435b5c5860813d277d0749ac), paid out in [`8324e559b3540d29bd0db4d90b0e6c65debb5b9dbd9cf2639472d1af6e48d810`](https://stellar.expert/explorer/testnet/tx/8324e559b3540d29bd0db4d90b0e6c65debb5b9dbd9cf2639472d1af6e48d810), USDC to the wallet in [`f259c2068c006f1fab90dacf0d03bdcc64085d9f0f8e42ace9409a3a3fcae26a`](https://stellar.expert/explorer/testnet/tx/f259c2068c006f1fab90dacf0d03bdcc64085d9f0f8e42ace9409a3a3fcae26a).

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

## Who it's for

People who send money home: a worker in Lagos paying family in Kano, a student abroad covering rent at home. They already live in WhatsApp. They don't want a wallet app, a seed phrase or a token name. They want to know the money arrives, and to get it back if it doesn't.

A lot of buying and selling already happens inside WhatsApp. People order from vendors and WhatsApp stores, agree on the price in the chat, and then have to leave for a separate banking app to pay, and the seller has to leave too to check that the money came in. StarSends aims to remove that step: once a deal is agreed on WhatsApp, the buyer pays in the same chat and the seller is told there when the money is held for them, without either of them opening another app. The guarantee contract adds what a bank transfer doesn't: the money is held until delivery is confirmed, and goes back to the buyer if it never arrives. That is where we plan to keep building StarSends on Stellar.

The current build covers seven countries where WhatsApp is part of everyday life, with each country's popular banks, money apps and cards. As StarSends grows, the plan is to add more local banks and more countries, starting with the places that use WhatsApp the most and working down to those that use it less.

StarSends pays out in **7 countries: Nigeria (NGN), Mexico (MXN), Colombia (COP), Argentina (ARS), Brazil (BRL), Ecuador and El Salvador (both USD)**. They follow where Stellar is already used to move and cash out money: MoneyGram names Mexico, Colombia and Ecuador among its busiest countries on Stellar, its Stellar stablecoin balance launched first in Colombia and then El Salvador, and the Stellar Development Foundation's regional push names Mexico, Argentina, Colombia and Brazil. Nigeria is one of the largest stablecoin markets. In all seven, WhatsApp is the main messaging app. Ecuador and El Salvador use the US dollar, so their receivers get dollars with no exchange. The receiver's country code picks the money (demo numbers name it: `send 5 to +1… mxn`). Each currency has its own payout partner registered in the contract.

## How it works

1. **Chat the bot.** The sender taps + in the StarSends chat, shares a contact and taps $5, $10 or $20, or types `send 50 to +234…` or `send 50 to @username`. The bot answers with what the receiver gets in local money, using a rate the contract will accept. The home page shows the same quote live, read from the contract's `oracle_rate` (`GET /api/quote?usd=50`).
2. **Pay.** By card or bank through a Stellar anchor (SEP-10 + SEP-24), or from the dollars already in their StarSends balance (`pay CODE`).
3. **Locked in the guarantee contract.** The dollars (USDC) move from the sender's own Stellar account into the contract. The quoted rate is checked on chain against a SEP-40 price feed (max deviation and max age). The receiver is stored only as a hash of their phone number.
4. **The receiver hears about it, with no forwarding.** WhatsApp only lets a business message people who wrote to it first (freely for 24 hours, then with an approved template), so:
   - a receiver who has used StarSends gets the bot's message straight away, with a **Get my money** button;
   - any receiver who says "hi" to StarSends sees the money waiting for their number or username, with no code to type;
   - for a first-time receiver, the sender's "Paid" message has one **Tell on WhatsApp** button that opens their chat with the friend, the note already written. After that first collect, later sends reach the friend on their own.

   The button opens a collect page that only works for the receiver. They choose bank or mobile money, their own Stellar wallet, or keep the dollars in StarSends. Optional: set `WHATSAPP_TEMPLATE_MONEY` (and `WHATSAPP_TEMPLATE_LANG`) to an approved utility template (body `{{1}}` amount, `{{2}}` sender, one URL button with the claim path as its suffix) to reach past receivers after 24 hours.
5. **The payout partner accepts, pays, and confirms on chain.** Only then does the contract pay the partner (minus a 1% fee to the treasury). If the deadline (3 days) passes first, anyone can trigger a full refund; the server does it itself. The sender can `cancel CODE` until a partner accepts, and the receiver can say no (`decline CODE`, or "Not for me, send it back" on the collect page): the contract returns the money to the sender at once.

Every step leaves a transaction hash on the receipt page.

### Everything the sender can do

1. **Start by sharing a contact.** Tap + in the StarSends chat, choose Contact, pick someone, then tap $5, $10 or $20, or type any amount.
2. **Or type it in one line**, to a phone number (`send 20 to +234…`), a WhatsApp username (`send 20 to @ana`), or a name they've shared before (`send ana 20`). `send` on its own lists the people they've sent to, to pick with one tap.
3. **See every number before paying**: the amount, the 1% StarSends fee, the live rate read from the contract, and what the receiver gets in local money.
4. **Pay by bank, app or card, the way each country pays.** Nigeria: bank transfer, OPay, PalmPay, Moniepoint or Kuda, USSD, or a Verve, Visa or Mastercard card. Brazil: Pix QR or copy-and-paste. Mexico: SPEI with a CLABE. Colombia: PSE or Nequi. Argentina: Mercado Pago or any bank app by CVU or alias. Ecuador and El Salvador: bank transfer. Cards go through a Stellar anchor (SEP-10 + SEP-24); on sends under $20 StarSends pays the card partner's fee.
5. **Pay from any Stellar wallet**, such as LOBSTR, xBull, Albedo or Varial, through Stellar Wallets Kit, with no card fee.
6. **Keep a dollar balance and send in one tap.** `add 20` (or the Add money button under `balance`) opens the StarSends page to pay by bank, app, card or Stellar wallet, and the dollars land as USDC in their own Stellar account. After that, when the balance covers a send, the bot shows **Send $20 now** and **Pay another way**: one tap locks the money in the guarantee contract, with no page to open.
7. **Auto top-up, optional.** `auto top-up` (or the account page) turns it on: when the balance drops below their mark ($5 by default), StarSends adds their chosen amount ($20 by default) and tells them, so a send never waits. On testnet no card can be saved, so StarSends' test money stands in for the card charge, and the message and receipt say so.
8. **Approve sends with a fingerprint or face, optional.** On the account page they can turn on passkey approval. It works with Android fingerprint, Face ID, Touch ID and Windows Hello. After that, Send now opens a short Approve page, their phone signs that one send, and the server checks the signature before the balance moves.
9. **Nothing to forward.** If the receiver has used StarSends, the bot tells them itself. If they're new, one "Tell on WhatsApp" tap opens their chat with the note already written (WhatsApp only lets a business message people who wrote to it first).
10. **Cancel** with `cancel CODE` until a payout partner accepts it, and the money goes back to their StarSends balance.
11. **Know it's guaranteed.** The money is either delivered or comes back in full after 3 days. They're told on WhatsApp when it's delivered, the receipt shows every step as a Stellar transaction, and `history` lists their sends.

### Everything the receiver can do

1. **Get it in their own money**, to a bank account or a mobile money account: naira, Mexican pesos, Colombian pesos, Argentine pesos or Brazilian reais, and dollars in Ecuador and El Salvador.
2. **Send it to their own Stellar wallet** as USDC: LOBSTR, Vesseo, Beans, Varial, xBull, an exchange, or any `G…` or `name*domain` address. The page checks the address can take USDC first, and takes a memo when an exchange needs one.
3. **Keep it as dollars** in StarSends: `balance` shows it, "Send now" spends it on their next send in one tap, and they can move it to any Stellar wallet by exporting their recovery phrase on the account page.
4. **Send it back**: "Not for me, send it back" on the collect page, or `decline CODE`. The contract returns the money to the sender at once.
5. **Do nothing**: if nobody collects it in 3 days, the contract refunds the sender in full.
6. **Optional: choose a usual place.** Tick "send money here from now on" while collecting, or type `my default`. Later money then goes there on its own, and both sides are told. `default ask`, `default keep` or the account page change or clear it. Left unticked, they pick each time and the money waits for them.
7. **Get paid from any Stellar wallet**: `my address` gives them a Stellar address made from their number or WhatsApp username, and the bot tells them on WhatsApp when money lands.

They need no app and no account first. The message comes to their own WhatsApp, the collect link only works for their number, and saying "hi" to StarSends shows any money waiting for them.

### Works with the Stellar wallets people already use

StarSends is a Stellar app like LOBSTR, Vesseo, Beans or Varial (formerly Freighter), so their users can use it straight from those wallets:

- **Collect to your own Stellar wallet.** On the collect page the receiver can pick "My own Stellar wallet" and paste any Stellar address (`G…`) or federation name (`name*lobstr.co`), with a memo for exchanges. The bot checks the account is open and has USDC added, then the payout partner confirms on chain and sends the USDC there (`flows.ts` `resolveWallet`, `claim`).
- **Start a send without typing.** Tap + in the StarSends chat, choose Contact and pick someone: WhatsApp sends the bot the contact card, and it answers "How much to Ana?" with $5, $10 and $20 buttons (or any amount typed). `send` alone lists recent people in a WhatsApp pick list; `send ana 5` and `5 to ana` work by the contact's name.
- **No card fee on small sends.** On card sends under $20, StarSends pays the card partner's fee from its treasury (where its 1% fee collects), so the full amount is locked and delivered. Receipt: https://starsends.vercel.app/r/44VEGXFE.
- **An optional usual place for money sent to you.** On the collect page the receiver can tick "Optional: send money here from now on" (it starts unticked). If they do, later money goes straight to that bank, mobile money account, Stellar wallet or dollar balance with no collect step, and both sides are told. If they don't, they keep picking where each payment goes and the money waits for them. They can change or clear it on the account page or by typing `my default`, `default keep` or `default ask` (`flows.ts` `lock`, `claim`; `/api/account/default`).
- **Pay from a Stellar wallet.** The pay page has "Pay from a Stellar wallet", built on [Stellar Wallets Kit](https://stellarwalletskit.dev) (Varial, xBull, LOBSTR, Albedo, Hana, Rabet, WalletConnect and more). The bot builds the exact USDC payment into the sender's StarSends account, the wallet shows and signs it, and the bot checks it is that payment before sending it and locking the money in the guarantee contract. No card partner, so no card fee (`/api/transfers/:code/wallet/build` and `/submit`).
- **A Stellar address made from your number or WhatsApp username.** Type `my address` to the bot and it turns on `2348012345678*starsends.vercel.app` (and `username*starsends.vercel.app` once you have a WhatsApp username). Any Stellar wallet can pay it: the site serves a SEP-1 `stellar.toml` that points at the bot's SEP-2 federation server (`GET /federation?q=…&type=name`). The bot watches the account and tells you on WhatsApp when dollars land. Only people who turn it on can be looked up, so nobody can check which numbers use StarSends.
- **Send by WhatsApp username,** the way Telegram Wallet sends to @usernames: `send 20 to @tunde`. WhatsApp is rolling usernames out country by country. Meta's webhook now carries a user's username and business-scoped user id (BSUID), and may leave out the phone number; StarSends keys such a user by their BSUID, replies with `recipient`, and reads their payout country from the BSUID's country prefix (`whatsapp.ts`). Meta gives businesses no way to look up a username, so the bot knows the usernames of people who have written to it. For a username it hasn't seen yet, the money is held for that username, and only the person who writes `claim CODE` from that WhatsApp username can collect it.

On testnet the dollars are Circle's testnet USDC (free from faucet.circle.com), so try these with a wallet on the test network such as Varial or xBull, with USDC added. LOBSTR, Vesseo and Beans run on Stellar's main network, where StarSends would use the same Circle USDC they already hold. The `/try` page has demo usernames (they start with `demo.`). `apps/bot/scripts/e2e-wallets.mjs` runs all four against the test bot, playing an outside wallet.

### Crypto stays out of the chat, but it's all yours

WhatsApp's rules don't allow currency bots to talk crypto, so the bot only speaks dollars and local money. On the web, each user can sign in with a code sent to their own WhatsApp, reveal their standard Stellar 12-word phrase (SEP-5) or secret key, import it into Freighter, LOBSTR or any Stellar wallet, and tell StarSends to delete its copy.

### Built to follow WhatsApp's rules for businesses

We checked StarSends against [WhatsApp's Business Messaging and Commerce policies](https://whatsappbusiness.com/policy/) and found nothing in the build that breaks them. Meta hasn't reviewed StarSends yet; a mainnet launch would go through Meta's business verification and a licensed money partner, the way other WhatsApp money services run. What we checked:

| WhatsApp's rule | How StarSends follows it |
| --- | --- |
| Don't ask people to share full card or bank account numbers in the chat | The chat never asks for them. Paying, adding money and saving a payout account all happen on the StarSends page or the payment partner's page. |
| No buying, selling or trading of currency, including crypto, through WhatsApp | The chat offers no currency trading, coins or tokens. It only shows dollar amounts, buttons and receipts. Paying and converting happen on the web page and on Stellar. |
| No lending, payday loans or peer-to-peer lending | StarSends lends nothing and pays no interest or earnings on the balance. The balance is the person's own dollars in their own Stellar account. |
| Businesses only message people who wrote first, or with an approved template | The bot replies inside WhatsApp's 24-hour window. A new receiver is told by the sender's own one-tap "Tell on WhatsApp" message, or by the `money_waiting` template once it is approved. |
| Respect people's data and choices | `delete my data` removes what StarSends keeps, and the [privacy page](https://starsends.vercel.app/privacy) says what is stored. Auto top-up and fingerprint or face approval are off until the person turns them on. |
| The business is responsible for its own transactions and terms | Every step is a public Stellar transaction on the receipt, and the guarantee contract refunds anything not delivered in 3 days. |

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
| Payout partner | **Simulated by StarSends' own key.** "Keep as dollars" is a real on-chain payment to the receiver. Bank or mobile money payout is a simulated reference (`SIM-…`) recorded as the delivery proof; a licensed partner (SEP-31 receiving anchor) would pay it and put its own receipt there. |
| WhatsApp | Real WhatsApp Cloud API client and webhook (signature-checked). For judging, the bot's own WhatsApp number is not connected: the `/try` page talks to the same live bot through fictional 555-01xx numbers and demo usernames, so anyone can try every flow without being added to a Meta test number. |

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

## Run it

**Quickest check (about 5 minutes, nothing to install):**

1. Open https://starsends.vercel.app/try and pick a country. Type `hi` in the receiver chat, then tap **+** in the sender chat, share the contact and tap **$5**.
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
