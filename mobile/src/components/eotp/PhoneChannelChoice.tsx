import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { mobileApiClient } from '@/services/apiClient';

export type PhoneDeliveryChannel = 'sms' | 'zalo';
export function usePhoneChannels(owner: string | undefined) {
  const [zalo, setZalo] = useState(false);
  useEffect(() => {
    setZalo(false); let cancelled = false;
    if (owner) void mobileApiClient.getPhoneChannels().then(config => {
      if (!cancelled) setZalo(config.enabled === true && Array.isArray(config.channels) && config.channels.includes('zalo'));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [owner]);
  return { zalo };
}
export function usePhoneCooldown() {
  const [last, setLast] = useState(0), [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  return { seconds: Math.max(0, Math.ceil((last + 60_000 - now) / 1000)), start: () => { setLast(Date.now()); setNow(Date.now()); } };
}
export function PhoneChannelChoice({ value, onChange, disabled, zaloAvailable }: {
  value: PhoneDeliveryChannel; onChange: (value: PhoneDeliveryChannel) => void; disabled: boolean; zaloAvailable: boolean;
}) {
  const { i18n } = useTranslation(); const en = i18n.language.startsWith('en');
  return <View style={{ gap: 6 }}>
    <Text style={styles.label}>{en ? 'Receive code via' : 'Nhận mã qua'}</Text>
    <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
      {(['sms', 'zalo'] as const).map(channel => {
        const inactive = disabled || (channel === 'zalo' && !zaloAvailable), selected = value === channel;
        return <Pressable key={channel} accessibilityRole="radio" accessibilityLabel={channel === 'sms' ? 'SMS' : 'Zalo'}
          accessibilityState={{ checked: selected, disabled: inactive }} disabled={inactive} onPress={() => onChange(channel)}
          style={[styles.option, selected && styles.selected, inactive && { opacity: .45 }]}>
          <Text style={[styles.label, selected && { color: 'white' }]}>{channel === 'sms' ? 'SMS' : 'Zalo'}</Text>
        </Pressable>;
      })}
    </View>
    <Text style={styles.hint}>{value === 'zalo' ? (en ? 'Check Zalo linked to this phone number.' : 'Kiểm tra Zalo đăng ký bằng số điện thoại này.')
      : (en ? 'Check your phone’s SMS messages.' : 'Kiểm tra tin nhắn SMS trên điện thoại.')}</Text>
  </View>;
}
const styles = StyleSheet.create({ label: { color: '#16422C', fontSize: 12, fontWeight: '700' },
  hint: { color: '#647067', fontSize: 11, lineHeight: 16 }, option: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#C8D2CB', borderRadius: 12, backgroundColor: 'white' },
  selected: { backgroundColor: '#16422C', borderColor: '#16422C' } });
