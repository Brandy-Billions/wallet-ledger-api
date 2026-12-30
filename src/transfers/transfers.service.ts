import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { TransactionType, WalletType } from '../generated/prisma/client';
import { LedgerService, presentTransaction } from '../ledger/ledger.service';
import { CreateTransferDto } from './transfers.dto';

@Injectable()
export class TransfersService {
  constructor(private readonly ledger: LedgerService) {}

  /**
   * Safe to retry. The idempotency key is saved in the same database transaction as the
   * money movement, so a key exists only if its transfer really happened.
   */
  create(userId: string, key: string, dto: CreateTransferDto) {
    const requestHash = hashRequest(dto);

    return this.ledger.atomically(async (tx) => {
      const transactionId = randomUUID();

      // ON CONFLICT DO NOTHING. If another request holds this key and has not finished,
      // Postgres makes this insert wait for it, so simultaneous retries are safe too.
      const { count } = await tx.idempotencyKey.createMany({
        data: { userId, key, requestHash, transactionId },
        skipDuplicates: true,
      });

      if (count === 0) {
        const saved = await tx.idempotencyKey.findUniqueOrThrow({ where: { userId_key: { userId, key } } });
        if (saved.requestHash !== requestHash) {
          throw new ConflictException('This Idempotency-Key was already used for a different transfer');
        }
        const original = await tx.transaction.findUniqueOrThrow({ where: { id: saved.transactionId } });
        return { replayed: true, transfer: presentTransaction(original) };
      }

      const { from, to } = await this.ledger.lockPair(tx, dto.fromWalletId, dto.toWalletId);
      if (!from || from.userId !== userId) throw new NotFoundException('Source wallet not found');
      if (!to || to.type !== WalletType.USER) throw new NotFoundException('Destination wallet not found');

      const amount = BigInt(dto.amount);
      const transaction = await tx.transaction.create({
        data: {
          id: transactionId,
          type: TransactionType.TRANSFER,
          reference: `trf_${transactionId}`,
          currency: from.currency,
          amount,
          fromWalletId: from.id,
          toWalletId: to.id,
          description: dto.description,
        },
      });
      await this.ledger.move(tx, from, to, transactionId, amount);
      return { replayed: false, transfer: presentTransaction(transaction) };
    });
  }
}

function hashRequest(dto: CreateTransferDto) {
  const fields = [dto.fromWalletId.toLowerCase(), dto.toWalletId.toLowerCase(), dto.amount, dto.description ?? null];
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}
