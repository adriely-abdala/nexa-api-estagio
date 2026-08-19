import "dotenv/config";
import Fastify, { FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import rateLimit from "@fastify/rate-limit";
import fs from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";

import { obterEnviador } from "./services/email/index.js";
import prismaPlugin from "./plugins/prisma.js";
import authPlugin from "./plugins/auth.js";

import authRoutes from "./routes/auth.routes.js";
import usuariosRoutes from "./routes/usuarios.routes.js";
import estagiariosRoutes from "./routes/estagiarios.routes.js";
import relatoriosRoutes from "./routes/relatorios.routes.js";
import acompanhamentosRoutes from "./routes/acompanhamentos.routes.js";

export interface BuildAppOptions {
  /** Client Prisma pronto — os testes passam um dublê em memória. */
  prisma?: PrismaClient;
  logger?: boolean;
}

/**
 * Monta a app sem escutar porta nenhuma, pra que os testes possam usar
 * `app.inject()` contra as rotas de verdade (mesmos preHandlers, mesmo RBAC).
 */
export async function buildApp(opts: BuildAppOptions = {}): Promise<FastifyInstance> {
  const fastify = Fastify({
    logger: opts.logger ?? true,
    // Em produção a API fica atrás do Nginx (ver nginx.conf.example, que já
    // manda X-Forwarded-For). Sem trustProxy, req.ip seria sempre o IP do
    // proxy e o rate limit do login viraria um balde único pra todo mundo.
    trustProxy: true,
  });

  await fastify.register(cors, {
    origin: process.env.CORS_ORIGIN?.split(",") ?? true,
  });

  // @fastify/static estoura se a raiz não existir, e `output/` só passa a
  // existir depois da primeira exportação de docx.
  const outputDir = path.resolve("output");
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  // serve:false de propósito. Com uma rota pública em /arquivos/, qualquer um
  // baixaria o .docx de qualquer relatório sabendo o nome do arquivo
  // (relatorio-<id>.docx, e o id aparece em toda resposta da API) — passando
  // por cima de todo o RBAC. O decorateReply continua ligado porque a rota
  // autenticada GET /relatorios/:id/exportar-docx usa reply.sendFile, que
  // resolve o caminho a partir deste root.
  await fastify.register(fastifyStatic, {
    root: outputDir,
    serve: false,
    decorateReply: true,
  });

  // global: false — o limite vale só onde a rota declarar `config.rateLimit`.
  await fastify.register(rateLimit, { global: false });

  await fastify.register(prismaPlugin, { client: opts.prisma });
  await fastify.register(authPlugin);

  await fastify.register(authRoutes, { prefix: "/auth" });
  await fastify.register(usuariosRoutes, { prefix: "/usuarios" });
  await fastify.register(estagiariosRoutes, { prefix: "/estagiarios" });
  await fastify.register(acompanhamentosRoutes, { prefix: "/estagiarios" });
  await fastify.register(relatoriosRoutes, { prefix: "/relatorios" });

  fastify.get("/health", async () => ({ status: "ok" }));

  // Sem isto não dá pra saber, olhando o servidor, se o SMTP pegou ou se os
  // convites estão só sendo impressos no terminal.
  fastify.log.info(`Envio de e-mail: ${obterEnviador().descricao}`);

  return fastify;
}
