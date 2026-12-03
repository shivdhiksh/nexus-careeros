import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Failed to render module.',
    };
  }

  public override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Handled via state fallback UI
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="p-6 rounded-xl border border-[#E04F67] bg-[#12141A] text-sm text-[#FFD6DD] space-y-3"
        >
          <div className="flex items-center gap-2 font-semibold text-[#EDF0F5]">
            <AlertCircle className="h-5 w-5 text-[#E04F67]" aria-hidden="true" />
            Module Render Error
          </div>
          <p className="text-xs text-[#A6B0C0]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] text-white text-xs font-medium"
          >
            Reload Application
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
