// End-to-end check of "delete my data" on a running bot (demo numbers only, no money moves):
//   1. a receiver says hi; a sender shares them as a contact named "Delete Test"
//   2. the receiver types "delete my data": the bot explains and asks first, nothing is deleted
//   3. the receiver taps Delete my data: the account is gone (a new Stellar account next time)
//   4. the sender's pick of them and the name they gave them are gone (a bare amount asks who to)
import { appendFileSync } from "node:fs";

const BOT = process.env.BOT_URL.replace(/\/$/, "");
const area = String(200 + Math.floor(Math.random() * 700));
const S = `1${area}5550190`, R = `1${area}5550191`;
const out = [];
const log = (s) => { console.log(s); out.push(s); };
const api = async (path, body) => {
  const r = await fetch(`${BOT}${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path} ${r.status} ${JSON.stringify(d)}`);
  return d;
};
const chat = async (phone, text) => (await api("/api/sim/chat", { phone, text })).messages.at(-1);
const must = (ok, what) => { if (!ok) throw new Error(`FAILED: ${what}`); log(`- ok: ${what}`); };

log(`## Delete my data (bot ${BOT})`);
await chat(R, "hi");
const addr1 = (await chat(R, "my address")).text;
await chat(S, `[contact] +${R} Delete Test`);
const ask = await chat(R, "delete my data");
must(/can't be deleted/.test(ask.text) && ask.buttons?.some((b) => b.id === "delete my data now"), "asks first, with a Delete my data button");
const again = (await chat(R, "my address")).text;
must(again === addr1, "nothing deleted before the tap");
const done = await chat(R, "delete my data now");
must(/data is deleted/.test(done.text), `deleted: "${done.text}"`);
const addr2 = (await chat(R, "my address")).text;
must(addr2 !== addr1, "writing again starts a new, empty account");
const who = await chat(S, "5");
must(/Who to/.test(who.text) && !JSON.stringify(who).includes("Delete Test"), "the sender's pick and their name for them are gone");
log("\nPASSED");
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.join("\n") + "\n");
