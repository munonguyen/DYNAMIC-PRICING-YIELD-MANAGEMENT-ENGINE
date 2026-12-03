import type { NativeTurnstileProof } from './turnstileChallenge';

interface ProtectionDependencies {
  required: (error: unknown) => boolean;
  solve: (action: 'login' | 'register', username: string) => Promise<NativeTurnstileProof>;
}

/** The server selects the gate. Retry at most once; private proofs never leave memory. */
export async function withAuthenticationProof<T>(
  action: 'login' | 'register', username: string,
  submit: (proof?: NativeTurnstileProof) => Promise<T>, deps: ProtectionDependencies
): Promise<T> {
  try { return await submit(); }
  catch (error) {
    if (!deps.required(error)) throw error;
    return submit(await deps.solve(action, username));
  }
}

export interface PendingRegistration {
  id: string;
  status: 'PENDING_VERIFICATION';
}

export function isPendingRegistration(value: unknown): value is PendingRegistration {
  return !!value && typeof value === 'object' && 'id' in value && typeof value.id === 'string'
    && 'status' in value && value.status === 'PENDING_VERIFICATION';
}
