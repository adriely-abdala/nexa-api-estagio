import type { PrismaClient } from "@prisma/client";

/**
 * Dublê em memória do PrismaClient — só o suficiente pras rotas que os testes
 * de permissão exercitam. A ideia é rodar os handlers e o RBAC de verdade
 * (via app.inject) sem depender de um Postgres de pé.
 *
 * Cuidado ao mexer: nada aqui pode serializar via JSON, senão as datas viram
 * string e a regra dos 15 minutos (`postadoEm.getTime()`) quebra no dublê e
 * não em produção — que é exatamente o tipo de falso negativo que esses
 * testes existem pra evitar.
 */

export interface DadosFake {
  users: any[];
  relatorios: any[];
  estagiarios: any[];
  acompanhamentos: any[];
  tokensAcesso: any[];
}

function clonar<T extends object>(registro: T): T {
  return { ...registro };
}

function combina(linha: any, where: Record<string, any> = {}): boolean {
  return Object.entries(where).every(([campo, valor]) => {
    // O Prisma trata coluna nula e ausente como a mesma coisa; um registro
    // recém-criado sem o campo tem `undefined`, e `undefined === null` é
    // falso. Sem isto, `where: { usadoEm: null }` não acha token pendente.
    if (valor === null) return (linha[campo] ?? null) === null;
    return linha[campo] === valor;
  });
}

/**
 * Aplica `select`, que o Prisma real usa pra NÃO trazer colunas sensíveis.
 * Sem isto o dublê devolveria senhaHash e um teste que verifica vazamento
 * falharia aqui enquanto a produção estaria correta — pior que não ter teste.
 */
function aplicarSelect(registro: any, select?: Record<string, boolean>) {
  if (!select) return registro;
  const saida: any = {};
  for (const [campo, incluir] of Object.entries(select)) {
    if (incluir) saida[campo] = registro[campo] ?? null;
  }
  return saida;
}

function ordenar(linhas: any[], orderBy?: Record<string, "asc" | "desc">) {
  if (!orderBy) return linhas;
  const [campo, direcao] = Object.entries(orderBy)[0] ?? [];
  if (!campo) return linhas;
  return [...linhas].sort((a, b) => {
    const x = a[campo];
    const y = b[campo];
    if (x === y) return 0;
    const menor = x < y ? -1 : 1;
    return direcao === "desc" ? -menor : menor;
  });
}

let contadorIds = 0;
function novoId(prefixo: string) {
  contadorIds += 1;
  return `${prefixo}-fake-${contadorIds}`;
}

function criarTabela(
  linhas: any[],
  prefixoId: string,
  aoIncluir?: (linha: any, include: any) => any,
  /**
   * Valores `@default` do schema. O Prisma real os aplica no create; sem isso
   * um usuário recém-criado nasce com `ativo: undefined` e toda checagem de
   * `!user.ativo` falha no teste enquanto a produção funciona — o dublê
   * mentindo na direção mais perigosa.
   */
  padroes: Record<string, unknown> = {}
) {
  const resolver = (linha: any, args: any) => {
    const base =
      aoIncluir && args?.include ? aoIncluir(clonar(linha), args.include) : clonar(linha);
    return aplicarSelect(base, args?.select);
  };

  return {
    findUnique: async (args: any) => {
      const achado = linhas.find((l) => combina(l, args.where));
      return achado ? resolver(achado, args) : null;
    },

    findFirst: async (args: any = {}) => {
      const achado = linhas.find((l) => combina(l, args.where));
      return achado ? resolver(achado, args) : null;
    },

    findMany: async (args: any = {}) => {
      let resultado = linhas.filter((l) => combina(l, args.where));
      resultado = ordenar(resultado, args.orderBy);

      if (args.distinct) {
        const campos: string[] = Array.isArray(args.distinct) ? args.distinct : [args.distinct];
        const vistos = new Set<string>();
        resultado = resultado.filter((l) => {
          const chave = campos.map((c) => String(l[c])).join("|");
          if (vistos.has(chave)) return false;
          vistos.add(chave);
          return true;
        });
      }

      return resultado.map((l) => resolver(l, args));
    },

    create: async (args: any) => {
      const agora = new Date();
      const novo = {
        id: novoId(prefixoId),
        createdAt: agora,
        updatedAt: agora,
        ...padroes,
        ...args.data,
      };
      linhas.push(novo);
      return aplicarSelect(clonar(novo), args.select);
    },

    update: async (args: any) => {
      const alvo = linhas.find((l) => combina(l, args.where));
      if (!alvo) throw new Error(`[prismaFake] registro não encontrado para update: ${JSON.stringify(args.where)}`);
      Object.assign(alvo, args.data, { updatedAt: new Date() });
      return clonar(alvo);
    },

    updateMany: async (args: any) => {
      const alvos = linhas.filter((l) => combina(l, args.where));
      for (const alvo of alvos) Object.assign(alvo, args.data, { updatedAt: new Date() });
      return { count: alvos.length };
    },

    deleteMany: async (args: any = {}) => {
      const restantes = linhas.filter((l) => !combina(l, args.where));
      const removidos = linhas.length - restantes.length;
      linhas.length = 0;
      linhas.push(...restantes);
      return { count: removidos };
    },

    upsert: async (args: any) => {
      const alvo = linhas.find((l) => combina(l, args.where));
      if (alvo) {
        Object.assign(alvo, args.update, { updatedAt: new Date() });
        return clonar(alvo);
      }
      const agora = new Date();
      const novo = {
        id: novoId(prefixoId),
        createdAt: agora,
        updatedAt: agora,
        ...padroes,
        ...args.create,
      };
      linhas.push(novo);
      return clonar(novo);
    },

    count: async (args: any = {}) => linhas.filter((l) => combina(l, args.where)).length,
  };
}

export function criarPrismaFake(dados: DadosFake) {
  const anexarAutor = (linha: any, include: any) => {
    if (!include?.autor) return linha;
    const autor = dados.users.find((u) => u.id === linha.autorId);
    return { ...linha, autor: autor ? { nome: autor.nome, role: autor.role } : null };
  };

  // O token traz o usuário junto (include: { user: { select: ... } }).
  const anexarUser = (linha: any, include: any) => {
    if (!include?.user) return linha;
    const user = dados.users.find((u) => u.id === linha.userId);
    return { ...linha, user: user ? { ...user } : null };
  };

  // Espelham os @default de prisma/schema.prisma. Divergir aqui faz o teste
  // avaliar um comportamento que a produção não tem.
  const fake = {
    user: criarTabela(dados.users, "user", undefined, {
      ativo: true,
      senhaTemporaria: true,
      emailVerificadoEm: null,
    }),
    relatorio: criarTabela(dados.relatorios, "relatorio", anexarAutor, {
      status: "GERADO",
      docxPath: null,
      postadoEm: null,
      excluidoEm: null,
      excluidoPorId: null,
    }),
    estagiario: criarTabela(dados.estagiarios, "estagiario", undefined, { ativo: true }),
    acompanhamento: criarTabela(dados.acompanhamentos, "acompanhamento", anexarAutor),
    tokenAcesso: criarTabela(dados.tokensAcesso, "token", anexarUser, { usadoEm: null }),

    /**
     * O Prisma de verdade recebe um array de promises já iniciadas e garante
     * atomicidade. O dublê só aguarda todas: basta pra checar que as escritas
     * aconteceram — não simula rollback.
     */
    $transaction: async (operacoes: Promise<unknown>[]) => Promise.all(operacoes),

    $connect: async () => {},
    $disconnect: async () => {},
  };

  return fake as unknown as PrismaClient;
}
