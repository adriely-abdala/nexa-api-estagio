import type {
  EntradaGeral,
  EntradaProjeto,
  Relatorio,
  RespostaLogin,
  TipoPadrao,
  Usuario,
} from "./tipos";

/**
 * Cliente HTTP da API.
 *
 * Em dev tudo passa pelo proxy do Vite (/api -> localhost:3333), então não há
 * preflight de CORS. Em produção, defina VITE_API_URL com a origem da API.
 */
const BASE = import.meta.env.VITE_API_URL ?? "/api";

const CHAVE_TOKEN = "estagio-nexa:token";

export function lerToken(): string | null {
  return localStorage.getItem(CHAVE_TOKEN);
}

export function guardarToken(token: string) {
  localStorage.setItem(CHAVE_TOKEN, token);
}

export function limparToken() {
  localStorage.removeItem(CHAVE_TOKEN);
}

/** Erro com o suficiente pra UI decidir o que fazer sem reparsear nada. */
export class ErroApi extends Error {
  // Campos declarados um a um: `erasableSyntaxOnly` (ligado no tsconfig do
  // Vite) proíbe parâmetro-propriedade no construtor.
  readonly status: number;
  readonly codigo?: string;
  readonly detalhes?: unknown;

  constructor(status: number, mensagem: string, codigo?: string, detalhes?: unknown) {
    super(mensagem);
    this.name = "ErroApi";
    this.status = status;
    this.codigo = codigo;
    this.detalhes = detalhes;
  }

  /** O backend barra tudo até a senha temporária ser trocada. */
  get exigeTrocaDeSenha() {
    return this.status === 403 && this.codigo === "SENHA_TEMPORARIA";
  }

  get naoAutenticado() {
    return this.status === 401;
  }
}

interface Opcoes {
  metodo?: string;
  corpo?: unknown;
  /** Sem token — só o login usa. */
  publico?: boolean;
}

async function chamar<T>(caminho: string, opcoes: Opcoes = {}): Promise<T> {
  const { metodo = "GET", corpo, publico } = opcoes;
  const token = publico ? null : lerToken();

  const resposta = await fetch(BASE + caminho, {
    method: metodo,
    headers: {
      ...(corpo ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });

  if (resposta.status === 204) return undefined as T;

  let dados: unknown = null;
  try {
    dados = await resposta.json();
  } catch {
    // resposta sem corpo — segue com null
  }

  if (!resposta.ok) {
    const info = dados as { erro?: string; codigo?: string; detalhes?: unknown } | null;
    throw new ErroApi(
      resposta.status,
      info?.erro ?? `Falha na requisição (${resposta.status})`,
      info?.codigo,
      info?.detalhes
    );
  }

  return dados as T;
}

// --- autenticação -----------------------------------------------------------

export const api = {
  login: (email: string, senha: string) =>
    chamar<RespostaLogin>("/auth/login", {
      metodo: "POST",
      corpo: { email, senha },
      publico: true,
    }),

  trocarSenha: (senhaAtual: string, novaSenha: string) =>
    chamar<RespostaLogin>("/auth/trocar-senha", {
      metodo: "POST",
      corpo: { senhaAtual, novaSenha },
    }),

  eu: () => chamar<Usuario & { sub: string }>("/auth/me"),

  /** Responde 200 mesmo se o e-mail não existir — não revela quem tem conta. */
  esqueciSenha: (email: string) =>
    chamar<{ ok: true }>("/auth/esqueci-senha", {
      metodo: "POST",
      corpo: { email },
      publico: true,
    }),

  /** Confere o link antes de mostrar o formulário. Lança ErroApi se inválido. */
  conferirToken: (token: string) =>
    chamar<{ valido: true; tipo: "CONVITE" | "REDEFINICAO"; primeiroNome: string }>(
      `/auth/token/${encodeURIComponent(token)}`,
      { publico: true }
    ),

  /** Serve pro convite e pra recuperação; devolve a pessoa já logada. */
  definirSenha: (token: string, novaSenha: string) =>
    chamar<RespostaLogin>("/auth/definir-senha", {
      metodo: "POST",
      corpo: { token, novaSenha },
      publico: true,
    }),

  // --- relatórios -----------------------------------------------------------

  listarRelatorios: () => chamar<Relatorio[]>("/relatorios"),

  buscarRelatorio: (id: string) => chamar<Relatorio>(`/relatorios/${id}`),

  criarRelatorio: (dados: {
    aba: string;
    tipoPadrao: TipoPadrao;
    entrada: EntradaGeral | EntradaProjeto;
  }) => chamar<Relatorio>("/relatorios", { metodo: "POST", corpo: dados }),

  regenerarRelatorio: (id: string, entrada: EntradaGeral | EntradaProjeto) =>
    chamar<Relatorio>(`/relatorios/${id}/regenerar`, { metodo: "PATCH", corpo: { entrada } }),

  confirmarRelatorio: (id: string) =>
    chamar<Relatorio>(`/relatorios/${id}/confirmar`, { metodo: "PATCH" }),

  excluirRelatorio: (id: string) =>
    chamar<Relatorio>(`/relatorios/${id}`, { metodo: "DELETE" }),

  /**
   * O .docx sai por rota autenticada, então não dá pra usar um <a href>
   * simples — sem o header o backend responde 403. Baixa via blob.
   */
  async baixarDocx(id: string, nomeArquivo: string) {
    const resposta = await fetch(`${BASE}/relatorios/${id}/exportar-docx`, {
      headers: { Authorization: `Bearer ${lerToken() ?? ""}` },
    });

    if (!resposta.ok) {
      let mensagem = `Falha ao exportar (${resposta.status})`;
      try {
        const info = (await resposta.json()) as { erro?: string };
        if (info?.erro) mensagem = info.erro;
      } catch {
        // corpo não-JSON — mantém a mensagem genérica
      }
      throw new ErroApi(resposta.status, mensagem);
    }

    const blob = await resposta.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = nomeArquivo;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
};
