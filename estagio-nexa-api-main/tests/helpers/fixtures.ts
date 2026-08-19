import type { FastifyInstance } from "fastify";
import bcrypt from "bcryptjs";
import { buildApp } from "../../src/app.js";
import { criarPrismaFake, type DadosFake } from "./prismaFake.js";

export const MINUTO = 60_000;

/**
 * Hash bcrypt real (de uma senha aleatória que ninguém conhece), usado como
 * placeholder pros usuários que nenhum teste tenta logar. Precisa ser um hash
 * *bem formado*: bcryptjs estoura ao comparar com um hash de formato inválido,
 * e aí o login devolveria 500 em vez do 401 que os testes esperam.
 *
 * Quem vai logar de verdade sobrescreve com `definirSenha()`.
 */
const SEM_SENHA_UTIL = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

/** Define uma senha logável para um usuário do fixture. */
export async function definirSenha(dados: DadosFake, userId: string, senha: string) {
  const user = dados.users.find((u) => u.id === userId);
  if (!user) throw new Error(`usuário de teste inexistente: ${userId}`);
  user.senhaHash = await bcrypt.hash(senha, 10);
  return user;
}

export function minutosAtras(minutos: number) {
  return new Date(Date.now() - minutos * MINUTO);
}

export function diasAtras(dias: number) {
  return new Date(Date.now() - dias * 24 * 60 * MINUTO);
}

export const IDS = {
  ana: "u-ana",
  bruna: "u-bruna",
  monitor: "u-monitor",
  gestor: "u-gestor",

  anaPostadoRecente: "r-ana-postado-recente",
  anaPostadoAntigo: "r-ana-postado-antigo",
  anaGerado: "r-ana-gerado",
  brunaPostadoRecente: "r-bruna-postado-recente",
  brunaGerado: "r-bruna-gerado",
  brunaPostadoTresDias: "r-bruna-postado-tres-dias",

  estagiario: "e-1",
} as const;

/**
 * Dados novos a cada teste — as rotas fazem soft delete mutando o registro,
 * então reaproveitar o mesmo objeto entre testes vazaria estado.
 */
export function dadosDeTeste(): DadosFake {
  const agora = new Date();

  const users = [
    {
      id: IDS.ana,
      nome: "Ana (Estagiária)",
      email: "ana@nexa.local",
      senhaHash: SEM_SENHA_UTIL,
      role: "ESTAGIARIA",
      ativo: true,
      senhaTemporaria: false,
      createdAt: agora,
      updatedAt: agora,
    },
    {
      id: IDS.bruna,
      nome: "Bruna (Estagiária)",
      email: "bruna@nexa.local",
      senhaHash: SEM_SENHA_UTIL,
      role: "ESTAGIARIA",
      ativo: true,
      senhaTemporaria: false,
      createdAt: agora,
      updatedAt: agora,
    },
    {
      id: IDS.monitor,
      nome: "Mauricio (Monitor)",
      email: "monitor@nexa.local",
      senhaHash: SEM_SENHA_UTIL,
      role: "MONITOR",
      ativo: true,
      senhaTemporaria: false,
      createdAt: agora,
      updatedAt: agora,
    },
    {
      id: IDS.gestor,
      nome: "Gestor",
      email: "gestor@nexa.local",
      senhaHash: SEM_SENHA_UTIL,
      role: "GESTOR",
      ativo: true,
      senhaTemporaria: false,
      createdAt: agora,
      updatedAt: agora,
    },
  ];

  // Espelha o formato real de src/schemas/relatorio.ts. Se divergir, os testes
  // passam contra uma realidade que não existe — o dublê não valida schema.
  const baseRelatorio = {
    aba: "Relatório Semanal",
    abaNormalizada: "relatório semanal",
    tipoPadrao: "GERAL",
    entrada: {
      periodoInicio: new Date("2026-08-10"),
      periodoFim: new Date("2026-08-14"),
      statusGeral: "Em andamento",
      projetos: [
        {
          nome: "Clubbix",
          status: "Em andamento",
          dataInicio: new Date("2026-07-01"),
          dataAtualizacao: new Date("2026-08-14"),
          entradaBruta: "anotações cruas do projeto",
        },
      ],
    },
    conteudoGerado: {
      sumarioExecutivo: "Semana concentrada no módulo de eventos.",
      projetos: [
        {
          visaoGeral: "Frente de front-end do módulo de eventos.",
          atividadesRealizadas: ["Tela de listagem"],
          funcionalidadesConsolidadas: [],
          proximosPassos: ["Filtro por data"],
          principaisEntregas: "Listagem de eventos",
        },
      ],
    },
    docxPath: null,
    postadoEm: null,
    excluidoEm: null,
    excluidoPorId: null,
    createdAt: agora,
    updatedAt: agora,
  };

  const relatorios = [
    // Da Ana, postado há 5 min — dentro da janela de exclusão dela
    { ...baseRelatorio, id: IDS.anaPostadoRecente, autorId: IDS.ana, status: "POSTADO", postadoEm: minutosAtras(5) },
    // Da Ana, postado há 20 min — janela já fechada
    { ...baseRelatorio, id: IDS.anaPostadoAntigo, autorId: IDS.ana, status: "POSTADO", postadoEm: minutosAtras(20) },
    // Da Ana, ainda em rascunho
    { ...baseRelatorio, id: IDS.anaGerado, autorId: IDS.ana, status: "GERADO" },
    // Da Bruna, postado agora há pouco — recente, mas não é da Ana
    { ...baseRelatorio, id: IDS.brunaPostadoRecente, autorId: IDS.bruna, status: "POSTADO", postadoEm: minutosAtras(2) },
    // Da Bruna, rascunho
    { ...baseRelatorio, id: IDS.brunaGerado, autorId: IDS.bruna, status: "GERADO" },
    // Da Bruna, postado há 3 dias — só staff mexe
    {
      ...baseRelatorio,
      id: IDS.brunaPostadoTresDias,
      autorId: IDS.bruna,
      status: "POSTADO",
      postadoEm: diasAtras(3),
    },
  ];

  const estagiarios = [
    {
      id: IDS.estagiario,
      nome: "Ana",
      curso: "ADS",
      telefone: null,
      email: "ana@nexa.local",
      dataInicio: null,
      dataFim: null,
      cargaHoraria: 30,
      ativo: true,
      createdAt: agora,
      updatedAt: agora,
    },
  ];

  return { users, relatorios, estagiarios, acompanhamentos: [], tokensAcesso: [] };
}

export interface Contexto {
  app: FastifyInstance;
  dados: DadosFake;
}

export async function criarApp(dados: DadosFake = dadosDeTeste()): Promise<Contexto> {
  const app = await buildApp({ prisma: criarPrismaFake(dados), logger: false });
  await app.ready();
  return { app, dados };
}

interface OpcoesToken {
  senhaTemporaria?: boolean;
}

/** Token assinado pela própria app — mesmo segredo, mesmo formato do login. */
export function tokenPara(app: FastifyInstance, userId: string, dados: DadosFake, opts: OpcoesToken = {}) {
  const user = dados.users.find((u) => u.id === userId);
  if (!user) throw new Error(`usuário de teste inexistente: ${userId}`);

  return app.jwt.sign({
    sub: user.id,
    role: user.role,
    nome: user.nome,
    senhaTemporaria: opts.senhaTemporaria ?? user.senhaTemporaria,
  });
}

export function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}
