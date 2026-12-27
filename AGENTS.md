# StarSends: notes for agents and reviewers

StarSends is a WhatsApp money bot on the Stellar **testnet**. A Soroban guarantee contract holds the sender's USDC until the payout partner confirms delivery, and refunds the sender after 3 days if it isn't delivered. The README has the full story, live links and transaction hashes.

## Layout

- `contracts/guarantee`: the Soroban guarantee contract (Rust, soroban-sdk 30). `cargo test` runs its unit tests.
- `contracts/mock-oracle`: a labelled stand-in SEP-40 price feed (testnet only).
- `apps/bot`: the bot server (Node 22+, TypeScript, Hono). `src/flows.ts` is the money flow, `src/bot.ts` the chat, `src/contract.ts` the Soroban client, `src/serial.ts` keeps one signer's transactions in order.
- `apps/bot/scripts`: end-to-end checks against a running bot on testnet, each also a GitHub Actions workflow.
- `apps/web`: the Next.js site (try page, pay, collect, receipt, account).

## Commands

```bash
cargo test                                   # contract tests (Rust 1.91+)
cd apps/bot && npm ci && npx tsc --noEmit && npm test   # bot type check and tests (Node 22+)
cd apps/web && npm ci && npx next build      # site build
```

## Simulated on testnet

- Exchange rates come from the mock price feed with fixed Dec 24-25, 2026 rates.
- Bank and mobile money payouts are a recorded reference (`SIM-…`), not a real transfer.
- The card is Stellar's test anchor; if it fails, StarSends' treasury pays the send (receipt says so).
- Local bank and app payments (bank transfer, OPay, PalmPay, USSD, Pix, SPEI, PSE, Nequi, Mercado Pago): the bank side is simulated. Test details start with TEST; "I've sent it" makes the treasury send the USDC (`/api/transfers/:code/local` and `/local/confirm`). The `/try` page uses fictional 555-01xx numbers instead of a real WhatsApp number.

No secrets live in the repo. Bot settings come from environment variables (`apps/bot/src/config.ts`).
