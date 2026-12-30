CREATE TYPE "Currency" AS ENUM ('NGN', 'USD');
CREATE TYPE "WalletType" AS ENUM ('USER', 'SETTLEMENT');
CREATE TYPE "TransactionType" AS ENUM ('DEPOSIT', 'TRANSFER');

CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Wallet" (
    "id" UUID NOT NULL,
    "type" "WalletType" NOT NULL DEFAULT 'USER',
    "userId" UUID,
    "currency" "Currency" NOT NULL,
    "balance" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Transaction" (
    "id" UUID NOT NULL,
    "type" "TransactionType" NOT NULL,
    "reference" TEXT NOT NULL,
    "currency" "Currency" NOT NULL,
    "amount" BIGINT NOT NULL,
    "fromWalletId" UUID NOT NULL,
    "toWalletId" UUID NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Entry" (
    "id" BIGSERIAL NOT NULL,
    "transactionId" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "balanceAfter" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Entry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IdempotencyKey" (
    "userId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "transactionId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IdempotencyKey_pkey" PRIMARY KEY ("userId", "key")
);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "Wallet_userId_currency_key" ON "Wallet"("userId", "currency");
CREATE UNIQUE INDEX "Transaction_reference_key" ON "Transaction"("reference");
CREATE INDEX "Entry_walletId_id_idx" ON "Entry"("walletId", "id" DESC);
CREATE INDEX "Entry_transactionId_idx" ON "Entry"("transactionId");

ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Last line of defence: even if application code has a bug, Postgres refuses these.
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_user_balance_not_negative" CHECK ("type" = 'SETTLEMENT' OR "balance" >= 0);
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_wallets_differ" CHECK ("fromWalletId" <> "toWalletId");

-- Ledger entries are append-only. Mistakes are fixed with a new transaction, not an edit.
CREATE FUNCTION reject_entry_change() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Ledger entries cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Entry_append_only" BEFORE UPDATE OR DELETE ON "Entry"
    FOR EACH ROW EXECUTE FUNCTION reject_entry_change();

-- One settlement wallet per currency.
INSERT INTO "Wallet" ("id", "type", "currency") VALUES
    ('00000000-0000-4000-8000-000000000001', 'SETTLEMENT', 'NGN'),
    ('00000000-0000-4000-8000-000000000002', 'SETTLEMENT', 'USD');
