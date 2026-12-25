import { getTransfer } from "../../../lib/api";
import { LiveReceipt } from "../../../components/LiveReceipt";

export const dynamic = "force-dynamic";

export default async function Receipt({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await getTransfer(code);
  if (!t) {
    return (
      <main>
        <h1>Receipt not found</h1>
        <p>Check the link, or ask the bot for your history.</p>
      </main>
    );
  }
  return (
    <main>
      <LiveReceipt initial={t} />
    </main>
  );
}
