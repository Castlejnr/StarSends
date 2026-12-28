// A software stand-in for a phone's fingerprint or face check: it makes a real P-256 passkey and signs
// exactly the way a phone does, so the server's checks run end to end without a real device.
import { describe, expect, it } from "vitest";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { Passkeys } from "../src/passkeys.js";

const b64u = (b: Buffer) => b.toString("base64url");
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest();

// Just enough CBOR for a passkey: small ints, negative ints, byte strings, text and maps.
function cbor(v: any): Buffer {
  const head = (major: number, n: number) => (n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]));
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === "string") return Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]);
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  return cbor(new Map(Object.entries(v)));
}

function device(rpID: string, origin: string) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" }) as any;
  const credId = Buffer.from("android-fingerprint-key-1");
  let count = 0;
  const cose = cbor(new Map<number, any>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]));
  const counter = () => { const c = Buffer.alloc(4); c.writeUInt32BE(++count); return c; };
  return {
    create(challenge: string) {
      const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge, origin, crossOrigin: false }));
      const len = Buffer.alloc(2); len.writeUInt16BE(credId.length);
      const authData = Buffer.concat([sha(rpID), Buffer.from([0x45]), counter(), Buffer.alloc(16), len, credId, cose]);
      const attestationObject = cbor(new Map<string, any>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
      return { id: b64u(credId), rawId: b64u(credId), type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: b64u(clientDataJSON), attestationObject: b64u(attestationObject), transports: ["internal"] } } as any;
    },
    get(challenge: string, uv = true) {
      const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin, crossOrigin: false }));
      const authData = Buffer.concat([sha(rpID), Buffer.from([uv ? 0x05 : 0x01]), counter()]);
      const signature = sign("sha256", Buffer.concat([authData, sha(clientDataJSON)]), privateKey);
      return { id: b64u(credId), rawId: b64u(credId), type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: b64u(clientDataJSON), authenticatorData: b64u(authData), signature: b64u(signature) } } as any;
    },
  };
}

describe("fingerprint or face approval (passkeys)", () => {
  const site = { origin: "https://starsends.vercel.app", rpID: "starsends.vercel.app" };
  const user: any = { phone: "2348011110000", passkeys: [] };

  it("registers a phone's passkey, then approves one send with its signature", async () => {
    const pk = new Passkeys();
    const phone = device(site.rpID, site.origin);
    const reg = await pk.registerOptions(user, site);
    const key = await pk.register(user, phone.create(reg.challenge));
    user.passkeys = [key];
    const opts = await pk.approveOptions("ABCD1234", user, site);
    const ok = await pk.approve("ABCD1234", user, phone.get(opts.challenge));
    expect(ok.counter).toBeGreaterThan(key.counter);
  });

  it("refuses a signature without the fingerprint or face check, and a reused approval", async () => {
    const pk = new Passkeys();
    const phone = device(site.rpID, site.origin);
    const key = await pk.register(user, phone.create((await pk.registerOptions(user, site)).challenge));
    user.passkeys = [key];
    const opts = await pk.approveOptions("ABCD1234", user, site);
    await expect(pk.approve("ABCD1234", user, phone.get(opts.challenge, false))).rejects.toThrow();
    // The challenge is used up, so the same answer can't move money twice.
    await expect(pk.approve("ABCD1234", user, phone.get(opts.challenge))).rejects.toThrow();
  });

  it("refuses a passkey made for another site", async () => {
    const pk = new Passkeys();
    const fake = device("evil.example", "https://evil.example");
    const reg = await pk.registerOptions(user, site);
    await expect(pk.register(user, fake.create(reg.challenge))).rejects.toThrow();
  });
});
