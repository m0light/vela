import { isRouteErrorResponse, useNavigate, useRouteError } from 'react-router-dom';
import { Button, toastSuccess } from '@/components/ui';
import { strings } from '@/lib/strings';

/** Real router error element: distinguishes a missing route from a render crash. */
export function RouteErrorPage(): React.JSX.Element {
  const error = useRouteError();
  const navigate = useNavigate();
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  const diagnostics = [
    `${strings.app.name} ${strings.app.version}`,
    `OS: ${typeof navigator === 'undefined' ? 'unknown' : navigator.userAgent}`,
    `Time: ${new Date().toISOString()}`,
    `Route error: ${error instanceof Error ? error.message : String(error)}`,
    'Logs stay local and are never uploaded.',
  ].join('\n');

  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-8 text-text" role="alert">
      <div className="max-w-md text-center">
        <h1 className="text-h2 font-semibold">
          {notFound ? strings.states.notFoundTitle : strings.states.routeErrorTitle}
        </h1>
        <p className="mt-2 text-body text-muted">
          {notFound ? strings.states.notFoundBody : strings.states.routeErrorBody}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button onClick={() => navigate('/', { replace: true })}>
            {strings.actions.backHome}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(diagnostics)
                .then(() => toastSuccess(strings.actions.diagnosticsCopied));
            }}
          >
            {strings.actions.copyDiagnostics}
          </Button>
        </div>
      </div>
    </main>
  );
}
