import type { PrismaClient } from '../generated/prisma/client';

/** Returns every wallet or transaction that does not add up. An empty result means the books balance. */
export async function findLedgerProblems(prisma: Pick<PrismaClient, '$queryRaw'>) {
  const wallets = await prisma.$queryRaw<{ id: string }[]>`
    SELECT w."id"
    FROM "Wallet" w LEFT JOIN "Entry" e ON e."walletId" = w."id"
    GROUP BY w."id"
    HAVING w."balance" <> COALESCE(SUM(e."amount"), 0)`;

  const transactions = await prisma.$queryRaw<{ id: string }[]>`
    SELECT t."id"
    FROM "Transaction" t LEFT JOIN "Entry" e ON e."transactionId" = t."id"
    GROUP BY t."id"
    HAVING COUNT(e."id") <> 2 OR SUM(e."amount") <> 0`;

  return { wallets: wallets.map((w) => w.id), transactions: transactions.map((t) => t.id) };
}
