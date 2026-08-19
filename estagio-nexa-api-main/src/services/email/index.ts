import nodemailer, { type Transporter } from "nodemailer";

/**
 * Envio de e-mail com o provedor atrás de uma costura.
 *
 * Sem SMTP_HOST configurado, o link vai pro console em vez de sair pela rede.
 * Isso deixa o fluxo inteiro testável hoje, sem credencial e sem escolher
 * fornecedor — e trocar pro provedor real depois é só preencher o .env, sem
 * mexer em código.
 *
 * Qualquer serviço transacional (Resend, Brevo, SendGrid, SES) expõe SMTP,
 * então este mesmo adaptador atende os três caminhos que discutimos.
 */

export interface Mensagem {
  para: string;
  assunto: string;
  texto: string;
}

export interface Enviador {
  enviar(mensagem: Mensagem): Promise<void>;
  /** Aparece no log de inicialização, pra ninguém achar que mandou e-mail sem ter mandado. */
  readonly descricao: string;
}

/** Dev: imprime a mensagem inteira, inclusive o link, no terminal da API. */
class EnviadorConsole implements Enviador {
  readonly descricao = "console (nenhum e-mail sai de verdade)";

  async enviar(mensagem: Mensagem): Promise<void> {
    const linha = "─".repeat(70);
    console.log(
      `\n${linha}\nE-MAIL (não enviado — SMTP não configurado)\n` +
        `Para: ${mensagem.para}\nAssunto: ${mensagem.assunto}\n\n` +
        `${mensagem.texto}\n${linha}\n`
    );
  }
}

class EnviadorSmtp implements Enviador {
  readonly descricao: string;
  private readonly transporte: Transporter;
  private readonly remetente: string;

  constructor(config: {
    host: string;
    port: number;
    user?: string;
    pass?: string;
    remetente: string;
  }) {
    this.remetente = config.remetente;
    this.descricao = `SMTP ${config.host}:${config.port}`;
    this.transporte = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      // 465 é TLS implícito; as outras portas negociam STARTTLS.
      secure: config.port === 465,
      auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    });
  }

  async enviar(mensagem: Mensagem): Promise<void> {
    await this.transporte.sendMail({
      from: this.remetente,
      to: mensagem.para,
      subject: mensagem.assunto,
      text: mensagem.texto,
    });
  }
}

let instancia: Enviador | null = null;

export function obterEnviador(): Enviador {
  if (instancia) return instancia;

  const host = process.env.SMTP_HOST;
  if (!host) {
    instancia = new EnviadorConsole();
    return instancia;
  }

  instancia = new EnviadorSmtp({
    host,
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    remetente:
      process.env.EMAIL_REMETENTE ?? "Relatórios de Estágio <nao-responda@localhost>",
  });
  return instancia;
}

/** Usado nos testes pra observar o que seria enviado. */
export function definirEnviador(enviador: Enviador | null) {
  instancia = enviador;
}
