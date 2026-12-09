import { marketplaceApi } from '@shared/api/marketplaceApi';
import i18n from '@shared/i18n';
import type { AccountProfile, AccountVerificationChallenge, VerifiedCheckoutContact } from '@shared/types/marketplace';
import { parseApiError } from '@shared/utils/systemMessages';
import type { PhoneDeliveryChannel } from './PhoneChannelChoice';

/** Provider may complete synchronous SMS delivery in 35+ seconds. No automatic send retry. */
async function post<T>(path: string, body: object): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 50_000);
  const token = marketplaceApi.getAccessToken();
  try {
    const response = await fetch(`/api/v1${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept-Language': i18n.language,
        ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal,
    });
    if (!response.ok) {
      throw await parseApiError(response);
    }
    return await response.json() as T;
  } catch (error) {
    if (controller.signal.aborted) throw new Error(i18n.t('notices.timeout'));
    throw error;
  } finally { clearTimeout(timer); }
}
export const phoneApi = {
  requestProfile: (targetValue: string, deliveryChannel: PhoneDeliveryChannel = 'sms') => post<AccountVerificationChallenge>('/account/verification/request', { channel: 'PHONE', targetValue, deliveryChannel }),
  verifyProfile: (challengeId: string, otpCode: string) => post<AccountProfile>('/account/verification/verify', { challengeId, otpCode }),
  requestCheckout: (reservationId: string, targetValue: string, phoneCountry: string, deliveryChannel: PhoneDeliveryChannel = 'sms') =>
    post<AccountVerificationChallenge>(`/bookings/${encodeURIComponent(reservationId)}/contact-verification/request`, { channel: 'PHONE', targetValue, phoneCountry, deliveryChannel }),
  verifyCheckout: (reservationId: string, challengeId: string, otpCode: string) =>
    post<VerifiedCheckoutContact>(`/bookings/${encodeURIComponent(reservationId)}/contact-verification/verify`, { challengeId, otpCode }),
};
