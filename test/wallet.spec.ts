import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { findLedgerProblems } from '../src/ledger/reconcile';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup';
import { sign } from '../src/webhooks/signature';

process.env.RATE_LIMIT = process.env.AUTH_RATE_LIMIT = '100000';

describe('Wallet Ledger API', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication<NestExpressApplication>({ rawBody: true });
    setupApp(app);
    await app.listen(0);
    prisma = app.get(PrismaService);
  });

  // Whatever a test did, the books must still balance afterwards.
  afterEach(async () => {
    expect(await findLedgerProblems(prisma)).toEqual({ wallets: [], transactions: [] });
  });

  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());

  async function newUser() {
    const email = `${randomUUID()}@example.com`;
    const { body } = await http().post('/auth/register').send({ email, password: 'password123' }).expect(201);
    return { email, auth: { Authorization: `Bearer ${body.accessToken}` } };
  }

  async function newWallet(balance = 0, currency = 'NGN') {
    const user = await newUser();
    const { body } = await http().post('/wallets').set(user.auth).send({ currency }).expect(201);
    if (balance) await deposit(body.id, balance, currency).expect(200);
    return { ...user, id: body.id as string };
  }

  function deposit(walletId: string, amount: number, currency = 'NGN', reference: string = randomUUID()) {
    const body = JSON.stringify({ reference, walletId, amount: String(amount), currency });
    return http()
      .post('/webhooks/deposits')
      .set('Content-Type', 'application/json')
      .set('X-Signature', sign(body, process.env.WEBHOOK_SECRET!))
      .send(body);
  }

  type TestWallet = Awaited<ReturnType<typeof newWallet>>;

  function transfer(from: TestWallet, toWalletId: string, amount: number, key: string = randomUUID()) {
    return http()
      .post('/transfers')
      .set(from.auth)
      .set('Idempotency-Key', key)
      .send({ fromWalletId: from.id, toWalletId, amount: String(amount) });
  }

  async function balanceOf(wallet: TestWallet) {
    const { body } = await http().get(`/wallets/${wallet.id}`).set(wallet.auth).expect(200);
    return Number(body.balance);
  }

  describe('auth', () => {
    it('logs in with the right password only', async () => {
      const { email } = await newUser();
      await http().post('/auth/login').send({ email, password: 'password123' }).expect(200);
      await http().post('/auth/login').send({ email, password: 'wrong-password' }).expect(401);
      await http().post('/auth/register').send({ email, password: 'password123' }).expect(409);
    });

    it('rejects requests without a valid token', async () => {
      await http().get('/wallets').expect(401);
      await http().get('/wallets').set('Authorization', 'Bearer nonsense').expect(401);
    });
  });

  describe('wallets', () => {
    it('allows one wallet per currency', async () => {
      const wallet = await newWallet();
      await http().post('/wallets').set(wallet.auth).send({ currency: 'NGN' }).expect(409);
      await http().post('/wallets').set(wallet.auth).send({ currency: 'USD' }).expect(201);
    });

    it("hides other people's wallets", async () => {
      const [mine, theirs] = [await newWallet(), await newWallet()];
      await http().get(`/wallets/${theirs.id}`).set(mine.auth).expect(404);
      await http().get(`/wallets/${theirs.id}/entries`).set(mine.auth).expect(404);
    });

    it('pages through the statement without gaps or repeats', async () => {
      const wallet = await newWallet();
      for (const amount of [1, 2, 3, 4, 5]) await deposit(wallet.id, amount).expect(200);

      const seen: string[] = [];
      let cursor: string | null = '';
      while (cursor !== null) {
        const url: string = `/wallets/${wallet.id}/entries?limit=2${cursor && `&cursor=${cursor}`}`;
        const { body } = await http().get(url).set(wallet.auth).expect(200);
        seen.push(...body.data.map((entry: { amount: string }) => entry.amount));
        cursor = body.nextCursor;
      }
      expect(seen).toEqual(['5', '4', '3', '2', '1']);
    });
  });

  describe('deposit webhook', () => {
    it('credits a repeated webhook only once, even when copies arrive together', async () => {
      const wallet = await newWallet();
      const reference = randomUUID();
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => deposit(wallet.id, 1000, 'NGN', reference)),
      );
      const statuses = responses.map((response) => response.body.status).sort();
      expect(statuses).toEqual(['credited', 'duplicate', 'duplicate', 'duplicate', 'duplicate']);
      expect(await balanceOf(wallet)).toBe(1000);
    });

    it('rejects a bad signature and a changed body', async () => {
      const wallet = await newWallet();
      const event = { reference: randomUUID(), walletId: wallet.id, amount: '1000', currency: 'NGN' };
      const signature = sign(JSON.stringify(event), process.env.WEBHOOK_SECRET!);

      await http().post('/webhooks/deposits').send(event).expect(401);
      await http()
        .post('/webhooks/deposits')
        .set('X-Signature', signature)
        .send({ ...event, amount: '999999' })
        .expect(401);
      expect(await balanceOf(wallet)).toBe(0);
    });

    it('rejects a deposit in the wrong currency', async () => {
      const wallet = await newWallet();
      await deposit(wallet.id, 1000, 'USD').expect(422);
    });
  });

  describe('transfers', () => {
    it('moves money and records both sides', async () => {
      const [from, to] = [await newWallet(1000), await newWallet()];
      await transfer(from, to.id, 400).expect(201);
      expect([await balanceOf(from), await balanceOf(to)]).toEqual([600, 400]);

      const { body } = await http().get(`/wallets/${from.id}/entries`).set(from.auth).expect(200);
      expect(body.data[0]).toMatchObject({ type: 'TRANSFER', amount: '-400', balanceAfter: '600' });
    });

    it('refuses a transfer that is not allowed', async () => {
      const [from, to] = [await newWallet(1000), await newWallet()];
      const dollars = await newWallet(0, 'USD');
      const settlement = '00000000-0000-4000-8000-000000000001';

      await transfer(from, to.id, 1001).expect(422); // not enough money
      await transfer(from, dollars.id, 100).expect(422); // different currency
      await transfer(from, from.id, 100).expect(400); // same wallet
      await transfer(from, settlement, 100).expect(404); // internal wallet
      await transfer({ ...to, id: from.id }, to.id, 100).expect(404); // someone else's wallet
      expect(await balanceOf(from)).toBe(1000);
    });

    it.each(['0', '-5', '1.5', 'abc', 100])('rejects %p as an amount', async (amount) => {
      const [from, to] = [await newWallet(), await newWallet()];
      await http()
        .post('/transfers')
        .set(from.auth)
        .set('Idempotency-Key', randomUUID())
        .send({ fromWalletId: from.id, toWalletId: to.id, amount })
        .expect(400);
    });

    it('needs an idempotency key', async () => {
      const [from, to] = [await newWallet(1000), await newWallet()];
      const body = { fromWalletId: from.id, toWalletId: to.id, amount: '100' };
      await http().post('/transfers').set(from.auth).send(body).expect(400);
    });

    it('sends once when the same request is retried', async () => {
      const [from, to] = [await newWallet(1000), await newWallet()];
      const key = randomUUID();
      const first = await transfer(from, to.id, 300, key).expect(201);
      const retry = await transfer(from, to.id, 300, key).expect(200);

      expect(retry.body).toEqual(first.body);
      expect(retry.headers['idempotent-replayed']).toBe('true');
      expect(await balanceOf(from)).toBe(700);
      await transfer(from, to.id, 500, key).expect(409); // same key, different transfer
    });

    it('sends once when identical requests arrive at the same moment', async () => {
      const [from, to] = [await newWallet(1000), await newWallet()];
      const key = randomUUID();
      const responses = await Promise.all(Array.from({ length: 10 }, () => transfer(from, to.id, 300, key)));

      expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
      expect(responses.filter((r) => r.status === 200)).toHaveLength(9);
      expect(await balanceOf(from)).toBe(700);
    });

    it('lets a failed transfer be retried with the same key', async () => {
      const [from, to] = [await newWallet(100), await newWallet()];
      const key = randomUUID();
      await transfer(from, to.id, 500, key).expect(422);
      await deposit(from.id, 900).expect(200);
      await transfer(from, to.id, 500, key).expect(201);
    });

    it('never overspends under concurrent transfers', async () => {
      const [from, to] = [await newWallet(1000), await newWallet()];
      const responses = await Promise.all(Array.from({ length: 20 }, () => transfer(from, to.id, 100)));

      expect(responses.filter((r) => r.status === 201)).toHaveLength(10);
      expect(responses.filter((r) => r.status === 422)).toHaveLength(10);
      expect([await balanceOf(from), await balanceOf(to)]).toEqual([0, 1000]);
    });

    it('does not deadlock when two people pay each other at once', async () => {
      const [a, b] = [await newWallet(1000), await newWallet(1000)];
      const responses = await Promise.all(
        Array.from({ length: 20 }, (_, i) => (i % 2 ? transfer(a, b.id, 10) : transfer(b, a.id, 10))),
      );
      expect(responses.every((r) => r.status === 201)).toBe(true);
      expect([await balanceOf(a), await balanceOf(b)]).toEqual([1000, 1000]);
    });
  });

  it('stops ledger entries being edited, even directly in the database', async () => {
    const wallet = await newWallet(1000);
    await expect(prisma.entry.updateMany({ where: { walletId: wallet.id }, data: { amount: 1n } })).rejects.toThrow();
  });
});
