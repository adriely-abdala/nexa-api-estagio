import { FastifyInstance, FastifyError } from "fastify";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { SENHA_PADRAO_SEED, TAMANHO_MINIMO_SENHA } from "../constants.js";
import { consumirToken, emitirToken, validarToken } from "../services/tokens.js";
import { enviarRecuperacao } from "../services/email/mensagens.js";

const loginSchema = z.object({
  email: z.string().email(),
  senha: z.string().min(6),
});

const definirSenhaSchema = z.object({
  token: z.string().min(1),
  novaSenha: z
    .string()
    .min(TAMANHO_MINIMO_SENHA, `A senha precisa ter ao menos ${TAMANHO_MINIMO_SENHA} caracteres`),
});

const trocarSenhaSchema = z.object({
  senhaAtual: z.string().min(1),
  novaSenha: z
    .string()
    .min(TAMANHO_MINIMO_SENHA, `A nova senha precisa ter ao menos ${TAMANHO_MINIMO_SENHA} caracteres`),
});

/**
 * Freio de força bruta. Vale por IP: atrás do Nginx isso só conta o IP certo
 * porque a app sobe com trustProxy (ver src/app.ts).
 */
const MAX_TENTATIVAS = 10;
const JANELA_MINUTOS = 15;

/**
 * O @fastify/rate-limit sinaliza estouro com `throw errorResponseBuilder(...)`,
 * então o que voltar daqui precisa ser um Error com `statusCode` — devolver um
 * objeto simples faz o Fastify tratar como 500.
 *
 * A mensagem é montada com a constante acima em vez do `context.after` do
 * plugin, que vem em inglês ("15 minutes") e destoaria do resto da API.
 */
function erroDeLimite(mensagem: string) {
  const erro = new Error(mensagem) as Error & { statusCode: number };
  erro.statusCode = 429;
  return erro;
}

export default async function authRoutes(fastify: FastifyInstance) {
  // Escopo deste plugin (só /auth/*): o handler padrão do Fastify serializa
  // erro como { statusCode, error, message }, mas o contrato da API inteira é
  // { erro }. Sem isso, o front lê `.erro` e recebe undefined no 429.
  // O Fastify 5 tipa o erro do handler como unknown, daí a anotação explícita.
  fastify.setErrorHandler((erro: FastifyError, _req, reply) => {
    if (erro.statusCode === 429) {
      return reply.code(429).send({ erro: erro.message });
    }
    return reply.send(erro);
  });

  fastify.post(
    "/login",
    {
      // Freio de força bruta: sem isso, /auth/login aceita quantas tentativas
      // o atacante quiser contra os e-mails (que são previsíveis: @nexa.local).
      // Conta por IP — atrás do Nginx isso só funciona porque o app sobe com
      // trustProxy, senão todo request chegaria como 127.0.0.1.
      config: {
        rateLimit: {
          max: MAX_TENTATIVAS,
          timeWindow: `${JANELA_MINUTOS} minutes`,
          errorResponseBuilder: () =>
            erroDeLimite(
              `Muitas tentativas de login. Tente de novo daqui a ${JANELA_MINUTOS} minutos.`
            ),
        },
      },
    },
    async (req, reply) => {
      const parse = loginSchema.safeParse(req.body);
      if (!parse.success) {
        return reply.code(400).send({ erro: "Dados inválidos", detalhes: parse.error.flatten() });
      }
      const { email, senha } = parse.data;

      const user = await fastify.prisma.user.findUnique({ where: { email } });
      if (!user || !user.ativo) {
        return reply.code(401).send({ erro: "Credenciais inválidas" });
      }

      const senhaOk = await bcrypt.compare(senha, user.senhaHash);
      if (!senhaOk) {
        return reply.code(401).send({ erro: "Credenciais inválidas" });
      }

      const token = fastify.jwt.sign({
        sub: user.id,
        role: user.role,
        nome: user.nome,
        senhaTemporaria: user.senhaTemporaria,
      });

      return reply.send({
        token,
        // O front usa senhaTemporaria pra mandar direto pra tela de troca —
        // qualquer outra rota vai devolver 403 SENHA_TEMPORARIA enquanto true.
        usuario: {
          id: user.id,
          nome: user.nome,
          role: user.role,
          senhaTemporaria: user.senhaTemporaria,
        },
      });
    }
  );

  /**
   * Troca de senha. Serve tanto pro 1º login obrigatório quanto pra troca
   * voluntária depois. Devolve um token novo porque o antigo carrega
   * senhaTemporaria: true e continuaria barrado no resto da API.
   */
  fastify.post(
    "/trocar-senha",
    {
      // Mesmo freio do login: aqui também se testa a senha atual.
      config: {
        rateLimit: {
          max: MAX_TENTATIVAS,
          timeWindow: `${JANELA_MINUTOS} minutes`,
          errorResponseBuilder: () =>
            erroDeLimite(`Muitas tentativas. Tente de novo daqui a ${JANELA_MINUTOS} minutos.`),
        },
      },
      preHandler: [fastify.authenticate],
    },
    async (req, reply) => {
      const parse = trocarSenhaSchema.safeParse(req.body);
      if (!parse.success) {
        return reply.code(400).send({ erro: "Dados inválidos", detalhes: parse.error.flatten() });
      }
      const { senhaAtual, novaSenha } = parse.data;

      // Lê do banco, não do token: o hash precisa ser o atual.
      const user = await fastify.prisma.user.findUnique({ where: { id: req.user.sub } });
      if (!user || !user.ativo) {
        return reply.code(401).send({ erro: "Usuário inválido" });
      }

      const senhaOk = await bcrypt.compare(senhaAtual, user.senhaHash);
      if (!senhaOk) {
        return reply.code(401).send({ erro: "Senha atual incorreta" });
      }

      if (novaSenha === senhaAtual) {
        return reply.code(400).send({ erro: "A nova senha precisa ser diferente da atual" });
      }
      if (novaSenha === SENHA_PADRAO_SEED) {
        return reply.code(400).send({ erro: "Escolha uma senha diferente da senha padrão do sistema" });
      }

      const atualizado = await fastify.prisma.user.update({
        where: { id: user.id },
        data: {
          senhaHash: await bcrypt.hash(novaSenha, 10),
          senhaTemporaria: false,
        },
      });

      const token = fastify.jwt.sign({
        sub: atualizado.id,
        role: atualizado.role,
        nome: atualizado.nome,
        senhaTemporaria: false,
      });

      return reply.send({
        token,
        usuario: {
          id: atualizado.id,
          nome: atualizado.nome,
          role: atualizado.role,
          senhaTemporaria: false,
        },
      });
    }
  );

  /**
   * "Esqueci a senha". Responde 200 SEMPRE, exista o e-mail ou não.
   *
   * Diferenciar as respostas transformaria esta rota num verificador de quem
   * tem conta — e como os endereços agora são reais, isso é dado pessoal.
   * Pelo mesmo motivo o rate limit é mais apertado que o do login.
   */
  fastify.post(
    "/esqueci-senha",
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: `${JANELA_MINUTOS} minutes`,
          errorResponseBuilder: () =>
            erroDeLimite(`Muitos pedidos. Tente de novo daqui a ${JANELA_MINUTOS} minutos.`),
        },
      },
    },
    async (req, reply) => {
      const parse = z.object({ email: z.string().email() }).safeParse(req.body);
      // Nem formato inválido diferencia a resposta.
      if (!parse.success) return reply.send({ ok: true });

      const user = await fastify.prisma.user.findUnique({
        where: { email: parse.data.email.trim().toLowerCase() },
      });

      if (user?.ativo) {
        try {
          const { token } = await emitirToken(fastify.prisma, user.id, "REDEFINICAO");
          await enviarRecuperacao(user.email, user.nome, token);
        } catch (err) {
          // Falha de envio não pode virar sinal: loga e responde igual.
          req.log.error(err);
        }
      }

      return reply.send({ ok: true });
    }
  );

  /**
   * Consulta um token antes de mostrar o formulário, pra não fazer a pessoa
   * digitar a senha duas vezes só pra descobrir que o link expirou.
   * Devolve o primeiro nome apenas — nada de e-mail ou papel.
   */
  fastify.get("/token/:token", async (req, reply) => {
    const { token } = req.params as { token: string };
    const valido = await validarToken(fastify.prisma, token);

    if (!valido) {
      return reply.code(404).send({ erro: "Link inválido ou expirado", valido: false });
    }

    return reply.send({
      valido: true,
      tipo: valido.tipo,
      primeiroNome: valido.user.nome.split(" ")[0] ?? valido.user.nome,
    });
  });

  /**
   * Define a senha a partir de um token — serve tanto pro convite (primeiro
   * acesso) quanto pra recuperação. Já devolve o usuário logado: quem provou
   * acesso ao e-mail e escolheu a senha não precisa digitá-la de novo.
   */
  fastify.post(
    "/definir-senha",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: `${JANELA_MINUTOS} minutes`,
          errorResponseBuilder: () =>
            erroDeLimite(`Muitas tentativas. Tente de novo daqui a ${JANELA_MINUTOS} minutos.`),
        },
      },
    },
    async (req, reply) => {
      const parse = definirSenhaSchema.safeParse(req.body);
      if (!parse.success) {
        return reply.code(400).send({ erro: "Dados inválidos", detalhes: parse.error.flatten() });
      }
      const { token, novaSenha } = parse.data;

      if (novaSenha === SENHA_PADRAO_SEED) {
        return reply.code(400).send({ erro: "Escolha uma senha diferente da senha padrão do sistema" });
      }

      const valido = await validarToken(fastify.prisma, token);
      if (!valido) {
        return reply.code(400).send({ erro: "Link inválido ou expirado", codigo: "TOKEN_INVALIDO" });
      }

      const atualizado = await fastify.prisma.user.update({
        where: { id: valido.user.id },
        data: {
          senhaHash: await bcrypt.hash(novaSenha, 10),
          senhaTemporaria: false,
          // Abrir o link prova que o endereço existe e é da pessoa. Serve pro
          // convite; na recuperação apenas reconfirma o que já se sabia.
          emailVerificadoEm: new Date(),
        },
      });

      await consumirToken(fastify.prisma, valido.id, valido.user.id);

      return reply.send({
        token: fastify.jwt.sign({
          sub: atualizado.id,
          role: atualizado.role,
          nome: atualizado.nome,
          senhaTemporaria: false,
        }),
        usuario: {
          id: atualizado.id,
          nome: atualizado.nome,
          role: atualizado.role,
          senhaTemporaria: false,
        },
      });
    }
  );

  // Endpoint simples pra front confirmar quem está logado
  fastify.get(
    "/me",
    { preHandler: [fastify.authenticate] },
    async (req) => {
      return req.user;
    }
  );
}
