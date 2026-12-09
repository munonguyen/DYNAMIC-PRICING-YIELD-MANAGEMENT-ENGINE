import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

const STORAGE_KEY = 'arenapulse_dyn_tr_en_v2';
const MAX_BATCH_SIZE = 60;
const VIETNAMESE_DIACRITIC_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;

const memoryCache = new Map<string, string>();
let hydrated = false;

function hydrateCache() {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) memoryCache.set(k, v);
    }
  } catch {
    // ignore storage read error
  }
}

function persistCache() {
  if (typeof window === 'undefined') return;
  try {
    const entries = [...memoryCache.entries()].slice(-500);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore quota error
  }
}

function needsViToEnTranslation(text: string): boolean {
  return VIETNAMESE_DIACRITIC_RE.test(text);
}

export async function translateBatchToEn(texts: string[]): Promise<Record<string, string>> {
  hydrateCache();
  const missing = [
    ...new Set(
      texts
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && needsViToEnTranslation(t) && !memoryCache.has(t))
    ),
  ];

  if (missing.length > 0) {
    for (let offset = 0; offset < missing.length; offset += MAX_BATCH_SIZE) {
      const slice = missing.slice(offset, offset + MAX_BATCH_SIZE);
      try {
        const res = await fetch('/api/v1/i18n/translate-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texts: slice, sourceLang: 'vi', targetLang: 'en' }),
        });
        if (res.ok) {
          const data = (await res.json()) as { translations?: Record<string, string> };
          if (data.translations) {
            for (const [k, v] of Object.entries(data.translations)) {
              if (typeof v === 'string' && v.trim()) memoryCache.set(k, v);
            }
            persistCache();
          }
        }
      } catch {
        // Offline fallback keeps original text
      }
    }
  }

  const out: Record<string, string> = {};
  for (const item of texts) {
    const key = item.trim();
    const val = memoryCache.get(key);
    if (val) out[key] = val;
  }
  return out;
}

/**
 * Automatically translates runtime dynamic Vietnamese strings (new court descriptions,
 * amenities, reviews, community posts, announcements, live DB notifications) to English
 * when active language is 'en', backed by /api/v1/i18n/translate-batch and localStorage cache.
 */
export function useDynamicTranslatedLookup(texts: Array<string | null | undefined>): (raw: string) => string {
  const { i18n } = useTranslation();
  const isEnglish = (i18n.resolvedLanguage || i18n.language || 'vi').toLowerCase().startsWith('en');
  const [resolvedMap, setResolvedMap] = useState<Record<string, string>>({});

  const signature = useMemo(() => {
    if (!isEnglish) return '';
    const unique = [
      ...new Set(
        texts
          .map((t) => t?.trim() ?? '')
          .filter((t) => t.length > 0 && needsViToEnTranslation(t))
      ),
    ];
    return unique.slice(0, 180).join('\n');
  }, [isEnglish, texts]);

  useEffect(() => {
    if (!isEnglish || !signature) return;
    let active = true;
    const list = signature.split('\n').filter(Boolean);
    void translateBatchToEn(list).then((map) => {
      if (active && Object.keys(map).length > 0) {
        setResolvedMap((prev) => ({ ...prev, ...map }));
      }
    });
    return () => {
      active = false;
    };
  }, [isEnglish, signature]);

  return useMemo(() => {
    if (!isEnglish) return (raw: string) => raw;
    return (raw: string) => {
      const key = raw?.trim();
      if (!key) return raw;
      return resolvedMap[key] ?? memoryCache.get(key) ?? raw;
    };
  }, [isEnglish, resolvedMap]);
}
