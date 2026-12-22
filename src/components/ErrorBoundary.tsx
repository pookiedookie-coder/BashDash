import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Apex Dash ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#0B0F17] p-6 text-slate-100">
          <h1 className="font-display text-3xl font-bold tracking-tight text-white">Something went wrong</h1>
          <p className="mt-3 max-w-md text-center text-sm text-slate-400">{this.state.message}</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-6 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
          >
            Reload Game
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
