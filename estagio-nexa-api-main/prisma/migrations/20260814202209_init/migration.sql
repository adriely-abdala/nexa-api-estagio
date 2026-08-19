-- CreateEnum
CREATE TYPE "Role" AS ENUM ('MONITOR', 'ESTAGIARIA', 'GESTOR');

-- CreateEnum
CREATE TYPE "StatusRelatorio" AS ENUM ('GERADO', 'POSTADO', 'EXCLUIDO');

-- CreateEnum
CREATE TYPE "TipoPadrao" AS ENUM ('GERAL', 'PROJETOS');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "senhaHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "senhaTemporaria" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estagiarios" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "curso" TEXT,
    "telefone" TEXT,
    "email" TEXT,
    "dataInicio" TIMESTAMP(3),
    "dataFim" TIMESTAMP(3),
    "cargaHoraria" INTEGER,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "estagiarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acompanhamentos" (
    "id" TEXT NOT NULL,
    "estagiarioId" TEXT NOT NULL,
    "autorId" TEXT NOT NULL,
    "conteudo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "acompanhamentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "relatorios" (
    "id" TEXT NOT NULL,
    "aba" TEXT NOT NULL,
    "abaNormalizada" TEXT NOT NULL,
    "tipoPadrao" "TipoPadrao" NOT NULL,
    "status" "StatusRelatorio" NOT NULL DEFAULT 'GERADO',
    "entradaBruta" TEXT NOT NULL,
    "textoGerado" TEXT NOT NULL,
    "docxPath" TEXT,
    "autorId" TEXT NOT NULL,
    "postadoEm" TIMESTAMP(3),
    "excluidoEm" TIMESTAMP(3),
    "excluidoPorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "relatorios_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "relatorios_abaNormalizada_idx" ON "relatorios"("abaNormalizada");

-- CreateIndex
CREATE INDEX "relatorios_autorId_idx" ON "relatorios"("autorId");

-- AddForeignKey
ALTER TABLE "acompanhamentos" ADD CONSTRAINT "acompanhamentos_estagiarioId_fkey" FOREIGN KEY ("estagiarioId") REFERENCES "estagiarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acompanhamentos" ADD CONSTRAINT "acompanhamentos_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "relatorios" ADD CONSTRAINT "relatorios_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "relatorios" ADD CONSTRAINT "relatorios_excluidoPorId_fkey" FOREIGN KEY ("excluidoPorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
