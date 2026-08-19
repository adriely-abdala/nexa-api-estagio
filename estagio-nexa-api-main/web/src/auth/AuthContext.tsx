import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ErroApi, guardarToken, limparToken, lerToken } from "@/lib/api";
import type { Usuario } from "@/lib/tipos";

const CHAVE_USUARIO = "estagio-nexa:usuario";

interface ContextoAuth {
  usuario: Usuario | null;
  carregando: boolean;
  entrar: (email: string, senha: string) => Promise<Usuario>;
  trocarSenha: (senhaAtual: string, novaSenha: string) => Promise<void>;
  sair: () => void;
}

const Contexto = createContext<ContextoAuth | null>(null);

function lerUsuarioSalvo(): Usuario | null {
  const cru = localStorage.getItem(CHAVE_USUARIO);
  if (!cru) return null;
  try {
    return JSON.parse(cru) as Usuario;
  } catch {
    return null;
  }
}

export function ProvedorAuth({ children }: { children: React.ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(lerUsuarioSalvo);
  const [carregando, setCarregando] = useState(Boolean(lerToken()));

  // Na montagem, confirma com o servidor que o token guardado ainda vale —
  // localStorage sobrevive à expiração do JWT e mostraria a app logada por
  // um instante antes do primeiro 401.
  useEffect(() => {
    if (!lerToken()) {
      setCarregando(false);
      return;
    }

    let cancelado = false;
    api
      .eu()
      .then((dados) => {
        if (cancelado) return;
        // /auth/me devolve o payload do JWT: sub em vez de id.
        setUsuario((anterior) => ({
          id: dados.sub,
          nome: dados.nome,
          role: dados.role,
          senhaTemporaria: dados.senhaTemporaria,
          ...(anterior ? {} : {}),
        }));
      })
      .catch(() => {
        if (cancelado) return;
        limparToken();
        localStorage.removeItem(CHAVE_USUARIO);
        setUsuario(null);
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });

    return () => {
      cancelado = true;
    };
  }, []);

  const guardar = useCallback((token: string, novo: Usuario) => {
    guardarToken(token);
    localStorage.setItem(CHAVE_USUARIO, JSON.stringify(novo));
    setUsuario(novo);
  }, []);

  const entrar = useCallback(
    async (email: string, senha: string) => {
      const { token, usuario: novo } = await api.login(email, senha);
      guardar(token, novo);
      return novo;
    },
    [guardar]
  );

  const trocarSenha = useCallback(
    async (senhaAtual: string, novaSenha: string) => {
      // O backend devolve um token novo: o antigo carrega senhaTemporaria
      // true e continuaria barrado no resto da API.
      const { token, usuario: novo } = await api.trocarSenha(senhaAtual, novaSenha);
      guardar(token, novo);
    },
    [guardar]
  );

  const sair = useCallback(() => {
    limparToken();
    localStorage.removeItem(CHAVE_USUARIO);
    setUsuario(null);
  }, []);

  const valor = useMemo(
    () => ({ usuario, carregando, entrar, trocarSenha, sair }),
    [usuario, carregando, entrar, trocarSenha, sair]
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useAuth() {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error("useAuth precisa estar dentro de <ProvedorAuth>");
  return contexto;
}

/**
 * Traduz erro da API em ação de sessão. Chamado pelas telas: um 401 significa
 * token morto (desloga), e SENHA_TEMPORARIA significa que a troca ainda não
 * aconteceu — nesse caso a própria rota protegida redireciona.
 */
export function useTratarErro() {
  const { sair } = useAuth();
  return useCallback(
    (erro: unknown): string => {
      if (erro instanceof ErroApi) {
        if (erro.naoAutenticado) {
          sair();
          return "Sua sessão expirou. Entre de novo.";
        }
        return erro.message;
      }
      return "Não consegui falar com o servidor. Ele está rodando?";
    },
    [sair]
  );
}
