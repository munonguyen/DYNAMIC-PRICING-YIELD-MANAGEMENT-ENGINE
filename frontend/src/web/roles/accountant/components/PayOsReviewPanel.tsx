import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import { InlineAlertBanner } from '@shared/components/ui/SystemToast';
import { describeSystemError, type DescribedError } from '@shared/utils/systemMessages';
import type { PayOsReviewItem } from '@shared/types/marketplace';

const reasonKeys: Record<string, string> = {
  ACCOUNT_MISMATCH: 'opsExtra.accountant.payOs.reasons.ACCOUNT_MISMATCH',
  CONTENT_MISMATCH: 'opsExtra.accountant.payOs.reasons.CONTENT_MISMATCH',
  AMOUNT_MISMATCH: 'opsExtra.accountant.payOs.reasons.AMOUNT_MISMATCH',
  ADDITIONAL_TRANSFER: 'opsExtra.accountant.payOs.reasons.ADDITIONAL_TRANSFER',
  UNMATCHED_TRANSFER: 'opsExtra.accountant.payOs.reasons.UNMATCHED_TRANSFER',
  AMBIGUOUS_TRANSFER: 'opsExtra.accountant.payOs.reasons.AMBIGUOUS_TRANSFER',
  BOOKING_NOT_AVAILABLE: 'opsExtra.accountant.payOs.reasons.BOOKING_NOT_AVAILABLE',
};

export function PayOsReviewPanel() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en-US' : 'vi-VN';
  const [items, setItems] = useState<PayOsReviewItem[] | null>(null);
  const [error, setError] = useState<DescribedError | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    let inFlight = false;
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const rows = await marketplaceApi.getPayOsReviewQueue(request.signal);
        if (!request.signal.aborted) { setItems(rows); setError(null); }
      } catch (cause) {
        if (!request.signal.aborted) {
          setError(describeSystemError(cause, t('opsExtra.accountant.payOs.loadError')));
        }
      } finally {
        inFlight = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 15_000);
    return () => { request.abort(); window.clearInterval(timer); };
  }, [revision, t]);

  async function closeReview(id: string) {
    setBusy(true);
    setError(null);
    try {
      await marketplaceApi.closePayOsReview(id, note.trim());
      setItems(rows => rows?.filter(row => row.id !== id) ?? null);
      setCurrent(null);
      setNote('');
      setRevision(value => value + 1);
    } catch (cause) {
      setError(describeSystemError(cause, t('opsExtra.accountant.payOs.saveError')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="payos-review-title" className="rounded-3xl border border-neutral-200 bg-white p-5 sm:p-6">
      <h4 id="payos-review-title" className="text-base font-bold text-[#0F172A]">{t('opsExtra.accountant.payOs.title')}</h4>
      <p className="mt-2 text-xs text-neutral-600">{t('opsExtra.accountant.payOs.noteOnly')}</p>
      {error && (
        <InlineAlertBanner
          kind={error.kind}
          title={error.title}
          message={error.message}
          hint={error.hint}
          onDismiss={() => setError(null)}
          className="mt-3"
        />
      )}
      {!items && !error && <p className="mt-2 text-sm text-neutral-600">{t('opsExtra.accountant.payOs.loading')}</p>}
      {items?.length === 0 && !error && <p className="mt-2 text-sm text-neutral-600">{t('opsExtra.accountant.payOs.empty')}</p>}
      {items && items.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="text-xs text-neutral-600">
              <tr>
                <th scope="col">{t('opsExtra.accountant.payOs.colTxn')}</th>
                <th scope="col">{t('opsExtra.accountant.payOs.colAmount')}</th>
                <th scope="col">{t('opsExtra.accountant.payOs.colReason')}</th>
                <th scope="col">{t('opsExtra.accountant.payOs.colAction')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id} className="align-top border-t border-neutral-200">
                  <td className="py-3 pr-3 break-all">
                    <p className="font-mono font-medium">{item.reference}</p>
                    <p className="text-xs text-neutral-600">{item.orderCode}</p>
                    {item.reservationId && <p className="text-xs text-neutral-600">{t('opsExtra.accountant.payOs.orderPrefix')} {item.reservationId}</p>}
                    <p className="text-xs text-neutral-600">{new Date(item.receivedAt).toLocaleString(locale)}</p>
                  </td>
                  <td className="py-3 pr-3 tabular-nums">{formatVnd(item.amount)}</td>
                  <td className="py-3 pr-3">{reasonKeys[item.reason] ? t(reasonKeys[item.reason]) : item.reason}</td>
                  <td className="py-3">
                    {current === item.id ? (
                      <form className="space-y-2" onSubmit={event => { event.preventDefault(); void closeReview(item.id); }}>
                        <label className="block text-xs" htmlFor="payos-review-note">{t('opsExtra.accountant.payOs.noteLabel')}</label>
                        <textarea id="payos-review-note" required maxLength={500} value={note}
                          onChange={event => setNote(event.target.value)} className="w-full rounded-lg border border-neutral-300 p-2" />
                        <button type="submit" disabled={busy || !note.trim()} className="rounded-lg bg-[#16422C] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{t('opsExtra.accountant.payOs.saveAndCloseBtn')}</button>
                        <button type="button" disabled={busy} onClick={() => { setCurrent(null); setNote(''); }}
                          className="ml-2 px-2 py-2 text-xs">{t('opsExtra.accountant.payOs.cancelBtn')}</button>
                      </form>
                    ) : (
                      <button type="button" disabled={busy} onClick={() => { setCurrent(item.id); setNote(''); }}
                        className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold">{t('opsExtra.accountant.payOs.recordResultBtn')}</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
