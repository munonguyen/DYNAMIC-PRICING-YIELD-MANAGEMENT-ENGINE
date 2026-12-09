import { useEffect, useState, type FormEvent } from 'react';
import { Archive, Loader2, RefreshCw, X } from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import {
  complaintError,
  complaintInput,
  ComplaintNotice,
  complaintPrimary,
  complaintSecondary,
  useComplaintLocale,
} from './ComplaintPrimitives';

/** Earlier settlement holds remain actionable without bypassing the customer complaint review flow. */
export function LegacySettlementDisputePanel() {
  const { tr, date } = useComplaintLocale();
  const [rows, setRows] = useState<
    Awaited<ReturnType<typeof marketplaceApi.pendingSettlementDisputes>>
  >([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    marketplaceApi
      .pendingSettlementDisputes()
      .then((result) => {
        if (active) setRows(result);
      })
      .catch((cause) => {
        if (active) setError(complaintError(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy) return;
    const note = String(new FormData(event.currentTarget).get('resolution')).trim();
    if (note.length < 10) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await marketplaceApi.releaseDispute(selected, note);
      setRows((items) => items.filter((item) => item.reservationId !== selected));
      setSelected(null);
      setNotice(
        tr(
          'Đã lưu kết luận và giải phóng khoản giữ quyết toán.',
          'Resolution recorded and settlement hold released.',
        ),
      );
    } catch (cause) {
      setError(complaintError(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 space-y-4 rounded-2xl border border-slate-200 bg-[#FAFBF8] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Archive className="h-4 w-4 text-slate-500" />
            {tr('Khoản giữ đối soát trước đây', 'Earlier settlement holds')}
          </h4>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-500">
            {tr(
              'Xử lý các yêu cầu đối soát được tạo trước luồng hồ sơ khiếu nại. Hồ sơ mới được kiểm tra tại Trung tâm khiếu nại.',
              'Resolve reconciliation requests from the earlier workflow. New customer cases are handled in the Complaint review desk.',
            )}
          </p>
        </div>
        <button
          type="button"
          disabled={loading || busy}
          onClick={() => setRevision((value) => value + 1)}
          className={complaintSecondary}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          {tr('Tải lại', 'Reload')}
        </button>
      </div>
      {error && <ComplaintNotice>{error}</ComplaintNotice>}
      {notice && <ComplaintNotice success>{notice}</ComplaintNotice>}
      {loading ? (
        <p role="status" className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          {tr('Đang tải yêu cầu…', 'Loading requests…')}
        </p>
      ) : !rows.length ? (
        <p className="text-xs text-slate-500">
          {error
            ? tr(
                'Chưa tải được yêu cầu. Vui lòng thử lại.',
                'Requests could not be loaded. Please try again.',
              )
            : tr('Không có yêu cầu cũ đang chờ xử lý.', 'No earlier holds are awaiting review.')}
        </p>
      ) : (
        rows.map((row) => (
          <div
            key={row.reservationId}
            className="rounded-xl border border-slate-200 bg-white p-3.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-all font-mono text-[11px] font-semibold text-slate-700">
                  {row.reservationId}
                </p>
                <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-600">
                  {row.reason}
                </p>
                <p className="mt-2 text-[10px] text-slate-400">{date(row.openedAt)}</p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setSelected(row.reservationId)}
                className={complaintSecondary}
              >
                {tr('Ghi kết luận', 'Record resolution')}
              </button>
            </div>
            {selected === row.reservationId && (
              <form
                onSubmit={(event) => void submit(event)}
                className="mt-4 space-y-3 border-t border-slate-100 pt-4"
              >
                <label className="block text-xs font-semibold text-slate-700">
                  {tr('Kết luận sau đối soát', 'Reconciliation conclusion')}
                  <textarea
                    name="resolution"
                    required
                    minLength={10}
                    maxLength={1000}
                    rows={3}
                    disabled={busy}
                    className={`${complaintInput} mt-1.5`}
                    placeholder={tr(
                      'Ghi rõ chứng cứ đã kiểm tra và lý do giải phóng khoản giữ…',
                      'Record evidence reviewed and the reason for releasing the hold…',
                    )}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" disabled={busy} className={complaintPrimary}>
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    {tr('Lưu & giải phóng khoản giữ', 'Save & release hold')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setSelected(null)}
                    className={complaintSecondary}
                  >
                    <X className="h-4 w-4" />
                    {tr('Đóng', 'Close')}
                  </button>
                </div>
              </form>
            )}
          </div>
        ))
      )}
    </section>
  );
}
