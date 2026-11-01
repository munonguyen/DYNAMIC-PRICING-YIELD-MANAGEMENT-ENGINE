import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

const STORAGE_KEY = 'arenapulse_dyn_tr_en_v1';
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
    const entries = [...memoryCache.entries()].slice(-300);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore quota error
  }
}

export async function translateBatchToEn(texts: string[]): Promise<Record<string, string>> {
  hydrateCache();
  const missing = [...new Set(texts.map((t) => t.trim()).filter((t) => t.length > 0 && !memoryCache.has(t)))];
  if (missing.length === 0) {
    const hits: Record<string, string> = {};
    for (const item of texts) {
      const hit = memoryCache.get(item.trim());
      if (hit) hits[item.trim()] = hit;
    }
    return hits;
  }
  try {
    const res = await fetch('/api/v1/i18n/translate-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts: missing.slice(0, 60), sourceLang: 'vi', targetLang: 'en' }),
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
  const out: Record<string, string> = {};
  for (const item of texts) {
    const key = item.trim();
    const val = memoryCache.get(key);
    if (val) out[key] = val;
  }
  return out;
}

/**
 * Automatically translates any runtime dynamic strings (e.g. newly published announcements
 * or live DB messages) to English when active language is 'en', backed by Redis/server batch API.
 */
export function useDynamicTranslatedLookup(texts: string[]): (raw: string) => string {
  const { i18n } = useTranslation();
  const isEnglish = (i18n.resolvedLanguage || i18n.language || 'vi').toLowerCase().startsWith('en');
  const [resolvedMap, setResolvedMap] = useState<Record<string, string>>({});

  const signature = useMemo(
    () =>
      isEnglish
        ? [...new Set(texts.map((t) => t?.trim()).filter(Boolean))].slice(0, 60).join('\n')
        : '',
    [isEnglish, texts]
  );

  useEffect(() => {
    if (!isEnglish || !signature) return;
    let active = true;
    const list = signature.split('\n').filter(Boolean);
    void translateBatchToEn(list).then((map) => {
      if (active) setResolvedMap((prev) => ({ ...prev, ...map }));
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

