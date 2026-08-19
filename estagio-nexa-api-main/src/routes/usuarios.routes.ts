import crypto from "node:crypto";
import { FastifyInstance } from "fastify";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { requireRole } from "../middleware/rbac.js";
import { emitirToken } from "../services/tokens.js";
import { enviarConvite } from "../services/email/mensagens.js";

const convidarSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(["ESTAGIARIA", "MONITOR", "GESTOR"]),
});

/** Campos seguros de devolver — nunca o hash da senha. */
const CAMPOS_PUBLICOS = {
  id: true,
  nome: true,
  email: true,
  role: true,
  ativo: true,
  senhaTemporaria: true,
  emailVerificadoEm: true,
  createdAt: true,
} as const;

/**
 * Contas de acesso. Área de staff — a estagiária não gerencia usuários.
 *
 * O convite substitui a senha fixa do seed: a conta nasce SEM senha utilizável
 * e só é ativada por quem recebe o e-mail. Isso resolve dois problemas de uma
 * vez — ninguém precisa combinar senha por fora, e abrir o link já prova que o
 * endereço é da pessoa.
 */
export default async function usuariosRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] },
    async () => {
      return fastify.prisma.user.findMany({
        select: CAMPOS_PUBLICOS,
        orderBy: [{ ativo: "desc" }, { nome: "asc" }],
      });
    }
  );

  fastify.post(
    "/convidar",
    { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] },
    async (req, reply) => {
      const parse = convidarSchema.safeParse(req.body);
      if (!parse.success) {
        return reply.code(400).send({ erro: "Dados inválidos", detalhes: parse.error.flatten() });
      }
      const { nome, email, role } = parse.data;

      const existente = await fastify.prisma.user.findUnique({ where: { email } });
      if (existente) {
        // Aqui pode vazar: quem chama já é staff e enxerga a lista inteira.
        return reply.code(409).send({ erro: "Já existe uma conta com esse e-mail" });
      }

      // Senha impossível de acertar: a conta só abre pelo link do convite.
      // Um hash de bytes aleatórios é mais seguro que deixar o campo vazio,
      // porque mantém o bcrypt.compare do login funcionando normalmente.
      const senhaInutilizavel = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);

      const criado = await fastify.prisma.user.create({
        data: { nome, email, role, senhaHash: senhaInutilizavel, senhaTemporaria: true },
        select: CAMPOS_PUBLICOS,
      });

      const { token } = await emitirToken(fastify.prisma, criado.id, "CONVITE");

      try {
        await enviarConvite(criado.email, criado.nome, token);
      } catch (err) {
        // A conta ficou criada e o token válido; só o envio falhou. Melhor
        // dizer isso do que fingir sucesso e deixar a pessoa esperando.
        req.log.error(err);
        return reply.code(201).send({
          usuario: criado,
          aviso: "Conta criada, mas o e-mail de convite não pôde ser enviado. Reenvie o convite.",
        });
      }

      return reply.code(201).send({ usuario: criado });
    }
  );

  fastify.post(
    "/:id/reenviar-convite",
    { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] },
    async (req, reply) => {
      const { id } = req.params as { id: string };

      const user = await fastify.prisma.user.findUnique({ where: { id } });
      if (!user) return reply.code(404).send({ erro: "Conta não encontrada" });
      if (!user.ativo) return reply.code(409).send({ erro: "Conta desativada" });

      // Emitir invalida o convite anterior (ver services/tokens.ts).
      const { token } = await emitirToken(fastify.prisma, user.id, "CONVITE");

      try {
        await enviarConvite(user.email, user.nome, token);
      } catch (err) {
        req.log.error(err);
        return reply.code(502).send({ erro: "Não consegui enviar o e-mail. Tente de novo." });
      }

      return reply.send({ ok: true });
    }
  );

  /**
   * Desativar em vez de apagar: os relatórios e acompanhamentos apontam pra
   * este usuário, e o histórico tem que continuar íntegro. Mesma escolha do
   * soft delete dos relatórios.
   */
  fastify.delete(
    "/:id",
    { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] },
    async (req, reply) => {
      const { id } = req.params as { id: string };

      if (id === req.user.sub) {
        return reply.code(409).send({ erro: "Você não pode desativar a própria conta" });
      }

      const user = await fastify.prisma.user.findUnique({ where: { id } });
      if (!user) return reply.code(404).send({ erro: "Conta não encontrada" });

      await fastify.prisma.$transaction([
        fastify.prisma.user.update({ where: { id }, data: { ativo: false } }),
        // Convite ou recuperação pendente não pode sobreviver à desativação.
        fastify.prisma.tokenAcesso.updateMany({
          where: { userId: id, usadoEm: null },
          data: { usadoEm: new Date() },
        }),
      ]);

      return reply.send({ ok: true });
    }
  );
}
