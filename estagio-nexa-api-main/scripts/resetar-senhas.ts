/**
 * Devolve as contas ao estado do seed: senha `troque-esta-senha` e troca
 * obrigatória no próximo acesso.
 *
 *   npx tsx scripts/resetar-senhas.ts              # todas as contas
 *   npx tsx scripts/resetar-senhas.ts alguem@x.com # só uma
 *
 * Existe porque `npm run seed` usa upsert com `update: {}` — ele CRIA quem
 * falta, mas não mexe em quem já existe. Esquecer a senha de uma conta local
 * era, até aqui, motivo de mexer no banco na mão.
 *
 * Só faz sentido em desenvolvimento. Em produção a recuperação é por e-mail
 * (POST /auth/esqueci-senha).
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { SENHA_PADRAO_SEED } from "../src/constants.js";

const prisma = new PrismaClient();
const alvo = process.argv[2];

const senhaHash = await bcrypt.hash(SENHA_PADRAO_SEED, 10);

const { count } = await prisma.user.updateMany({
  where: alvo ? { email: alvo } : {},
  data: { senhaHash, senhaTemporaria: true },
});

if (count === 0) {
  console.error(alvo ? `Nenhuma conta com o e-mail ${alvo}.` : "Nenhuma conta no banco. Rode: npm run seed");
  process.exit(1);
}

// Convite ou recuperação pendente não deve sobreviver ao reset.
await prisma.tokenAcesso.updateMany({ where: { usadoEm: null }, data: { usadoEm: new Date() } });

console.log(
  `${count} conta(s) com a senha "${SENHA_PADRAO_SEED}" e troca obrigatória no próximo acesso.`
);

await prisma.$disconnect();
