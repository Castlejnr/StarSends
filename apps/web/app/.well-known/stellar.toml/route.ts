// SEP-1 stellar.toml. It points Stellar wallets at StarSends' SEP-2 federation server,
// so LOBSTR, Vesseo, Varial (formerly Freighter), xBull and others can pay
// 2348012345678*starsends.online or username*starsends.online (and the same on starsends.vercel.app).
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const host = req.headers.get("x-forwarded-host") ?? new URL(req.url).host;
  const body = [
    'VERSION="2.0.0"',
    'NETWORK_PASSPHRASE="Test SDF Network ; September 2015"',
    `FEDERATION_SERVER="https://${host}/bot/federation"`,
    "",
    "[DOCUMENTATION]",
    'ORG_NAME="StarSends"',
    `ORG_URL="https://${host}"`,
    'ORG_DESCRIPTION="Send money on WhatsApp, held in a Stellar guarantee contract until it is delivered."',
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" } });
}
