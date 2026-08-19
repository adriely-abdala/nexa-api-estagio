/*
  Warnings:

  - You are about to drop the column `entradaBruta` on the `relatorios` table. All the data in the column will be lost.
  - You are about to drop the column `textoGerado` on the `relatorios` table. All the data in the column will be lost.
  - Added the required column `conteudoGerado` to the `relatorios` table without a default value. This is not possible if the table is not empty.
  - Added the required column `entrada` to the `relatorios` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "relatorios" DROP COLUMN "entradaBruta",
DROP COLUMN "textoGerado",
ADD COLUMN     "conteudoGerado" JSONB NOT NULL,
ADD COLUMN     "entrada" JSONB NOT NULL;
