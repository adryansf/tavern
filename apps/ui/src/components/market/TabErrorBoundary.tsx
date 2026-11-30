import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, type ReactNode } from "react";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  titulo: { pt: "Algo deu errado nesta aba", en: "Something went wrong in this tab", es: "Algo salió mal en esta pestaña" },
  desc: {
    pt: "Não foi possível exibir esta seção agora. Você pode voltar para a aba Itens ou tentar carregar de novo.",
    en: "Couldn't display this section right now. You can go back to Items or try loading again.",
    es: "No se pudo mostrar esta sección ahora. Puedes volver a Artículos o intentar cargar de nuevo.",
  },
  voltarItens: { pt: "Voltar para Itens", en: "Back to Items", es: "Volver a Artículos" },
  tentar: { pt: "Tentar de novo", en: "Try again", es: "Intentar de nuevo" },
});

function ErrorFallback({ error, onBackToItems, onRetry }: { error: Error; onBackToItems: () => void; onRetry: () => void }) {
  const t = useT();
  return (
    <div className="card space-y-3 p-6 text-center" role="alert">
      <div className="mx-auto grid size-11 place-items-center rounded-full bg-danger/10 text-danger">
        <AlertTriangle className="size-5" aria-hidden />
      </div>
      <div className="space-y-1">
        <h2 className="section-title">{t(m.titulo)}</h2>
        <p className="mx-auto max-w-md text-sm text-mute">{t(m.desc)}</p>
        {error.message && <p className="text-xs text-mute/80">{error.message}</p>}
      </div>
      <div className="flex flex-wrap justify-center gap-2 pt-1">
        <button type="button" className="btn" data-active="true" onClick={onBackToItems}>
          {t(m.voltarItens)}
        </button>
        <button type="button" className="btn" onClick={onRetry}>
          <RotateCcw className="size-4" aria-hidden />
          {t(m.tentar)}
        </button>
      </div>
    </div>
  );
}

interface Props {
  tabKey: string;
  onBackToItems: () => void;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** Limite de erro por aba do Mercado: impede que uma falha derrube o app inteiro ou trave a aba salva. */
export class TabErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidUpdate(prevProps: Props) {
    if (prevProps.tabKey !== this.props.tabKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    const { error } = this.state;
    if (error) {
      return (
        <ErrorFallback
          error={error}
          onBackToItems={() => {
            this.setState({ error: null });
            this.props.onBackToItems();
          }}
          onRetry={() => this.setState({ error: null })}
        />
      );
    }
    return this.props.children;
  }
}
