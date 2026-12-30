import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Currency, Prisma, Wallet } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ListEntriesDto } from './wallets.dto';

@Injectable()
export class WalletsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, currency: Currency) {
    try {
      return present(await this.prisma.wallet.create({ data: { userId, currency } }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(`You already have a ${currency} wallet`);
      }
      throw error;
    }
  }

  async list(userId: string) {
    const wallets = await this.prisma.wallet.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
    return wallets.map(present);
  }

  async get(userId: string, id: string) {
    return present(await this.findOwned(userId, id));
  }

  /** Newest first. Cursor paging stays correct while new entries are being added. */
  async entries(userId: string, walletId: string, { cursor, limit }: ListEntriesDto) {
    await this.findOwned(userId, walletId);

    const rows = await this.prisma.entry.findMany({
      where: { walletId, ...(cursor ? { id: { lt: BigInt(cursor) } } : {}) },
      orderBy: { id: 'desc' },
      take: limit + 1, // one extra row tells us whether another page exists
      include: { transaction: true },
    });
    const page = rows.slice(0, limit);

    return {
      data: page.map((entry) => ({
        id: entry.id.toString(),
        transactionId: entry.transactionId,
        type: entry.transaction.type,
        description: entry.transaction.description,
        amount: entry.amount.toString(),
        balanceAfter: entry.balanceAfter.toString(),
        createdAt: entry.createdAt,
      })),
      nextCursor: rows.length > limit ? page[page.length - 1].id.toString() : null,
    };
  }

  /** 404 rather than 403, so nobody can use this to find out which wallet ids exist. */
  private async findOwned(userId: string, id: string) {
    const wallet = await this.prisma.wallet.findFirst({ where: { id, userId } });
    if (!wallet) throw new NotFoundException('Wallet not found');
    return wallet;
  }
}

function present({ id, currency, balance, createdAt }: Wallet) {
  return { id, currency, balance: balance.toString(), createdAt };
}
