// The browser talks to the bot through this same site (/bot/...), so every
// Vercel address, previews included, works without the bot allowing it.
const bot = process.env.NEXT_PUBLIC_API_URL_PREVIEW || process.env.NEXT_PUBLIC_API_URL || "";
export default {
  async rewrites() {
    return bot ? [{ source: "/bot/:path*", destination: `${bot}/:path*` }] : [];
  },
};
