import { z } from "zod";

/**
 * Contratos de entrada e de saída dos relatórios.
 *
 * A divisão é deliberada: o que é FACTUAL (datas, status, nomes de projeto)
 * vem da estagiária e nunca passa pela IA; o que é TEXTO (resumo, visão geral,
 * listas de atividades) é o que a IA escreve a partir das anotações cruas.
 * Foi assim que decidimos pra que nenhuma data ou status saia inventado.
 *
 * Os campos espelham as tags dos dois templates .docx da Software House - Univag — mexer aqui
 * sem olhar os templates quebra a exportação.
 */

// ---------------------------------------------------------------------------
// ENTRADA — o que a estagiária preenche
// ---------------------------------------------------------------------------

const historicoItemSchema = z.object({
  data: z.coerce.date(),
  descricao: z.string().min(1),
});

/**
 * Mínimo de anotação por projeto.
 *
 * Não é burocracia: com "testando so" o modelo não tem o que reescrever e
 * preenche os campos com genérico ("frente de trabalho dedicada ao projeto em
 * questão"). Barrar aqui é mais honesto do que gerar um documento oficial
 * cheio de frase vazia. Baixe o número se atrapalhar o uso real.
 */
export const MINIMO_ANOTACAO = 40;

const anotacaoSchema = z
  .string()
  .trim()
  .min(
    MINIMO_ANOTACAO,
    `Escreva um pouco mais (pelo menos ${MINIMO_ANOTACAO} caracteres). ` +
      "Com muito pouco texto a IA acaba inventando pra preencher o relatório."
  );

/**
 * Duas variantes de cada schema, e a diferença importa:
 *
 * - as *Schema validam o que ENTRA e exigem o mínimo de anotação;
 * - as *ArmazenadaSchema validam o que SAI do banco e não exigem.
 *
 * Se a leitura herdasse o mínimo, mudar a régua quebraria a exportação de
 * todo relatório escrito antes da mudança. Regra de entrada não pode
 * invalidar retroativamente documento que já existe.
 */

const projetoBaseSchema = z.object({
  nome: z.string().min(1).max(120),
  status: z.string().min(1).max(60),
  dataInicio: z.coerce.date().optional(),
  dataAtualizacao: z.coerce.date().optional(),
  /** Anotações cruas desse projeto — é o que a IA lê. */
  entradaBruta: z.string().min(1),
  /**
   * Histórico datado é opcional: o template tem {#temHistorico} justamente
   * pra omitir a seção quando não houver. Melhor omitir do que inventar data.
   */
  historicoAtividades: z.array(historicoItemSchema).optional(),
});

/** Um projeto dentro do relatório semanal, vindo do formulário. */
export const projetoEntradaSchema = projetoBaseSchema.extend({
  entradaBruta: anotacaoSchema,
});

const entradaGeralBaseSchema = z.object({
  periodoInicio: z.coerce.date(),
  periodoFim: z.coerce.date(),
  statusGeral: z.string().min(1).max(60),
  projetos: z.array(projetoBaseSchema).min(1).max(20),
});

/** GERAL = o relatório semanal, que agrega vários projetos. */
export const entradaGeralSchema = entradaGeralBaseSchema.extend({
  projetos: z.array(projetoEntradaSchema).min(1).max(20),
});

const entradaProjetoBaseSchema = z.object({
  nomeProjeto: z.string().min(1).max(120),
  subtitulo: z.string().max(200).optional(),
  entradaBruta: z.string().min(1),
});

/** PROJETOS = o relatório aprofundado de um projeto só. */
export const entradaProjetoSchema = entradaProjetoBaseSchema.extend({
  entradaBruta: anotacaoSchema,
});

export type EntradaGeral = z.infer<typeof entradaGeralSchema>;
export type EntradaProjeto = z.infer<typeof entradaProjetoSchema>;
export type ProjetoEntrada = z.infer<typeof projetoEntradaSchema>;

// ---------------------------------------------------------------------------
// SAÍDA DA IA — só texto, nada factual
// ---------------------------------------------------------------------------

/** O que a IA escreve sobre um projeto do semanal. */
export const conteudoProjetoSchema = z.object({
  visaoGeral: z.string(),
  atividadesRealizadas: z.array(z.string()),
  funcionalidadesConsolidadas: z.array(z.string()),
  proximosPassos: z.array(z.string()),
  /** Uma linha curta, pra tabela "Resumo Geral da Sprint". */
  principaisEntregas: z.string(),
});

export const conteudoGeralSchema = z.object({
  sumarioExecutivo: z.string(),
  /** Alinhado por índice com entrada.projetos. */
  projetos: z.array(conteudoProjetoSchema),
});

export const conteudoRelatorioProjetoSchema = z.object({
  visaoGeral: z.string(),
  secoes: z.array(z.object({ titulo: z.string(), descricao: z.string() })),
  consideracoesFinais: z.string(),
});

export type ConteudoProjeto = z.infer<typeof conteudoProjetoSchema>;
export type ConteudoGeral = z.infer<typeof conteudoGeralSchema>;
export type ConteudoRelatorioProjeto = z.infer<typeof conteudoRelatorioProjetoSchema>;

// ---------------------------------------------------------------------------
// Helpers de leitura — o Prisma devolve Json como `unknown`
// ---------------------------------------------------------------------------

// Um helper por formato em vez de um genérico com union: quem chama já sabe
// o tipoPadrao, e assim o TypeScript sabe também — sem narrowing manual.
//
// Leitura usa a variante *Base: o mínimo de anotação vale pra quem escreve
// agora, não pra invalidar relatório que já está no banco.
export const lerEntradaGeral = (valor: unknown): EntradaGeral =>
  entradaGeralBaseSchema.parse(valor);
export const lerEntradaProjeto = (valor: unknown): EntradaProjeto =>
  entradaProjetoBaseSchema.parse(valor);
export const lerConteudoGeral = (valor: unknown): ConteudoGeral =>
  conteudoGeralSchema.parse(valor);
export const lerConteudoRelatorioProjeto = (valor: unknown): ConteudoRelatorioProjeto =>
  conteudoRelatorioProjetoSchema.parse(valor);
