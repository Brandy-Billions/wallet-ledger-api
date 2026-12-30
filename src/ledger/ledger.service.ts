import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Currency, Prisma, TransactionType, WalletType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type Tx = Prisma.TransactionClient;

interface LockedWallet {
  id: string;
  type: WalletType;
  userId: string | null;
  currency: Currency;
  balance: bigint;
}

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  /** Everything inside commits together or not at all. */
  atomically<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(work, { maxWait: 10_000, timeout: 15_000 });
  }

  /**
   * Locks both wallets until the database transaction ends, so two transfers cannot
   * both read the same balance and both spend it. The rows are always locked in id
   * order: otherwise A->B and B->A at the same moment could wait on each other forever.
   */
  async lockPair(tx: Tx, fromId: string, toId: string) {
    if (fromId === toId) throw new BadRequestException('Cannot transfer to the same wallet');

    const rows = await tx.$queryRaw<LockedWallet[]>`
      SELECT "id", "type", "userId", "currency", "balance"
      FROM "Wallet"
      WHERE "id" IN (${fromId}::uuid, ${toId}::uuid)
      ORDER BY "id"
      FOR UPDATE`;

    return {
      from: rows.find((wallet) => wallet.id === fromId),
      to: rows.find((wallet) => wallet.id === toId),
    };
  }

  /** Moves money between two wallets that lockPair() has already locked. */
  async move(tx: Tx, from: LockedWallet, to: LockedWallet, transactionId: string, amount: bigint) {
    if (from.currency !== to.currency) {
      throw new UnprocessableEntityException('Wallets use different currencies');
    }
    if (from.type === WalletType.USER && from.balance < amount) {
      throw new UnprocessableEntityException('Insufficient funds');
    }

    const fromBalance = from.balance - amount;
    const toBalance = to.balance + amount;
    await tx.wallet.update({ where: { id: from.id }, data: { balance: fromBalance } });
    await tx.wallet.update({ where: { id: to.id }, data: { balance: toBalance } });
    await tx.entry.createMany({
      data: [
        { transactionId, walletId: from.id, amount: -amount, balanceAfter: fromBalance },
        { transactionId, walletId: to.id, amount, balanceAfter: toBalance },
      ],
    });
  }

  async settlementWalletId(tx: Tx, currency: Currency) {
    const wallet = await tx.wallet.findFirst({ where: { type: WalletType.SETTLEMENT, currency } });
    if (!wallet) throw new NotFoundException(`No settlement wallet for ${currency}`);
    return wallet.id;
  }
}

export function presentTransaction(transaction: {
  id: string;
  type: TransactionType;
  reference: string;
  currency: Currency;
  amount: bigint;
  fromWalletId: string;
  toWalletId: string;
  description: string | null;
  createdAt: Date;
}) {
  return { ...transaction, amount: transaction.amount.toString() };
}
