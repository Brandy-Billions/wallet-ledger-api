import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { sign } from '../src/webhooks/signature';

/**
 * Plays the part of a bank sending a signed deposit webhook.
 * Usage: npm run demo:deposit -- <walletId> [amount] [currency]
 */
async function main() {
  const [walletId, amount = '1000000', currency = 'NGN'] = process.argv.slice(2);
  const secret = process.env.WEBHOOK_SECRET;
  if (!walletId || !secret) throw new Error('Pass a wallet id, and set WEBHOOK_SECRET in .env');

  const url = `${process.env.API_URL ?? 'http://localhost:3000'}/webhooks/deposits`;
  const body = JSON.stringify({ reference: randomUUID(), walletId, amount, currency });
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-signature': sign(body, secret) },
    body,
  });
  console.log(response.status, await response.text());
}

void main();
