import { useCallback, useEffect, useState } from 'react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { TurnstileConfig } from '@shared/types/authSecurity';

/** Owns async policy, widget tokens and resets; the form only consumes the active policy. */
export function useTurnstileProtection(authenticated: boolean, authTab: 'LOGIN' | 'REGISTER') {
  const [turnstileConfig, setConfig] = useState<TurnstileConfig | null>(null);
  const [turnstileConfigLoading, setLoading] = useState(true);
  const [turnstileConfigError, setError] = useState(false);
  const [policyVersion, setPolicyVersion] = useState(0);
  const [turnstileToken, setToken] = useState<string | null>(null);
  const [turnstileResetKey, setResetKey] = useState(0);
  const handleTurnstileToken = useCallback((token: string | null) => setToken(token), []);
  const refreshTurnstileConfig = useCallback(() => setPolicyVersion(value => value + 1), []);
  const resetTurnstile = useCallback(() => { setToken(null); setResetKey(value => value + 1); }, []);

  useEffect(() => {
    if (authenticated) return;
    let active = true;
    const controller = new AbortController();
    setLoading(true); setError(false); setConfig(null); setToken(null);
    marketplaceApi.turnstileConfig(controller.signal).then(policy => {
      if (active) setConfig(policy);
    }).catch(() => {
      if (active && !controller.signal.aborted) setError(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [authenticated, policyVersion]);

  const registrationProtectionEnabled = turnstileConfig?.registrationEnabled ?? false;
  const turnstileAction: 'login' | 'register' = authTab === 'REGISTER' && registrationProtectionEnabled ? 'register' : 'login';
  const turnstileRequired = authTab === 'REGISTER'
    ? registrationProtectionEnabled || !!turnstileConfig?.enabled : !!turnstileConfig?.enabled;
  const passwordSecurityBlocked = turnstileConfigLoading || turnstileConfigError || !turnstileConfig
    || (turnstileRequired && !turnstileToken);
  return { turnstileConfig, turnstileConfigLoading, turnstileConfigError, turnstileToken,
    turnstileResetKey, handleTurnstileToken, resetTurnstile, refreshTurnstileConfig,
    registrationProtectionEnabled, turnstileAction, turnstileRequired, passwordSecurityBlocked };
}
