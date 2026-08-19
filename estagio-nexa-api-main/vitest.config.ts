import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: {
      // A app recusa subir sem JWT_SECRET (ver src/plugins/auth.ts).
      JWT_SECRET: "segredo-so-de-teste-nao-usar-em-producao",
      // Nenhum teste chama o DeepSeek de verdade (o módulo é mockado), mas
      // deixa a variável definida pra ninguém tropeçar nela sem querer.
      DEEPSEEK_API_KEY: "chave-falsa-de-teste",
    },
  },
});
