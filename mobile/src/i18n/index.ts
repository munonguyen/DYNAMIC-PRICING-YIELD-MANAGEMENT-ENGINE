import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import vi from './locales/vi.json';
import en from './locales/en.json';

export type MobileLanguage = 'vi' | 'en';

export const MOBILE_LANGUAGE_STORAGE_KEY = 'arenapulse_mobile_lang';

function normalizeLanguage(raw?: string | null): MobileLanguage {
  return raw?.toLowerCase().startsWith('en') ? 'en' : 'vi';
}

function detectDeviceLanguage(): MobileLanguage {
  try {
    const locales = Localization.getLocales?.();
    if (locales && locales.length > 0) {
      return normalizeLanguage(locales[0].languageCode);
    }
  } catch {
    // ignore localization read failure in headless environments
  }
  return 'vi';
}

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: {
      vi: { translation: vi },
      en: { translation: en },
    },
    lng: detectDeviceLanguage(),
    fallbackLng: 'vi',
    supportedLngs: ['vi', 'en'],
    interpolation: {
      escapeValue: false,
    },
  });
}

export async function hydrateStoredLanguage(): Promise<MobileLanguage> {
  try {
    const stored = await AsyncStorage.getItem(MOBILE_LANGUAGE_STORAGE_KEY);
    if (stored === 'vi' || stored === 'en') {
      if (getCurrentMobileLanguage() !== stored) {
        await i18n.changeLanguage(stored);
      }
      return stored;
    }
  } catch {
    // ignore storage read failure
  }
  return getCurrentMobileLanguage();
}

export function getCurrentMobileLanguage(): MobileLanguage {
  return normalizeLanguage(i18n.resolvedLanguage || i18n.language);
}

export async function loadDynamicMobileBundle(lang: MobileLanguage, apiBaseUrl: string): Promise<void> {
  try {
    const res = await fetch(`${apiBaseUrl}/i18n/bundle?lang=${encodeURIComponent(lang)}`);
    if (!res.ok) return;
    const payload = (await res.json()) as { messages?: Record<string, string> };
    if (payload?.messages && Object.keys(payload.messages).length > 0) {
      i18n.addResourceBundle(lang, 'translation', payload.messages, true, true);
    }
  } catch {
    // Fallback gracefully to bundled JSON translations
  }
}

export async function setMobileLanguage(lang: MobileLanguage): Promise<void> {
  await i18n.changeLanguage(lang);
  try {
    await AsyncStorage.setItem(MOBILE_LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // ignore storage write failure
  }
}

export default i18n;

