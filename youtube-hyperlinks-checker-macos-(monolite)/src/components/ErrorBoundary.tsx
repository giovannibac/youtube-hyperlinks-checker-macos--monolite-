import { Component, ErrorInfo, ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4 font-sans">
          <div className="bg-white p-8 rounded-xl shadow-lg border border-gray-200 max-w-md w-full text-center">
            <AlertTriangle className="mx-auto w-12 h-12 text-rose-500 mb-4" />
            <h2 className="text-xl font-sans font-bold text-gray-900 mb-2">Qualcosa è andato storto</h2>
            <p className="text-sm text-gray-500 mb-6">
              L'applicazione ha riscontrato un errore inaspettato. Si prega di riavviare l'applicazione se il problema persiste.
            </p>
            <div className="bg-gray-50 p-3 rounded text-left text-xs font-mono text-gray-600 overflow-auto max-h-32">
              {this.state.error?.message || "Unknown error"}
            </div>
          </div>
        </div>
      );
    }

    return (this as any).props.children;
  }
}

