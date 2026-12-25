/**
 * One Stellar account can only send one transaction per sequence number. When two sends use
 * the same signer at once (two receivers of the same payout partner collecting together),
 * both read the same sequence and the second is rejected. This runs work for one signer
 * one at a time, in order, inside this server.
 */
const queues = new Map<string, Promise<unknown>>();

export function serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve();
  const run = prev.catch(() => undefined).then(fn);
  const tail = run.catch(() => undefined);
  queues.set(key, tail);
  tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
  return run;
}
