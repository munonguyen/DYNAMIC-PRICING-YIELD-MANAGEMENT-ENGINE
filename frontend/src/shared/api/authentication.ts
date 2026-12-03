import i18n from '@shared/i18n';
import { ApiRequestError, splitVietnameseFullName } from '@shared/utils/systemMessages';
import type { PendingRegistration } from '@shared/types/authSecurity';

export interface RegistrationInput {
  username: string;
  password: string;
  fullName?: string;
  email?: string;
  phone?: string;
  turnstileToken?: string;
}

export function registrationPayload(input: RegistrationInput) {
  const username = input.username.trim();
  const { firstName, lastName } = splitVietnameseFullName(input.fullName || username);
  return {
    username, password: input.password,
    email: input.email?.trim() || `${username}@arenapulse.vn`,
    firstName: firstName || username,
    lastName: lastName || i18n.t('sharedExtra.api.defaultLastName'),
    ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
    ...(input.turnstileToken ? { turnstileToken: input.turnstileToken } : {}),
  };
}

/** Registration produces a pending identity, never a fabricated authenticated session. */
export async function registerPendingAccount(
  input: RegistrationInput,
  submit: (body: ReturnType<typeof registrationPayload>) => Promise<unknown>
): Promise<PendingRegistration> {
  const value = await submit(registrationPayload(input));
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string'
    || !('status' in value) || value.status !== 'PENDING_VERIFICATION') {
    throw new ApiRequestError(i18n.t('auth.fallbackAuthError'), 502);
  }
  return { id: value.id, status: 'PENDING_VERIFICATION' };
}
