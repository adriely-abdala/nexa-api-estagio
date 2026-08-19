import crypto from "node:crypto";
import type { PrismaClient, TipoToken } from "@prisma/client";

/**
 * Tokens de uso único enviados por e-mail (convite e recuperação de senha).
 *
 * Decisões que valem registro:
 *
 * - O banco guarda só o SHA-256 do token. Quem vaze o banco não consegue
 *   redefinir senha de ninguém; o valor original só existe no e-mail.
 *   Hash simples basta aqui (ao contrário de senha): o token tem 256 bits de
 *   entropia e vida curta, então não há o que atacar por força bruta.
 *
 * - Emitir um token novo invalida os anteriores do mesmo tipo. Se a pessoa
 *   pediu recuperação duas vezes, só o último link funciona — evita link
 *   antigo esquecido em caixa de entrada continuar valendo.
 *
 * - Usar um token invalida todos os outros daquela pessoa, inclusive de outro
 *   tipo: se ela acabou de provar acesso ao e-mail e trocou a senha, nenhum
 *   link pendente deve sobreviver.
 */

/** Convite tem vida longa: a pessoa pode demorar a ver o e-mail. */
export const VALIDADE_CONVITE_HORAS = 7 * 24;

/** Recuperação é curta de propósito — a janela de risco é a do link ativo. */
export const VALIDADE_REDEFINICAO_HORAS = 1;

function hashDoToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function validadeEmHoras(tipo: TipoToken): number {
  return tipo === "CONVITE" ? VALIDADE_CONVITE_HORAS : VALIDADE_REDEFINICAO_HORAS;
}

export interface TokenEmitido {
  /** O valor que vai no link do e-mail. Não é guardado em lugar nenhum. */
  token: string;
  expiraEm: Date;
}

export async function emitirToken(
  prisma: PrismaClient,
  userId: string,
  tipo: TipoToken
): Promise<TokenEmitido> {
  // 32 bytes = 256 bits. base64url pra caber numa URL sem escapar nada.
  const token = crypto.randomBytes(32).toString("base64url");
  const expiraEm = new Date(Date.now() + validadeEmHoras(tipo) * 60 * 60 * 1000);

  await prisma.tokenAcesso.updateMany({
    where: { userId, tipo, usadoEm: null },
    data: { usadoEm: new Date() },
  });

  await prisma.tokenAcesso.create({
    data: { tokenHash: hashDoToken(token), tipo, userId, expiraEm },
  });

  return { token, expiraEm };
}

export interface TokenValido {
  id: string;
  tipo: TipoToken;
  user: { id: string; nome: string; email: string; ativo: boolean };
}

/**
 * Devolve o token se ele existir, não tiver sido usado, não tiver expirado e
 * pertencer a um usuário ativo. Em qualquer outro caso, `null` — quem chama
 * não deve saber qual das condições falhou.
 */
export async function validarToken(
  prisma: PrismaClient,
  token: string
): Promise<TokenValido | null> {
  const registro = await prisma.tokenAcesso.findUnique({
    where: { tokenHash: hashDoToken(token) },
    include: { user: { select: { id: true, nome: true, email: true, ativo: true } } },
  });

  if (!registro) return null;
  if (registro.usadoEm) return null;
  if (registro.expiraEm.getTime() <= Date.now()) return null;
  if (!registro.user.ativo) return null;

  return { id: registro.id, tipo: registro.tipo, user: registro.user };
}

/**
 * Marca o token como usado e derruba todos os outros pendentes da pessoa.
 * Numa transação: consumir pela metade deixaria link válido sobrando.
 */
export async function consumirToken(
  prisma: PrismaClient,
  tokenId: string,
  userId: string
): Promise<void> {
  const agora = new Date();
  await prisma.$transaction([
    prisma.tokenAcesso.update({ where: { id: tokenId }, data: { usadoEm: agora } }),
    prisma.tokenAcesso.updateMany({
      where: { userId, usadoEm: null },
      data: { usadoEm: agora },
    }),
  ]);
}
