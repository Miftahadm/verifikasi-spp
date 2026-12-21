import * as Sentry from '@sentry/react';

let clientSentryInitialized = false;

export function isValidSentryDsn(rawDsn: string | undefined): rawDsn is string {
  const dsn = rawDsn?.trim();
  if (!dsn) return false;
  try {
    const parsed = new URL(dsn);
    const hasProtocol = parsed.protocol === 'https:' || parsed.protocol === 'http:';
    const hasPublicKey = Boolean(parsed.username);
    const hasProjectId = /^\/[a-zA-Z0-9_-]+$/.test(parsed.pathname);
    return hasProtocol && hasPublicKey && hasProjectId;
  } catch {
    return false;
  }
}

export function initClientMonitoring(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();
  if (isValidSentryDsn(dsn) && !clientSentryInitialized) {
    try {
      Sentry.init({
        dsn,
        environment: import.meta.env.MODE,
        tracesSampleRate: 0.2,
        ignoreErrors: ['Script error.', /^Script error\.?$/i],
      });
      clientSentryInitialized = true;
    } catch {
      clientSentryInitialized = false;
    }
  }
}

export function captureClientError(error: unknown, context?: string): void {
  if (clientSentryInitialized) {
    Sentry.captureException(error, context ? { tags: { context } } : undefined);
  }
}

export const SentryErrorBoundary = Sentry.ErrorBoundary;
