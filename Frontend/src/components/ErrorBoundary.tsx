import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}
interface State {
  hasError: boolean;
}

/**
 * Catches render-time errors (including a lazy chunk that still fails after the
 * one-shot reload in lazyWithReload) so the app shows a friendly "reload" screen
 * instead of a blank page.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown): void {
    // eslint-disable-next-line no-console
    console.error('[app] render error:', error);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-cream px-6 text-center text-ink">
          <p className="text-lg font-medium">Something didn’t load right.</p>
          <p className="text-sm text-ink/60">This usually clears up with a reload.</p>
          <button type="button" onClick={() => window.location.reload()} className="btn-primary">
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
