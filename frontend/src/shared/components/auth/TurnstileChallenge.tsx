import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getTurnstileCopy } from '@shared/i18n/turnstile';

interface WidgetOptions {
  sitekey: string;
  action: string;
  theme: 'light';
  language: 'vi' | 'en';
  size: 'compact' | 'flexible';
  appearance: 'always';
  retry: 'never';
  'response-field': false;
  'refresh-expired': 'manual';
  'refresh-timeout': 'manual';
  callback: (token: string) => void;
  'expired-callback': () => void;
  'error-callback': () => void;
  'timeout-callback': () => void;
}

interface TurnstileApi {
  ready?: (callback: () => void) => void;
  render: (container: HTMLElement, options: WidgetOptions) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise: Promise<TurnstileApi> | null = null;

/** One loader survives React StrictMode remounts; failed loads can be retried. */
function loadTurnstile(): Promise<TurnstileApi> {
  if (scriptPromise) return scriptPromise;
  if (window.turnstile) return Promise.resolve(window.turnstile);

  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-arenapulse-turnstile]');
    const script = existing ?? document.createElement('script');
    let settled = false;
    const finish = (api?: TurnstileApi) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
      if (api) resolve(api);
      else {
        script.remove();
        scriptPromise = null;
        reject(new Error('Turnstile script could not load'));
      }
    };
    const onLoad = () => {
      const api = window.turnstile;
      if (!api) { finish(); return; }
      // The script load event already establishes readiness. Cloudflare rejects
      // ready() for an async/defer script, even after that event has fired.
      finish(api);
    };
    const onError = () => finish();
    const timeout = window.setTimeout(onError, 15_000);
    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
    if (!existing) {
      script.src = SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.dataset.arenapulseTurnstile = 'true';
      document.head.appendChild(script);
    }
  });
  return scriptPromise;
}

interface Props {
  siteKey: string;
  action: 'login' | 'register';
  onToken: (token: string | null) => void;
  resetKey: number;
  disabled?: boolean;
}

type State = 'loading' | 'ready' | 'verified' | 'expired' | 'error' | 'timeout';

export function TurnstileChallenge({ siteKey, action, onToken, resetKey, disabled = false }: Props) {
  const { i18n } = useTranslation();
  const language = (i18n.resolvedLanguage || i18n.language || 'vi').startsWith('en') ? 'en' : 'vi';
  const copy = getTurnstileCopy(language);
  const id = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const tokenCallback = useRef(onToken);
  const resetKeyRef = useRef(resetKey);
  const widgetRef = useRef<{ api: TurnstileApi; id: string; resetKey: number } | null>(null);
  const [size, setSize] = useState<'compact' | 'flexible' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>('loading');
  tokenCallback.current = onToken;
  resetKeyRef.current = resetKey;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => {
      const width = container.getBoundingClientRect().width;
      if (width > 0) setSize(width >= 300 ? 'flexible' : 'compact');
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(container);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !size) return;
    let active = true;
    let widget: { api: TurnstileApi; id: string; resetKey: number } | null = null;
    setState('loading');
    tokenCallback.current(null);
    const invalidate = (next: State) => {
      if (!active) return;
      tokenCallback.current(null);
      setState(next);
    };
    void loadTurnstile().then(api => {
      if (!active) return;
      const widgetId = api.render(container, {
        sitekey: siteKey, action, theme: 'light', language, size, appearance: 'always',
        retry: 'never', 'response-field': false,
        'refresh-expired': 'manual', 'refresh-timeout': 'manual',
        callback: token => {
          if (!active) return;
          if (!token || token.length > 2048) { invalidate('error'); return; }
          tokenCallback.current(token);
          setState('verified');
        },
        'expired-callback': () => invalidate('expired'),
        'error-callback': () => invalidate('error'),
        'timeout-callback': () => invalidate('timeout'),
      });
      widget = { api, id: widgetId, resetKey: resetKeyRef.current };
      widgetRef.current = widget;
      setState(current => current === 'loading' ? 'ready' : current);
    }).catch(() => invalidate('error'));
    return () => {
      active = false;
      tokenCallback.current(null);
      if (widget) {
        try { widget.api.remove(widget.id); } catch { /* Already removed by the provider. */ }
        if (widgetRef.current === widget) widgetRef.current = null;
      }
      container.replaceChildren();
    };
    // resetKey is handled separately so each submitted token resets its own widget.
  }, [siteKey, action, language, size, attempt]);

  useEffect(() => {
    const widget = widgetRef.current;
    if (!widget || widget.resetKey === resetKey) return;
    widget.resetKey = resetKey;
    tokenCallback.current(null);
    setState('ready');
    try { widget.api.reset(widget.id); }
    catch { setState('error'); }
  }, [resetKey]);

  const retryable = state === 'expired' || state === 'error' || state === 'timeout';
  const message = state === 'error' ? copy.widgetError : copy[state];

  return (
    <section className="min-w-0 space-y-2" aria-labelledby={`${id}-title`} data-turnstile-state={state}>
      <div id={`${id}-title`} className="text-xs text-neutral-600">
        {copy.title}
      </div>
      <div
        ref={containerRef}
        data-turnstile-widget
        data-turnstile-size={size ?? 'measuring'}
        className={`-mx-2 flex w-[calc(100%+1rem)] min-w-0 justify-center min-[374px]:mx-0 min-[374px]:w-full ${size === 'compact' ? 'min-h-[140px]' : 'min-h-[65px]'} ${disabled ? 'pointer-events-none opacity-70' : ''}`}
        aria-busy={state === 'loading' || disabled}
      />
      <p id={`${id}-status`} role="status" aria-live="polite" className={retryable ? 'text-[11px] leading-relaxed text-amber-800' : 'sr-only'}>
        {message}
      </p>
      {retryable && (
        <button type="button" disabled={disabled} onClick={() => setAttempt(value => value + 1)}
          className="inline-flex min-h-11 items-center rounded-full border border-neutral-200 bg-white px-4 text-xs font-semibold text-[#16422C] transition hover:bg-neutral-50 disabled:opacity-50">
          {copy.retry}
        </button>
      )}
    </section>
  );
}
