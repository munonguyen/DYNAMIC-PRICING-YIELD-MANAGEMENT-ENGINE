/** Public login protection policy. Turnstile's secret is never exposed to clients. */
export interface TurnstileConfig {
  enabled: boolean;
  siteKey: string | null;
  action: 'login';
  registrationEnabled: boolean;
}

export interface PendingRegistration {
  id: string;
  status: 'PENDING_VERIFICATION';
}
