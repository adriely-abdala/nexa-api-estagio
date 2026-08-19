import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ProvedorAuth } from "@/auth/AuthContext";
import { RotaProtegida } from "@/auth/RotaProtegida";
import { Layout } from "@/componentes/Layout";
import { Login } from "@/paginas/Login";
import { EsqueciSenha } from "@/paginas/EsqueciSenha";
import { DefinirSenha } from "@/paginas/DefinirSenha";
import { TrocarSenha } from "@/paginas/TrocarSenha";
import { ListaRelatorios } from "@/paginas/ListaRelatorios";
import { NovoRelatorio } from "@/paginas/NovoRelatorio";
import { DetalheRelatorio } from "@/paginas/DetalheRelatorio";

export default function App() {
  return (
    <BrowserRouter>
      <ProvedorAuth>
        <Routes>
          <Route path="/login" element={<Login />} />
          {/* Públicas: quem chega aqui não tem (ou perdeu) acesso. */}
          <Route path="/esqueci-senha" element={<EsqueciSenha />} />
          <Route path="/definir-senha" element={<DefinirSenha />} />

          <Route element={<RotaProtegida />}>
            {/* Fora do Layout: quem está aqui ainda não tem acesso ao resto. */}
            <Route path="/trocar-senha" element={<TrocarSenha />} />

            <Route element={<Layout />}>
              <Route path="/relatorios" element={<ListaRelatorios />} />
              <Route path="/relatorios/novo" element={<NovoRelatorio />} />
              <Route path="/relatorios/:id" element={<DetalheRelatorio />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/relatorios" replace />} />
        </Routes>
      </ProvedorAuth>
    </BrowserRouter>
  );
}
