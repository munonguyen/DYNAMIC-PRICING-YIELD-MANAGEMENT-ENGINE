import { useEffect, useState } from 'react';
import { marketplaceApi } from '@shared/api/marketplaceApi';

export type PhoneDeliveryChannel = 'sms' | 'zalo';
export function usePhoneChannels(owner: string | null | undefined) {
  const [zalo, setZalo] = useState(false);
  useEffect(() => {
    setZalo(false);
    if (!owner) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const token = marketplaceApi.getAccessToken();
    if (token) void fetch('/api/v1/account/verification/phone-channels', {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', credentials: 'omit', signal: controller.signal,
    }).then(async response => {
      if (!response.ok) return;
      const data = await response.json() as { enabled?: boolean; channels?: string[] };
      if (!controller.signal.aborted) setZalo(data.enabled === true && Array.isArray(data.channels) && data.channels.includes('zalo'));
    }).catch(() => {}).finally(() => clearTimeout(timeout));
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [owner]);
  return { zalo };
}

export function PhoneChannelChoice({ value, onChange, disabled, zaloAvailable, language }: {
  value: PhoneDeliveryChannel; onChange: (value: PhoneDeliveryChannel) => void;
  disabled: boolean; zaloAvailable: boolean; language: string;
}) {
  const en = language.startsWith('en');
  return <fieldset disabled={disabled} className="min-w-0 space-y-1.5">
    <legend className="mb-1.5 text-xs font-medium text-neutral-700">{en ? 'Receive code via' : 'Nhận mã qua'}</legend>
    <div className="flex gap-2" role="radiogroup" aria-label={en ? 'OTP delivery channel' : 'Kênh nhận mã OTP'}>
      {(['sms', 'zalo'] as const).map(channel => <button key={channel} type="button" role="radio"
        aria-checked={value === channel} disabled={disabled || (channel === 'zalo' && !zaloAvailable)}
        onClick={() => onChange(channel)} className={`min-h-10 flex-1 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-45 ${value === channel ? 'border-[#16422C] bg-[#16422C] text-white' : 'border-neutral-200 bg-white text-neutral-700 hover:border-[#16422C]'}`}>
        {channel === 'sms' ? 'SMS' : 'Zalo'}
      </button>)}
    </div>
    <p className="text-[11px] leading-relaxed text-neutral-500">{value === 'zalo'
      ? (en ? 'Check Zalo linked to this phone number. SMS can be requested separately.' : 'Kiểm tra Zalo đăng ký bằng số này. Bạn có thể chọn SMS để yêu cầu mã khác.')
      : (en ? 'Receive the code in your phone’s text messages.' : 'Nhận mã trong tin nhắn SMS trên điện thoại.')}</p>
  </fieldset>;
}
