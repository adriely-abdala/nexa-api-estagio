import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Portão de entrada das rotas internas.
 *
 * O backend responde 403 SENHA_TEMPORARIA em tudo enquanto a senha do seed não
 * for trocada. Espelhar essa regra aqui evita que a pessoa navegue por telas
 * que só vão dar erro — e o backend continua sendo quem manda de verdade.
 */
export function RotaProtegida() {
  const { usuario, carregando } = useAuth();
  const local = useLocation();

  if (carregando) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-8">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (!usuario) {
    // `state` guarda pra onde a pessoa queria ir, pra voltar depois do login.
    return <Navigate to="/login" replace state={{ de: local.pathname }} />;
  }

  if (usuario.senhaTemporaria && local.pathname !== "/trocar-senha") {
    return <Navigate to="/trocar-senha" replace />;
  }

  return <Outlet />;
}
