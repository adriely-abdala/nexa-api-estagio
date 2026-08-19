import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { SENHA_PADRAO_SEED } from "../src/constants.js";

const prisma = new PrismaClient();

async function upsertUser(nome: string, email: string, role: "MONITOR" | "ESTAGIARIA" | "GESTOR") {
  const senhaHash = await bcrypt.hash(SENHA_PADRAO_SEED, 10);
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: { nome, email, senhaHash, role, senhaTemporaria: true },
  });
}

async function main() {
  await upsertUser("Mauricio (Monitor)", "monitor@nexa.local", "MONITOR");
  await upsertUser("Estagiária", "estagiaria@nexa.local", "ESTAGIARIA");
  await upsertUser("Gestor", "gestor@nexa.local", "GESTOR");

  console.log(
    `Seed concluído. Senha padrão dos 3 usuários: ${SENHA_PADRAO_SEED}\n` +
      "Os 3 nascem com senhaTemporaria=true: até chamarem POST /auth/trocar-senha\n" +
      "o token só abre /auth/me e /auth/trocar-senha (403 SENHA_TEMPORARIA no resto)."
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
