/**
 * Espelha os contratos do backend (src/schemas/relatorio.ts e as rotas).
 * Se um destes mudar lá, tem que mudar aqui — não há geração automática.
 */

/**
 * Mínimo de anotação por projeto — espelha MINIMO_ANOTACAO do backend
 * (src/schemas/relatorio.ts). Mudou lá, muda aqui.
 */
export const MINIMO_ANOTACAO = 40;

export type Papel = "ESTAGIARIA" | "MONITOR" | "GESTOR";
export type TipoPadrao = "GERAL" | "PROJETOS";
export type StatusRelatorio = "GERADO" | "POSTADO" | "EXCLUIDO";

export interface Usuario {
  id: string;
  nome: string;
  role: Papel;
  senhaTemporaria: boolean;
}

export interface RespostaLogin {
  token: string;
  usuario: Usuario;
}

// --- entrada: o que a estagiária preenche (factual, nunca vem da IA) -------

export interface HistoricoAtividade {
  data: string; // YYYY-MM-DD
  descricao: string;
}

export interface ProjetoEntrada {
  nome: string;
  status: string;
  dataInicio?: string;
  dataAtualizacao?: string;
  entradaBruta: string;
  historicoAtividades?: HistoricoAtividade[];
}

export interface EntradaGeral {
  periodoInicio: string;
  periodoFim: string;
  statusGeral: string;
  projetos: ProjetoEntrada[];
}

export interface EntradaProjeto {
  nomeProjeto: string;
  subtitulo?: string;
  entradaBruta: string;
}

// --- conteúdo: o que a IA escreve ------------------------------------------

export interface ConteudoProjeto {
  visaoGeral: string;
  atividadesRealizadas: string[];
  funcionalidadesConsolidadas: string[];
  proximosPassos: string[];
  principaisEntregas: string;
}

export interface ConteudoGeral {
  sumarioExecutivo: string;
  projetos: ConteudoProjeto[];
}

export interface ConteudoRelatorioProjeto {
  visaoGeral: string;
  secoes: { titulo: string; descricao: string }[];
  consideracoesFinais: string;
}

// --- relatório --------------------------------------------------------------

export interface Relatorio {
  id: string;
  aba: string;
  abaNormalizada: string;
  tipoPadrao: TipoPadrao;
  status: StatusRelatorio;
  entrada: EntradaGeral | EntradaProjeto;
  conteudoGerado: ConteudoGeral | ConteudoRelatorioProjeto;
  autorId: string;
  autor?: { nome: string; role: Papel };
  postadoEm: string | null;
  excluidoEm: string | null;
  createdAt: string;
  updatedAt: string;
}

export function ehGeral(
  r: Pick<Relatorio, "tipoPadrao">
): r is Relatorio & { entrada: EntradaGeral; conteudoGerado: ConteudoGeral } {
  return r.tipoPadrao === "GERAL";
}

/** Janela em que a estagiária ainda pode excluir o próprio relatório postado. */
export const JANELA_EXCLUSAO_MINUTOS = 15;

/** Milissegundos restantes da janela, ou 0 se já passou/não se aplica. */
export function msRestantesParaExcluir(relatorio: Pick<Relatorio, "status" | "postadoEm">): number {
  if (relatorio.status !== "POSTADO" || !relatorio.postadoEm) return 0;
  const limite = new Date(relatorio.postadoEm).getTime() + JANELA_EXCLUSAO_MINUTOS * 60_000;
  return Math.max(0, limite - Date.now());
}
