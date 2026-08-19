import type { ZodError } from "zod";

const ROTULOS: Record<string, string> = {
  entradaBruta: "Anotações",
  nome: "Nome do projeto",
  nomeProjeto: "Nome do projeto",
  status: "Status",
  statusGeral: "Status geral",
  periodoInicio: "Início do período",
  periodoFim: "Fim do período",
  aba: "Nome do relatório",
  descricao: "Descrição",
  data: "Data",
  projetos: "Projetos",
};

/**
 * Transforma um ZodError na frase que a estagiária vai ler na tela.
 *
 * O `flatten()` é raso demais aqui: os erros que importam moram em
 * projetos[0].entradaBruta, e ele os agruparia sob "projetos" perdendo a
 * mensagem. Percorrer `issues` mantém o caminho e o texto da regra.
 */
export function mensagemDeValidacao(erro: ZodError): string {
  const problema = erro.issues[0];
  if (!problema) return "Dados inválidos";

  // Ex.: ["projetos", 0, "entradaBruta"] -> "Projetos 1 › Anotações"
  const partes: string[] = [];
  for (const passo of problema.path) {
    if (typeof passo === "number") {
      partes[partes.length - 1] = `${partes[partes.length - 1]} ${passo + 1}`;
    } else {
      partes.push(ROTULOS[passo] ?? passo);
    }
  }

  const onde = partes.join(" › ");
  return onde ? `${onde}: ${problema.message}` : problema.message;
}
