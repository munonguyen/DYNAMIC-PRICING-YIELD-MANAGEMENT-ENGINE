import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import vi from './locales/vi.json';
import en from './locales/en.json';

export type AppLanguage = 'vi' | 'en';

export const APP_LANGUAGE_STORAGE_KEY = 'arenapulse_lang';

function normalizeLanguage(raw?: string | null): AppLanguage {
  return raw?.toLowerCase().startsWith('en') ? 'en' : 'vi';
}

if (!i18n.isInitialized) {
  void i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      resources: {
        vi: { translation: vi },
        en: { translation: en },
      },
      fallbackLng: 'vi',
      supportedLngs: ['vi', 'en'],
      nonExplicitSupportedLngs: true,
      detection: {
        order: ['localStorage', 'navigator'],
        lookupLocalStorage: APP_LANGUAGE_STORAGE_KEY,
        caches: ['localStorage'],
      },
      interpolation: {
        escapeValue: false,
      },
    });
}

export function getCurrentLanguage(): AppLanguage {
  return normalizeLanguage(i18n.resolvedLanguage || i18n.language);
}

export async function loadDynamicI18nBundle(lang: AppLanguage): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const res = await fetch(`/api/v1/i18n/bundle?lang=${encodeURIComponent(lang)}`);
    if (!res.ok) return;
    const payload = (await res.json()) as { messages?: Record<string, string> };
    if (payload?.messages && Object.keys(payload.messages).length > 0) {
      i18n.addResourceBundle(lang, 'translation', payload.messages, true, true);
    }
  } catch {
    // Fallback gracefully to bundled JSON translations
  }
}

export async function setAppLanguage(lang: AppLanguage): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, lang);
      document.documentElement.lang = lang;
    } catch {
      // ignore storage failure
    }
  }
  await loadDynamicI18nBundle(lang);
  await i18n.changeLanguage(lang);
}

void loadDynamicI18nBundle(getCurrentLanguage());

export default i18n;

