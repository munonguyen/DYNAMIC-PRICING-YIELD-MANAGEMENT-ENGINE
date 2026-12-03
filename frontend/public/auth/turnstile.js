(() => {
  'use strict';
  const copy = {
    vi: {
      title: 'Xác minh bảo mật', eyebrow: 'BẢO VỆ TÀI KHOẢN',
      intro: 'Hoàn tất xác minh trong trình duyệt, sau đó quay lại ứng dụng để tiếp tục đăng nhập.',
      loading: 'Đang kết nối xác minh…', ready: 'Vui lòng hoàn tất bước xác minh bên dưới.',
      verifying: 'Đang xác minh kết quả bảo mật…',
      complete: 'Xác minh thành công. Quay lại ứng dụng để tiếp tục đăng nhập.',
      invalid: 'Liên kết xác minh không hợp lệ. Hãy quay lại ứng dụng và bắt đầu đăng nhập mới.',
      unavailable: 'Chưa thể xác minh bảo mật. Vui lòng thử lại hoặc quay lại ứng dụng.',
      disabled: 'Xác minh chưa sẵn sàng. Hãy quay lại ứng dụng và thử đăng nhập lại.',
      expired: 'Phiên xác minh đã hết hạn. Hãy quay lại ứng dụng và bắt đầu đăng nhập mới.',
      retry: 'Thử lại', return: 'Quay lại ứng dụng',
      privacy: 'Mật khẩu chỉ được gửi từ ứng dụng tới ArenaPulse. Trang này không nhận mật khẩu hoặc khóa bí mật.',
      provider: 'Xác minh bằng Cloudflare Turnstile',
    },
    en: {
      title: 'Security verification', eyebrow: 'ACCOUNT PROTECTION',
      intro: 'Complete verification in this browser, then return to the app to continue signing in.',
      loading: 'Connecting to security verification…', ready: 'Please complete the verification below.',
      verifying: 'Checking the security verification…',
      complete: 'Verification complete. Return to the app to continue signing in.',
      invalid: 'This verification link is invalid. Return to the app and start a new sign-in.',
      unavailable: 'Security verification is unavailable. Please retry or return to the app.',
      disabled: 'Verification is not ready. Return to the app and try signing in again.',
      expired: 'This verification session expired. Return to the app and start a new sign-in.',
      retry: 'Try again', return: 'Return to the app',
      privacy: 'Your password is sent only from the app to ArenaPulse. This page receives no password or secret key.',
      provider: 'Security verification · Cloudflare Turnstile',
    },
  };
  let language = (navigator.language || '').toLowerCase().startsWith('en') ? 'en' : 'vi';
  const elements = {
    title: document.getElementById('verification-title'), description: document.getElementById('verification-description'),
    eyebrow: document.getElementById('eyebrow'), status: document.getElementById('verification-status'),
    widget: document.getElementById('turnstile-widget'), retry: document.getElementById('retry-verification'),
    returnLink: document.getElementById('return-to-app'), privacy: document.getElementById('privacy-note'),
    provider: document.getElementById('provider-note'),
  };
  let statusKey = 'loading';
  let generation = 0;
  let widgetId = null;
  let widgetSize = '';
  let scriptPromise = null;
  let busy = false;
  let complete = false;
  let config = null;
  let activeRequest = null;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const rawFragment = location.hash.slice(1);
  const fragment = new URLSearchParams(rawFragment.length <= 4096 ? rawFragment : '');
  const challengeId = fragment.get('challenge');
  const challengeTicket = fragment.get('ticket');
  const validChallenge = location.search === '' && rawFragment.length <= 4096
    && Array.from(fragment.keys()).length === 2
    && fragment.getAll('challenge').length === 1 && uuid.test(challengeId || '')
    && fragment.getAll('ticket').length === 1 && typeof challengeTicket === 'string'
    && challengeTicket.length <= 2048 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(challengeTicket)
    && rawFragment === `challenge=${challengeId}&ticket=${challengeTicket}`;
  // The server authenticates this payload's signature and binds the provider action.
  // Reading it here only selects the widget purpose; it grants no permission.
  let challengeAction = 'login';
  try {
    const payload = challengeTicket.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    const ticket = JSON.parse(atob(payload));
    if (ticket.action !== undefined && !['login', 'register'].includes(ticket.action)) throw new Error();
    challengeAction = ticket.action || 'login';
  } catch { challengeAction = null; }
  // Keep the public challenge ID/ticket in memory, out of copied/referrer URLs.
  // The app's private proof is never placed in this page or its URL.
  try { history.replaceState(null, '', location.pathname); } catch { /* no-op */ }

  function translate() {
    const text = copy[language];
    document.documentElement.lang = language;
    document.title = `ArenaPulse — ${text.title}`;
    elements.title.textContent = text.title;
    elements.description.textContent = text.intro;
    elements.eyebrow.textContent = text.eyebrow;
    elements.status.textContent = text[statusKey];
    elements.retry.textContent = text.retry;
    elements.returnLink.textContent = text.return;
    elements.privacy.textContent = text.privacy;
    elements.provider.textContent = text.provider;
    ['vi', 'en'].forEach(lang => document.getElementById(`language-${lang}`).setAttribute('aria-pressed', String(language === lang)));
  }

  function status(key, state, retry) {
    statusKey = key;
    document.body.dataset.state = state;
    elements.status.textContent = copy[language][key];
    elements.retry.hidden = !retry;
  }

  async function jsonRequest(path, body) {
    const controller = new AbortController();
    activeRequest = controller;
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(path, {
        method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'omit', signal: controller.signal,
        headers: { Accept: 'application/json', 'Accept-Language': language, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, ok: response.ok, payload: !body && response.ok ? await response.json() : null };
    } finally {
      clearTimeout(timer);
      if (activeRequest === controller) activeRequest = null;
    }
  }

  function removeWidget() {
    if (widgetId !== null && window.turnstile) {
      try { window.turnstile.remove(widgetId); } catch { /* cleaned or unavailable widget */ }
    }
    widgetId = null;
    widgetSize = '';
    elements.widget.replaceChildren();
  }

  function loadScript() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (scriptPromise) return scriptPromise;
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      let settled = false;
      let timer;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        script.onload = null;
        script.onerror = null;
        if (error) { script.remove(); scriptPromise = null; reject(new Error('Security script unavailable')); }
        else resolve(window.turnstile);
      };
      timer = setTimeout(() => finish(true), 15000);
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.onload = () => finish(!window.turnstile);
      script.onerror = () => finish(true);
      document.head.appendChild(script);
    });
    return scriptPromise;
  }

  async function submit(token, attempt) {
    if (busy || complete || attempt !== generation) return;
    if (typeof token !== 'string' || token.length === 0 || token.length > 2048) {
      status('unavailable', 'error', true);
      return;
    }
    busy = true;
    status('verifying', 'verifying', false);
    try {
      const response = await jsonRequest('/api/v1/auth/turnstile/native/complete', { challengeId, challengeTicket, turnstileToken: token });
      if (attempt !== generation) return;
      if (response.status !== 204) {
        status(response.status === 404 || response.status === 410 ? 'expired' : 'unavailable', 'error', response.status !== 404 && response.status !== 410);
        return;
      }
      complete = true;
      elements.widget.hidden = true;
      status('complete', 'complete', false);
    } catch {
      if (attempt === generation) status('unavailable', 'error', true);
    } finally {
      busy = false;
      if (!complete && attempt === generation && widgetId !== null && window.turnstile) {
        // A token may have been redeemed even when its HTTP response was lost.
        // A retry always requires a fresh widget token.
        try { window.turnstile.reset(widgetId); } catch { removeWidget(); }
      }
    }
  }

  function renderWidget(attempt) {
    if (busy || complete || attempt !== generation || !config || !window.turnstile) return;
    const size = elements.widget.clientWidth < 300 ? 'compact' : 'flexible';
    removeWidget();
    widgetSize = size;
    try {
      widgetId = window.turnstile.render(elements.widget, {
        sitekey: config.siteKey, action: `${challengeAction}_native`, cData: challengeId,
        size, theme: 'light', language, 'response-field': false, 'refresh-expired': 'manual',
        callback: token => { void submit(token, attempt); },
        'expired-callback': () => { if (!busy && !complete && attempt === generation) status('expired', 'error', true); },
        'timeout-callback': () => { if (!busy && !complete && attempt === generation) status('unavailable', 'error', true); },
        'error-callback': () => { if (!busy && !complete && attempt === generation) status('unavailable', 'error', true); return true; },
      });
      status('ready', 'ready', false);
    } catch {
      removeWidget();
      status('unavailable', 'error', true);
    }
  }

  async function setup() {
    if (busy || complete) return;
    const attempt = ++generation;
    removeWidget();
    status('loading', 'loading', false);
    if (!validChallenge || !challengeAction) { status('invalid', 'error', false); return; }
    try {
      const response = await jsonRequest('/api/v1/auth/turnstile/config');
      if (!response.ok) throw new Error('Configuration unavailable');
      const next = response.payload;
      if (attempt !== generation) return;
      if ((challengeAction === 'register' ? next.registrationEnabled : next.enabled) !== true) { status('disabled', 'error', false); return; }
      if (typeof next.siteKey !== 'string' || !next.siteKey.trim() || next.action !== 'login') throw new Error('Invalid configuration');
      config = next;
      await loadScript();
      if (attempt === generation) renderWidget(attempt);
    } catch {
      if (attempt === generation) status('unavailable', 'error', true);
    }
  }

  elements.retry.addEventListener('click', () => { void setup(); });
  ['vi', 'en'].forEach(lang => document.getElementById(`language-${lang}`).addEventListener('click', () => {
    if (language === lang || busy) return;
    language = lang;
    translate();
    if (config && !complete) renderWidget(generation);
  }));
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      const nextSize = elements.widget.clientWidth < 300 ? 'compact' : 'flexible';
      if (widgetId !== null && nextSize !== widgetSize && !busy && !complete) renderWidget(generation);
    });
    observer.observe(elements.widget);
  }
  window.addEventListener('pagehide', () => { generation++; if (activeRequest) activeRequest.abort(); removeWidget(); });
  window.addEventListener('pageshow', event => { if (event.persisted && !complete) { busy = false; void setup(); } });
  translate();
  void setup();
})();
