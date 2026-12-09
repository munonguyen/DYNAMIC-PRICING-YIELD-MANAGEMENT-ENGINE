import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Users, RefreshCw } from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { CourtPlayProfile } from '@shared/types/marketplace';
import { courtFormatLabel, formatsForSport } from '@shared/utils/courtDiscovery';
import '@shared/i18n/courtDiscovery';

export function CourtPlayProfileEditor({
  groupId,
  sportCode,
}: {
  groupId: string;
  sportCode: string;
}) {
  const { t, i18n } = useTranslation('courtDiscovery');
  const lang = i18n.resolvedLanguage || i18n.language || 'vi';
  const [profile, setProfile] = useState<CourtPlayProfile | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const options = formatsForSport(sportCode);

  const load = async () => {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const p = await marketplaceApi.getCourtPlayProfile(groupId);
      setProfile(p);
      setSelected(p.formatCodes);
    } catch {
      setError(t('loadFailed'));
      setProfile(null);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    setProfile(null);
    setSelected([]);
    setError('');
    setSaved(false);
    setBusy(true);
    marketplaceApi
      .getCourtPlayProfile(groupId)
      .then((p) => {
        if (active) {
          setProfile(p);
          setSelected(p.formatCodes);
        }
      })
      .catch(() => {
        if (active) setError(t('loadFailed'));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [groupId, t]);

  const save = async () => {
    if (!profile || busy) return;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const p = await marketplaceApi.saveCourtPlayProfile(groupId, selected, profile.version);
      setProfile(p);
      setSelected(p.formatCodes);
      setSaved(true);
    } catch {
      setError(t('saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#DCE7E0] bg-[#F5F9F6] p-4 text-xs" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="inline-flex items-center gap-1.5 font-bold text-[#16422C]">
          <Users className="h-4 w-4 shrink-0" />
          {t('ownerTitle')}
        </h4>
        <span className="rounded-full border border-[#DCE7E0] bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#16422C]">
          {t('sportGroupLabel', { sport: sportCode })}
        </span>
      </div>
      <p className="mt-1.5 leading-relaxed text-neutral-600">{t('ownerHelp')}</p>
      <p className="mt-1 leading-relaxed text-neutral-500">{t('declarationHint')}</p>

      <fieldset disabled={busy || !profile} className="mt-3 grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">{t('formatsTitle')}</legend>
        {options.map((f) => {
          const isChecked = selected.includes(f.code);
          return (
            <label
              key={f.code}
              className={`flex cursor-pointer items-start justify-between gap-2.5 rounded-xl border p-3 transition-colors ${
                isChecked
                  ? 'border-[#16422C] bg-white ring-1 ring-[#16422C]'
                  : 'border-neutral-200 bg-white hover:border-neutral-300'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => {
                    setSaved(false);
                    setSelected((v) =>
                      v.includes(f.code) ? v.filter((c) => c !== f.code) : [...v, f.code]
                    );
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#16422C]"
                />
                <span className="min-w-0">
                  <strong className="block text-[#0F172A]">{courtFormatLabel(f, lang)}</strong>
                  <span className="mt-0.5 block text-[11px] text-neutral-500">
                    {t('sideAndTotal', {
                      side: f.playersPerSide,
                      total: f.simultaneousPlayers,
                    })}
                  </span>
                </span>
              </div>
              {isChecked && (
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#16422C] text-white">
                  <Check className="h-3 w-3" />
                </span>
              )}
            </label>
          );
        })}
      </fieldset>

      {busy && !profile && (
        <p className="mt-3 text-neutral-600" role="status">
          {t('loading')}
        </p>
      )}
      {error && (
        <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p
          className="mt-3 rounded-xl border border-[#16422C]/20 bg-[#E7F7D4]/60 px-3 py-2 font-semibold text-[#16422C]"
          role="status"
        >
          {t('saved')}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy || !profile}
          className="rounded-xl bg-[#16422C] px-4 py-2 font-semibold text-white transition hover:bg-[#0F172A] disabled:opacity-50"
        >
          {t(busy && profile ? 'saving' : 'save')}
        </button>
        <button
          type="button"
          onClick={() => void load()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {t('reload')}
        </button>
        <button
          type="button"
          disabled={busy || !profile || selected.length === 0}
          onClick={() => {
            setSelected([]);
            setSaved(false);
          }}
          className="px-2 py-2 text-neutral-500 underline hover:text-neutral-800 disabled:opacity-40"
        >
          {t('clear')}
        </button>
      </div>
    </section>
  );
}
