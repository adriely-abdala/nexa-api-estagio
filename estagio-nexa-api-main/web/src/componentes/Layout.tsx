import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

const ROTULO_PAPEL: Record<string, string> = {
  ESTAGIARIA: "Estagiária",
  MONITOR: "Monitor",
  GESTOR: "Gestor",
};

export function Layout() {
  const { usuario, sair } = useAuth();
  const { pathname } = useLocation();
  const naListagem = pathname === "/relatorios";

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <Link to="/relatorios" className="font-semibold tracking-tight">
              Relatórios de Estágio
            </Link>
            <span className="text-muted-foreground text-sm">Software House - Univag</span>
          </div>

          <div className="flex items-center gap-3">
            {usuario && (
              <span className="text-muted-foreground hidden text-sm sm:inline">
                {usuario.nome} · {ROTULO_PAPEL[usuario.role] ?? usuario.role}
              </span>
            )}
            <Button variant="ghost" size="sm" onClick={sair}>
              Sair
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {!naListagem && (
          <>
            <Link
              to="/relatorios"
              className="text-muted-foreground hover:text-foreground text-sm"
            >
              ← Voltar para os relatórios
            </Link>
            <Separator className="my-4" />
          </>
        )}
        <Outlet />
      </main>
    </div>
  );
}
