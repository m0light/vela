import { Component, type ErrorInfo, type ReactNode } from 'react';
import { toastSuccess } from '@/components/ui/toast';
import { strings } from '@/lib/strings';

interface Props {
  children: ReactNode;
  resetKey?: string;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Never shown in the UI; diagnostics stay local.
    console.error('[Vela] Route error', error.message, info.componentStack);
  }

  override componentDidUpdate(previous: Props): void {
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  override render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="grid min-h-[60vh] place-items-center p-8" role="alert">
        <div className="max-w-md text-center">
          <h1 className="text-h2 font-semibold text-[var(--text)]">
            {strings.states.routeErrorTitle}
          </h1>
          <p className="mt-2 text-body text-[var(--text-muted)]">{strings.states.routeErrorBody}</p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              className="h-11 rounded-full bg-[var(--accent)] px-5 font-semibold text-[var(--text-inverse)]"
              onClick={() => this.setState({ hasError: false })}
            >
              {strings.actions.retry}
            </button>
            <a
              href="#/"
              className="grid h-11 place-items-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-soft)] px-5 text-[var(--text)]"
            >
              {strings.actions.backHome}
            </a>
            <button
              type="button"
              onClick={() => {
                const diagnostics = [
                  `${strings.app.name} ${strings.app.version}`,
                  `OS: ${navigator.userAgent}`,
                  `Time: ${new Date().toISOString()}`,
                  'Logs stay local and are never uploaded.',
                ].join('\n');
                void navigator.clipboard
                  ?.writeText(diagnostics)
                  .then(() => toastSuccess(strings.actions.diagnosticsCopied));
              }}
              className="grid h-11 place-items-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-soft)] px-5 text-[var(--text)]"
            >
              {strings.actions.copyDiagnostics}
            </button>
          </div>
        </div>
      </main>
    );
  }
}
