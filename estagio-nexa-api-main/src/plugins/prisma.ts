import fp from "fastify-plugin";
import { FastifyInstance } from "fastify";
import { PrismaClient } from "@prisma/client";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

export interface PrismaPluginOptions {
  /**
   * Client já pronto. Os testes passam um dublê em memória por aqui; em
   * produção fica undefined e o plugin abre a conexão real.
   */
  client?: PrismaClient;
}

export default fp<PrismaPluginOptions>(async (fastify: FastifyInstance, opts) => {
  const injetado = opts.client;
  const prisma = injetado ?? new PrismaClient();

  if (!injetado) await prisma.$connect();

  fastify.decorate("prisma", prisma);

  fastify.addHook("onClose", async (instance) => {
    // Quem injetou o client é dono do ciclo de vida dele.
    if (!injetado) await instance.prisma.$disconnect();
  });
});
