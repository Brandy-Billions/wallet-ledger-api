import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { TransactionType, WalletType } from '../generated/prisma/client';
import { LedgerService } from '../ledger/ledger.service';
import { DepositEventDto } from './webhooks.dto';

@Injectable()
export class WebhooksService {
  constructor(private readonly ledger: LedgerService) {}

  /** Payment providers resend webhooks, so the same reference must only ever be credited once. */
  deposit(event: DepositEventDto) {
    return this.ledger.atomically(async (tx) => {
      const transactionId = randomUUID();
      const amount = BigInt(event.amount);
      const settlementId = await this.ledger.settlementWalletId(tx, event.currency);

      const { count } = await tx.transaction.createMany({
        data: {
          id: transactionId,
          type: TransactionType.DEPOSIT,
          reference: `dep_${event.reference}`,
          currency: event.currency,
          amount,
          fromWalletId: settlementId,
          toWalletId: event.walletId,
          description: 'Bank deposit',
        },
        skipDuplicates: true,
      });
      if (count === 0) return { status: 'duplicate' };

      const { from, to } = await this.ledger.lockPair(tx, settlementId, event.walletId);
      if (!from || !to || to.type !== WalletType.USER) throw new NotFoundException('Wallet not found');
      await this.ledger.move(tx, from, to, transactionId, amount);
      return { status: 'credited' };
    });
  }
}
