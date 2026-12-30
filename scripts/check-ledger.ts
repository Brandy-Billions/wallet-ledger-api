import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { findLedgerProblems } from '../src/ledger/reconcile';

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const problems = await findLedgerProblems(prisma);
  await prisma.$disconnect();

  const total = problems.wallets.length + problems.transactions.length;
  console.log(total === 0 ? 'Ledger balances.' : problems);
  process.exitCode = total === 0 ? 0 : 1;
}

void main();
