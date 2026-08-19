-- CreateEnum
CREATE TYPE "TipoToken" AS ENUM ('CONVITE', 'REDEFINICAO');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "emailVerificadoEm" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "tokens_acesso" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tipo" "TipoToken" NOT NULL,
    "userId" TEXT NOT NULL,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "usadoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tokens_acesso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tokens_acesso_tokenHash_key" ON "tokens_acesso"("tokenHash");

-- CreateIndex
CREATE INDEX "tokens_acesso_userId_idx" ON "tokens_acesso"("userId");

-- AddForeignKey
ALTER TABLE "tokens_acesso" ADD CONSTRAINT "tokens_acesso_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
