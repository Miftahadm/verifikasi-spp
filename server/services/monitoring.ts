import * as Sentry from '@sentry/node';

let sentryInitialized = false;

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

export function initServerMonitoring(): void {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (isValidSentryDsn(dsn) && !sentryInitialized) {
    try {
      Sentry.init({
        dsn,
        environment: process.env.NODE_ENV || 'development',
        tracesSampleRate: 0.2,
      });
      sentryInitialized = true;
    } catch {
      sentryInitialized = false;
    }
  }
}

export function isSentryConfigured(): boolean {
  return isValidSentryDsn(process.env.SENTRY_DSN);
}

export function isTelegramConfigured(): boolean {
  const url = process.env.TELEGRAM_WEBHOOK_URL?.trim();
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function sendTelegramAlert(title: string, detail: string): Promise<boolean> {
  const webhookUrl = process.env.TELEGRAM_WEBHOOK_URL?.trim();
  if (!webhookUrl) return false;

  let parsed: URL;
  try {
    parsed = new URL(webhookUrl);
    if (parsed.protocol !== 'https:') {
      return false;
    }
  } catch {
    return false;
  }

  try {
    const text = `[adm 2027 · ALERT]\n${title}\n${detail}\nTime: ${new Date().toISOString()}`;
    const response = await fetch(parsed.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function reportCriticalError(error: unknown, context: string): Promise<void> {
  const errObj = error instanceof Error ? error : new Error(String(error));

  if (sentryInitialized) {
    Sentry.captureException(errObj, {
      tags: { service: 'adm-2027', context },
    });
  }

  console.error(`[adm-2027][${context}]`, errObj.message);

  await sendTelegramAlert(
    `Critical Error (${context})`,
    errObj.message.slice(0, 400)
  );
}
