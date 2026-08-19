import { obterEnviador } from "./index.js";
import { VALIDADE_CONVITE_HORAS, VALIDADE_REDEFINICAO_HORAS } from "../tokens.js";

const INSTITUICAO = "Software House - Univag";

/**
 * Base do link que vai no e-mail. É o endereço do FRONT, não o da API — quem
 * abre é uma pessoa, e a tela de definir senha mora no front.
 */
function baseDoFront(): string {
  return (process.env.APP_URL ?? "http://localhost:5173").replace(/\/+$/, "");
}

function linkDefinirSenha(token: string): string {
  return `${baseDoFront()}/definir-senha?token=${encodeURIComponent(token)}`;
}

export async function enviarConvite(para: string, nome: string, token: string) {
  const dias = Math.round(VALIDADE_CONVITE_HORAS / 24);
  await obterEnviador().enviar({
    para,
    assunto: `Seu acesso ao sistema de relatórios — ${INSTITUICAO}`,
    texto:
      `Olá, ${nome}.\n\n` +
      `Foi criada uma conta para você no sistema de relatórios de estágio da ` +
      `${INSTITUICAO}.\n\n` +
      `Para definir sua senha e ativar o acesso, abra este link:\n\n` +
      `${linkDefinirSenha(token)}\n\n` +
      `O link vale por ${dias} dias e só pode ser usado uma vez.\n\n` +
      `Se você não esperava este e-mail, pode ignorá-lo — a conta não é ativada ` +
      `enquanto ninguém abrir o link.\n`,
  });
}

export async function enviarRecuperacao(para: string, nome: string, token: string) {
  await obterEnviador().enviar({
    para,
    assunto: `Recuperação de senha — ${INSTITUICAO}`,
    texto:
      `Olá, ${nome}.\n\n` +
      `Recebemos um pedido para redefinir a senha da sua conta.\n\n` +
      `Para escolher uma senha nova, abra este link:\n\n` +
      `${linkDefinirSenha(token)}\n\n` +
      `O link vale por ${VALIDADE_REDEFINICAO_HORAS} hora e só pode ser usado uma vez.\n\n` +
      `Se não foi você que pediu, ignore este e-mail: sua senha continua a mesma ` +
      `e ninguém consegue trocá-la sem abrir o link acima.\n`,
  });
}
