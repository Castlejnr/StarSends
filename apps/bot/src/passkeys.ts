// Face ID or fingerprint approval for sends, with passkeys (WebAuthn): the same standard Stellar
// passkey wallets use. A person turns it on from their account page; after that, money only leaves
// their balance once their own device signs for that one send and this server checks the signature.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { createHash } from "node:crypto";
import type { User } from "./store.js";

export type Passkey = { id: string; publicKey: string; counter: number; transports?: string[] };

/** The StarSends sites a passkey may be made on: the live site, its other addresses and its Vercel previews. */
export function webOrigin(webUrl: string, asked?: string | null, hosts: string[] = []): { origin: string; rpID: string } {
  const live = new URL(webUrl);
  if (asked) {
    try {
      const u = new URL(asked);
      const ok = u.protocol === "https:" && (u.host === live.host || hosts.includes(u.host) || /^starsends(-[a-z0-9-]+)?-gramketing\.vercel\.app$/.test(u.host));
      if (ok) return { origin: u.origin, rpID: u.hostname };
    } catch {}
  }
  return { origin: live.origin, rpID: live.hostname };
}

const TTL = 5 * 60_000;

export class Passkeys {
  private challenges = new Map<string, { challenge: string; origin: string; rpID: string; at: number }>();

  private keep(key: string, challenge: string, o: { origin: string; rpID: string }) {
    this.challenges.set(key, { challenge, ...o, at: Date.now() });
  }
  private take(key: string) {
    const c = this.challenges.get(key);
    this.challenges.delete(key);
    return c && Date.now() - c.at < TTL ? c : null;
  }

  async registerOptions(user: User, o: { origin: string; rpID: string }) {
    const tail = user.phone.slice(-3);
    const opts = await generateRegistrationOptions({
      rpName: "StarSends",
      rpID: o.rpID,
      userName: `StarSends ••••${tail}`,
      userDisplayName: `StarSends ••••${tail}`,
      userID: createHash("sha256").update(`starsends:${user.phone}`).digest().subarray(0, 32),
      attestationType: "none",
      excludeCredentials: (user.passkeys ?? []).map((p) => ({ id: p.id, transports: p.transports as any })),
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    });
    this.keep(`reg:${user.phone}`, opts.challenge, o);
    return opts;
  }

  async register(user: User, response: RegistrationResponseJSON): Promise<Passkey> {
    const c = this.take(`reg:${user.phone}`);
    if (!c) throw new Error("That took too long. Try again.");
    const v = await verifyRegistrationResponse({ response, expectedChallenge: c.challenge, expectedOrigin: c.origin, expectedRPID: c.rpID, requireUserVerification: true });
    if (!v.verified || !v.registrationInfo) throw new Error("Your device didn't confirm it. Try again.");
    const cred = v.registrationInfo.credential;
    return { id: cred.id, publicKey: isoBase64URL.fromBuffer(cred.publicKey), counter: cred.counter, transports: cred.transports };
  }

  async approveOptions(code: string, user: User, o: { origin: string; rpID: string }) {
    const opts = await generateAuthenticationOptions({
      rpID: o.rpID,
      allowCredentials: (user.passkeys ?? []).map((p) => ({ id: p.id, transports: p.transports as any })),
      userVerification: "required",
    });
    this.keep(`send:${code}`, opts.challenge, o);
    return opts;
  }

  /** Checks the device's signature for this one send. Returns the passkey with its new counter. */
  async approve(code: string, user: User, response: AuthenticationResponseJSON): Promise<Passkey> {
    const c = this.take(`send:${code}`);
    if (!c) throw new Error("That took too long. Try again.");
    const key = (user.passkeys ?? []).find((p) => p.id === response.id);
    if (!key) throw new Error("That passkey isn't the one on this account.");
    const v = await verifyAuthenticationResponse({
      response,
      expectedChallenge: c.challenge,
      expectedOrigin: c.origin,
      expectedRPID: c.rpID,
      credential: { id: key.id, publicKey: isoBase64URL.toBuffer(key.publicKey), counter: key.counter, transports: key.transports as any },
      requireUserVerification: true,
    });
    if (!v.verified) throw new Error("Your device didn't approve it.");
    return { ...key, counter: v.authenticationInfo.newCounter };
  }
}
