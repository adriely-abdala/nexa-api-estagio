import { useEffect, useState } from "react";
import { msRestantesParaExcluir } from "@/lib/tipos";
import type { Relatorio } from "@/lib/tipos";

/**
 * Conta o tempo que resta da janela de 15 minutos em que a estagiária ainda
 * pode excluir o próprio relatório postado. Só um espelho da regra: quem
 * decide de verdade é o backend, que reconfere na hora do DELETE.
 */
export function useJanelaExclusao(relatorio: Pick<Relatorio, "status" | "postadoEm"> | null) {
  const [restante, setRestante] = useState(() =>
    relatorio ? msRestantesParaExcluir(relatorio) : 0
  );

  useEffect(() => {
    if (!relatorio) return;

    setRestante(msRestantesParaExcluir(relatorio));
    if (msRestantesParaExcluir(relatorio) <= 0) return;

    const id = setInterval(() => {
      const ms = msRestantesParaExcluir(relatorio);
      setRestante(ms);
      if (ms <= 0) clearInterval(id);
    }, 1000);

    return () => clearInterval(id);
  }, [relatorio]);

  return { restante, dentroDaJanela: restante > 0 };
}

export function formatarRestante(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const minutos = Math.floor(total / 60);
  const segundos = total % 60;
  return `${minutos}:${String(segundos).padStart(2, "0")}`;
}

export function ContadorJanela({ ms }: { ms: number }) {
  return (
    <span className="tabular-nums font-medium">{formatarRestante(ms)}</span>
  );
}
