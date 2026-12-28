# StarSends: every feature, in detail

The [README](../README.md) has the short version. This page lists everything the sender and the receiver can do, how StarSends works with Stellar wallets, and how it follows WhatsApp's rules for businesses.

## Everything the sender can do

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

## Everything the receiver can do

1. **Get it in their own money**, to a bank account or a mobile money account: naira, Mexican pesos, Colombian pesos, Argentine pesos or Brazilian reais, and dollars in Ecuador and El Salvador.
2. **Send it to their own Stellar wallet** as USDC: LOBSTR, Vesseo, Beans, Varial, xBull, an exchange, or any `G…` or `name*domain` address. The page checks the address can take USDC first, and takes a memo when an exchange needs one.
3. **Keep it as dollars** in StarSends: `balance` shows it, "Send now" spends it on their next send in one tap, and they can move it to any Stellar wallet by exporting their recovery phrase on the account page.
4. **Send it back**: "Not for me, send it back" on the collect page, or `decline CODE`. The contract returns the money to the sender at once.
5. **Do nothing**: if nobody collects it in 3 days, the contract refunds the sender in full.
6. **Optional: choose a usual place.** Tick "send money here from now on" while collecting, or type `my default`. Later money then goes there on its own, and both sides are told. `default ask`, `default keep` or the account page change or clear it. Left unticked, they pick each time and the money waits for them.
7. **Get paid from any Stellar wallet**: `my address` gives them a Stellar address made from their number or WhatsApp username, and the bot tells them on WhatsApp when money lands.

They need no app and no account first. The message comes to their own WhatsApp, the collect link only works for their number, and saying "hi" to StarSends shows any money waiting for them.

## Works with the Stellar wallets people already use

StarSends is a Stellar app like LOBSTR, Vesseo, Beans or Varial (formerly Freighter), so their users can use it straight from those wallets:

- **Collect to your own Stellar wallet.** On the collect page the receiver can pick "My own Stellar wallet" and paste any Stellar address (`G…`) or federation name (`name*lobstr.co`), with a memo for exchanges. The bot checks the account is open and has USDC added, then the payout partner confirms on chain and sends the USDC there (`flows.ts` `resolveWallet`, `claim`).
- **Start a send without typing.** Tap + in the StarSends chat, choose Contact and pick someone: WhatsApp sends the bot the contact card, and it answers "How much to Ana?" with $5, $10 and $20 buttons (or any amount typed). `send` alone lists recent people in a WhatsApp pick list; `send ana 5` and `5 to ana` work by the contact's name.
- **No card fee on small sends.** On card sends under $20, StarSends pays the card partner's fee from its treasury (where its 1% fee collects), so the full amount is locked and delivered. Receipt: https://starsends.online/r/44VEGXFE.
- **An optional usual place for money sent to you.** On the collect page the receiver can tick "Optional: send money here from now on" (it starts unticked). If they do, later money goes straight to that bank, mobile money account, Stellar wallet or dollar balance with no collect step, and both sides are told. If they don't, they keep picking where each payment goes and the money waits for them. They can change or clear it on the account page or by typing `my default`, `default keep` or `default ask` (`flows.ts` `lock`, `claim`; `/api/account/default`).
- **Pay from a Stellar wallet.** The pay page has "Pay from a Stellar wallet", built on [Stellar Wallets Kit](https://stellarwalletskit.dev) (Varial, xBull, LOBSTR, Albedo, Hana, Rabet, WalletConnect and more). The bot builds the exact USDC payment into the sender's StarSends account, the wallet shows and signs it, and the bot checks it is that payment before sending it and locking the money in the guarantee contract. No card partner, so no card fee (`/api/transfers/:code/wallet/build` and `/submit`).
- **A Stellar address made from your number or WhatsApp username.** Type `my address` to the bot and it turns on `2348012345678*starsends.online` (and `username*starsends.online` once you have a WhatsApp username). The same names on `starsends.vercel.app` keep working. Any Stellar wallet can pay it: the site serves a SEP-1 `stellar.toml` that points at the bot's SEP-2 federation server (`GET /federation?q=…&type=name`). The bot watches the account and tells you on WhatsApp when dollars land. Only people who turn it on can be looked up, so nobody can check which numbers use StarSends.
- **Send by WhatsApp username,** the way Telegram Wallet sends to @usernames: `send 20 to @tunde`. WhatsApp is rolling usernames out country by country. Meta's webhook now carries a user's username and business-scoped user id (BSUID), and may leave out the phone number; StarSends keys such a user by their BSUID, replies with `recipient`, and reads their payout country from the BSUID's country prefix (`whatsapp.ts`). Meta gives businesses no way to look up a username, so the bot knows the usernames of people who have written to it. For a username it hasn't seen yet, the money is held for that username, and only the person who writes `claim CODE` from that WhatsApp username can collect it.

On testnet the dollars are Circle's testnet USDC (free from faucet.circle.com), so try these with a wallet on the test network such as Varial or xBull, with USDC added. LOBSTR, Vesseo and Beans run on Stellar's main network, where StarSends would use the same Circle USDC they already hold. The `/try` page has demo usernames (they start with `demo.`). `apps/bot/scripts/e2e-wallets.mjs` runs all four against the test bot, playing an outside wallet.

## Crypto stays out of the chat, but it's all yours

WhatsApp's rules don't allow currency bots to talk crypto, so the bot only speaks dollars and local money. On the web, each user can sign in with a code sent to their own WhatsApp, reveal their standard Stellar 12-word phrase (SEP-5) or secret key, import it into Freighter, LOBSTR or any Stellar wallet, and tell StarSends to delete its copy.

## Built to follow WhatsApp's rules for businesses

We checked StarSends against [WhatsApp's Business Messaging and Commerce policies](https://whatsappbusiness.com/policy/) and found nothing in the build that breaks them. Meta hasn't reviewed StarSends yet; a mainnet launch would go through Meta's business verification and a licensed money partner, the way other WhatsApp money services run. What we checked:

| WhatsApp's rule | How StarSends follows it |
| --- | --- |
| Don't ask people to share full card or bank account numbers in the chat | The chat never asks for them. Paying, adding money and saving a payout account all happen on the StarSends page or the payment partner's page. |
| No buying, selling or trading of currency, including crypto, through WhatsApp | The chat offers no currency trading, coins or tokens. It only shows dollar amounts, buttons and receipts. Paying and converting happen on the web page and on Stellar. |
| No lending, payday loans or peer-to-peer lending | StarSends lends nothing and pays no interest or earnings on the balance. The balance is the person's own dollars in their own Stellar account. |
| Businesses only message people who wrote first, or with an approved template | The bot replies inside WhatsApp's 24-hour window. A new receiver is told by the sender's own one-tap "Tell on WhatsApp" message, or by the `money_waiting` template once it is approved. |
| Respect people's data and choices | `delete my data` removes what StarSends keeps, and the [privacy page](https://starsends.online/privacy) says what is stored. Auto top-up and fingerprint or face approval are off until the person turns them on. |
| The business is responsible for its own transactions and terms | Every step is a public Stellar transaction on the receipt, and the guarantee contract refunds anything not delivered in 3 days. |

