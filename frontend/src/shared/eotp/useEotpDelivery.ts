import { useEffect, useState } from 'react';
import { marketplaceApi } from '@shared/api/marketplaceApi';

const messages: Record<string, [string, string]> = {
  starting: ['Đang chuẩn bị gửi SMS.', 'Preparing the SMS request.'],
  queued: ['SMS đang chờ gửi. Bạn có thể nhập mã ngay khi nhận được.', 'SMS is queued. Enter the code when it arrives.'],
  sending: ['SMS đang được chuyển tới nhà mạng.', 'SMS is being submitted to the carrier.'],
  sent: ['Nhà mạng đã tiếp nhận SMS. Hãy kiểm tra tin nhắn.', 'The carrier accepted the SMS. Please check your messages.'],
  failed: ['Không gửi được SMS. Hãy chờ rồi yêu cầu mã mới.', 'SMS could not be sent. Please wait before requesting a new code.'],
  expired: ['Mã đã hết hạn. Hãy yêu cầu mã mới.', 'The code expired. Request a new code.'],
};
const zaloMessages: Record<string, [string, string]> = {
  starting: ['Đang chuẩn bị gửi mã qua Zalo.', 'Preparing the Zalo request.'],
  queued: ['Mã Zalo đang chờ gửi. Bạn có thể nhập mã ngay khi nhận được.', 'Zalo code is queued. Enter the code when it arrives.'],
  sending: ['Đang gửi mã qua Zalo.', 'Sending the code through Zalo.'],
  sent: ['Mã đã được gửi qua Zalo. Hãy kiểm tra Zalo của số điện thoại này.', 'The code was sent through Zalo. Check Zalo for this phone number.'],
  failed: ['Không gửi được mã qua Zalo. Hãy chờ rồi chọn SMS hoặc thử lại Zalo.', 'Zalo could not be sent. Please wait, then choose SMS or retry Zalo.'],
  expired: messages.expired,
};

/** Poll delivery only. Never interpret sent/queued as verified or auto-retry a send. */
export function useEotpDelivery(challengeId: string | undefined, language: string) {
  const [status, setStatus] = useState('');
  useEffect(() => {
    setStatus('');
    if (!challengeId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const deadline = Date.now() + 300_000;
    async function poll() {
      const timeout = setTimeout(() => controller.abort(), 10_000);
      try {
        const token = marketplaceApi.getAccessToken();
        if (!token) return;
        const res = await fetch(`/api/v1/account/verification/${encodeURIComponent(challengeId!)}/delivery`, {
          headers: { Authorization: `Bearer ${token}`, 'Accept-Language': language },
          cache: 'no-store', credentials: 'omit', signal: controller.signal,
        });
        if (!res.ok) return; // Old backend or temporary outage: do not claim delivery failed.
        const data = await res.json() as { provider?: string; status?: string; channel?: string };
        if (cancelled || data.provider !== 'EOTP' || typeof data.status !== 'string') return;
        setStatus((data.channel === 'zalo' ? 'zalo:' : '') + data.status);
        if (['starting', 'queued', 'sending'].includes(data.status) && Date.now() < deadline)
          timer = setTimeout(() => void poll(), 2000);
      } catch { /* Unmount/network errors cannot establish or revoke verification. */ }
      finally { clearTimeout(timeout); }
    }
    void poll();
    return () => { cancelled = true; controller.abort(); if (timer) clearTimeout(timer); };
  }, [challengeId, language]);
  const isZalo = status.startsWith('zalo:');
  const key = isZalo ? status.slice(5) : status;
  const message = (isZalo ? zaloMessages : messages)[key]?.[language.startsWith('en') ? 1 : 0] ?? '';
  return { status: key, message };
}
