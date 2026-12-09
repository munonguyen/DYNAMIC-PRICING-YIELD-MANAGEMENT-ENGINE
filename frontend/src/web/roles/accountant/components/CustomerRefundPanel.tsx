import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { fetchCustomerRefundsPage } from '@shared/api/paginationApi';
import { usePaginatedQuery } from '@shared/hooks/usePaginatedQuery';
import { PaginationBar } from '@shared/components/ui/PaginationBar';
import type { BankRefundReceipt, RecordBankRefund, RefundObligation } from '@shared/types/refunds';
import {
  ArrowDownLeft,
  ArrowRight,
  CircleCheck,
  FileClock,
  History,
  Inbox,
  Loader2,
  LockKeyhole,
  Paperclip,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { InlineAlertBanner } from '@shared/components/ui/SystemToast';
import { ApiRequestError } from '@shared/utils/systemMessages';
import {
  complaintError,
  complaintInput,
  complaintPrimary,
  complaintSecondary,
  CopyIdButton,
  QUICK_BANK_CODES,
} from '@shared/components/complaints/ComplaintPrimitives';

const copy = {
  vi: {
    title: 'Hoàn tiền khách hàng',
    intro:
      'Ghi nhận khoản đã chuyển trả qua ngân hàng sau khi đối soát đúng người nhận, số tiền và chứng từ. Thao tác này không gửi lệnh chuyển tiền.',
    all: 'Hiện cả khoản đã hoàn',
    reload: 'Tải lại',
    empty: 'Không có khoản hoàn trong trang này.',
    due: 'Còn phải hoàn',
    paid: 'Đã ghi nhận hoàn',
    open: 'Đối soát',
    history: 'Chứng từ',
    amount: 'Số tiền đã chuyển (VND)',
    bankCode: 'Mã ngân hàng',
    transferReference: 'Mã giao dịch ngân hàng',
    recipientAccount: 'Tài khoản nhận',
    recipientName: 'Tên người nhận',
    evidenceReference: 'Mã hồ sơ chứng từ',
    evidenceSha256: 'Chứng từ gốc dùng đối chiếu',
    transferredAt: 'Thời điểm đã chuyển',
    reconciliationNote: 'Ghi chú đối soát',
    retain:
      'Lưu bản gốc trong kho hồ sơ theo mã chứng từ. Chọn tệp để tạo mã đối chiếu; tệp này không được tải lên.',
    submit: 'Ghi nhận khoản hoàn đã đối soát',
    saving: 'Đang ghi nhận…',
    saved: 'Đã ghi nhận khoản hoàn và cập nhật sổ.',
    previous: 'Trang trước',
    next: 'Trang sau',
    page: 'Trang',
    cancel: 'Đóng',
    noReceipts: 'Chưa có chứng từ đã ghi nhận.',
  },
  en: {
    title: 'Customer refunds',
    intro:
      'Record a completed bank refund after reconciling the recipient, amount and evidence. This action does not send a bank transfer.',
    all: 'Include completed refunds',
    reload: 'Reload',
    empty: 'No refunds on this page.',
    due: 'Remaining refund',
    paid: 'Recorded refunds',
    open: 'Reconcile',
    history: 'Receipts',
    amount: 'Amount transferred (VND)',
    bankCode: 'Bank code',
    transferReference: 'Bank transaction reference',
    recipientAccount: 'Recipient account',
    recipientName: 'Recipient name',
    evidenceReference: 'Evidence archive reference',
    evidenceSha256: 'Original evidence for comparison',
    transferredAt: 'Transfer time',
    reconciliationNote: 'Reconciliation note',
    retain:
      'Retain the original in your evidence archive under this reference. Choose the file to calculate its comparison code; the file is not uploaded.',
    submit: 'Record reconciled bank refund',
    saving: 'Recording…',
    saved: 'Refund recorded and ledger updated.',
    previous: 'Previous',
    next: 'Next',
    page: 'Page',
    cancel: 'Close',
    noReceipts: 'No recorded receipts yet.',
  },
};

export function CustomerRefundPanel() {
  const { i18n } = useTranslation();
  const vi = i18n.language.startsWith('vi');
  const text = copy[vi ? 'vi' : 'en'];
  const [selected, setSelected] = useState<RefundObligation | null>(null);
  const [receipts, setReceipts] = useState<BankRefundReceipt[] | null>(null);
  const [all, setAll] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionErrorStatus, setActionErrorStatus] = useState<number | undefined>(undefined);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [digest, setDigest] = useState('');
  const [evidenceFileName, setEvidenceFileName] = useState('');
  const [bankCodeInput, setBankCodeInput] = useState('');
  const [hashing, setHashing] = useState(false);
  const hashGeneration = useRef(0);
  const formRef = useRef<HTMLFormElement | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(
    () => () => {
      hashGeneration.current += 1;
    },
    [selected?.id],
  );
  const money = (amount: number) =>
    new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'VND' }).format(amount);

  const refundsQuery = usePaginatedQuery<RefundObligation, { pendingOnly: boolean; q: string }>({
    filters: { pendingOnly: !all, q: debouncedSearch },
    initialSize: 20,
    keepPreviousData: false,
    fetcher: ({ page, size, filters, signal }) =>
      fetchCustomerRefundsPage({
        page,
        size,
        pendingOnly: filters.pendingOnly,
        q: filters.q || undefined,
        signal,
      }),
  });

  const rows = refundsQuery.items;
  const loading = refundsQuery.isFetching;
  const loadError = refundsQuery.error ? complaintError(refundsQuery.error) : '';
  const loadErrorStatus =
    refundsQuery.error instanceof ApiRequestError ? refundsQuery.error.status : undefined;
  const error = actionError || loadError;
  const errorStatus = actionError ? actionErrorStatus : loadErrorStatus;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy) return;
    const isVi = i18n.language.startsWith('vi');
    if (!digest) {
      setActionError(
        isVi
          ? 'Vui lòng chọn tệp chứng từ gốc để tạo mã SHA-256 đối chiếu trước khi ghi nhận.'
          : 'Please choose the original evidence file to compute its SHA-256 digest before recording.',
      );
      return;
    }
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get('amount'));
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > selected.remainingAmount) {
      setActionError(
        isVi
          ? `Số tiền hoàn phải là số nguyên từ 1 đến ${money(selected.remainingAmount)}.`
          : `Refund amount must be a whole number between 1 and ${money(selected.remainingAmount)}.`,
      );
      return;
    }
    const transferredAt = new Date(String(form.get('transferredAt')));
    if (Number.isNaN(transferredAt.valueOf())) {
      setActionError(
        isVi
          ? 'Chọn thời điểm chuyển khoản hợp lệ.'
          : 'Choose a valid transfer time.',
      );
      return;
    }
    const bankCode = String(form.get('bankCode') ?? '').trim().toUpperCase();
    const transferReference = String(form.get('transferReference') ?? '').trim();
    const recipientAccount = String(form.get('recipientAccount') ?? '').trim();
    const recipientName = String(form.get('recipientName') ?? '').trim();
    const evidenceReference = String(form.get('evidenceReference') ?? '').trim();
    const reconciliationNote = String(form.get('reconciliationNote') ?? '').trim();
    if (
      !bankCode ||
      !transferReference ||
      !recipientAccount ||
      !recipientName ||
      !evidenceReference ||
      !reconciliationNote
    ) {
      setActionError(
        isVi
          ? 'Vui lòng nhập đầy đủ thông tin chuyển khoản, người nhận và mã hồ sơ chứng từ.'
          : 'Please complete all transfer, recipient, and evidence archive fields.',
      );
      return;
    }
    const body: RecordBankRefund = {
      amount,
      bankCode,
      transferReference,
      recipientAccount,
      recipientName,
      evidenceReference,
      evidenceSha256: digest,
      transferredAt: transferredAt.toISOString(),
      reconciliationNote,
    };
    setBusy(true);
    setActionError('');
    setActionErrorStatus(undefined);
    setNotice('');
    try {
      const fullySettled = amount >= selected.remainingAmount;
      await marketplaceApi.recordCustomerBankRefund(selected.id, body);
      setSelected(null);
      setDigest('');
      setEvidenceFileName('');
      setBankCodeInput('');
      setHashing(false);
      setNotice(text.saved);
      if (!all && fullySettled) {
        refundsQuery.handleRowsRemoved(1);
      } else {
        refundsQuery.refresh();
      }
    } catch (cause) {
      setActionError(complaintError(cause));
      setActionErrorStatus(cause instanceof ApiRequestError ? cause.status : undefined);
    } finally {
      setBusy(false);
    }
  }

  async function showReceipts(row: RefundObligation) {
    setActionError('');
    setActionErrorStatus(undefined);
    try {
      setReceipts(await marketplaceApi.fetchCustomerRefundReceipts(row.id));
    } catch (cause) {
      setActionError(complaintError(cause));
      setActionErrorStatus(cause instanceof ApiRequestError ? cause.status : undefined);
    }
  }

  const visibleRows = rows;
  return (
    <section
      id="customer-refunds"
      className="min-w-0 scroll-mt-24 overflow-hidden rounded-[28px] border border-[#D6E3D9] bg-white shadow-sm"
    >
      <div className="border-b border-slate-100 p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#D7E6DA] bg-[#EEF5EE] text-[#174C36]">
            <ArrowDownLeft className="h-6 w-6" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#65806C]">
              {vi ? 'ĐỐI SOÁT NGÂN HÀNG' : 'BANK RECONCILIATION'}
            </p>
            <h3 className="mt-1 text-xl font-bold tracking-tight text-[#153C2A]">{text.title}</h3>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-500">
              {vi
                ? 'Theo dõi nghĩa vụ hoàn tiền và ghi nhận từng khoản đã chuyển cho khách.'
                : 'Track refund obligations and record each completed customer transfer.'}
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            [
              FileClock,
              vi ? 'Còn phải hoàn · trong trang' : 'Outstanding · this page',
              money(rows.reduce((sum, r) => sum + r.remainingAmount, 0)),
            ],
            [
              CircleCheck,
              vi ? 'Đã ghi nhận · trong trang' : 'Recorded · this page',
              money(rows.reduce((sum, r) => sum + r.recordedAmount, 0)),
            ],
            [
              History,
              vi ? 'Tổng hồ sơ khớp bộ lọc' : 'Total matching obligations',
              String(refundsQuery.totalElements),
            ],
          ].map(([Icon, label, value]) => {
            const Glyph = Icon as typeof FileClock;
            return (
              <div
                key={String(label)}
                className="flex min-w-0 items-center gap-3 rounded-2xl border border-slate-100 bg-[#F8FAF7] p-3.5"
              >
                <Glyph className="h-5 w-5 shrink-0 text-[#65806C]" />
                <div className="min-w-0">
                  <p className="text-[10px] text-slate-500">{String(label)}</p>
                  <p className="mt-1 break-words text-lg font-bold tabular-nums tracking-tight text-[#174C36]">
                    {loading || Boolean(error) ? '—' : String(value)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex items-start gap-2.5 rounded-xl border border-[#E7E8DE] bg-[#FAFAF3] p-3 text-[11px] leading-relaxed text-[#686C53]">
          <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{text.intro}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-slate-600 font-medium">
              <input
                type="checkbox"
                checked={all}
                disabled={busy}
                className="h-4 w-4 accent-[#174C36]"
                onChange={(e) => {
                  setAll(e.target.checked);
                }}
              />
              {text.all}
            </label>
            <div className="relative w-full sm:w-auto">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label={vi ? 'Tìm mã đơn hoặc mã hoàn tiền' : 'Search reservation or refund ID'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={vi ? 'Tìm mã đơn / mã hoàn tiền…' : 'Search reservation or refund ID…'}
                className="min-h-10 w-full sm:w-56 rounded-xl border border-slate-200 bg-[#F8FAF7] pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#174C36] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => refundsQuery.refresh()}
            className={complaintSecondary}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            {text.reload}
          </button>
        </div>
        {error && (
          <div className="space-y-2">
            <InlineAlertBanner
              kind="error"
              httpStatus={errorStatus}
              message={error}
              onDismiss={() => {
                setActionError('');
                setActionErrorStatus(undefined);
              }}
            />
            {errorStatus === 404 && (
              <p
                role="status"
                className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900"
              >
                {vi
                  ? 'Chức năng quản lý hoàn tiền khách hàng hiện tạm chưa khả dụng trên máy chủ này. Vui lòng thử lại sau hoặc liên hệ bộ phận hỗ trợ nếu sự cố tiếp diễn.'
                  : 'Customer refund management is temporarily unavailable on this server. Please try again later or contact support if the issue persists.'}
              </p>
            )}
          </div>
        )}
        {notice && (
          <InlineAlertBanner kind="success" message={notice} onDismiss={() => setNotice('')} />
        )}
        <div className="space-y-3">
          {loading && (
            <p
              role="status"
              className="flex items-center justify-center gap-2 py-6 text-sm text-slate-500"
            >
              <Loader2 className="h-4 w-4 animate-spin" />
              {vi ? 'Đang tải khoản hoàn…' : 'Loading refunds…'}
            </p>
          )}
          {!loading &&
            visibleRows.map((row) => {
              const total = Math.max(row.amount, row.recordedAmount + row.remainingAmount);
              const pct = total > 0 ? Math.min(100, Math.round((row.recordedAmount / total) * 100)) : 0;
              const isSelected = selected?.id === row.id;
              const statusPill =
                row.remainingAmount === 0 || row.status === 'REFUNDED'
                  ? { label: vi ? 'Đã ghi nhận hoàn đủ' : 'Fully recorded', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800' }
                  : row.recordedAmount > 0
                    ? { label: vi ? 'Đã ghi nhận một phần' : 'Partially recorded', cls: 'border-amber-200 bg-amber-50 text-amber-900' }
                    : { label: vi ? 'Chờ đối soát' : 'Pending reconciliation', cls: 'border-sky-200 bg-sky-50 text-sky-800' };

              return (
                <div
                  key={row.id}
                  className={`flex flex-col gap-3 rounded-2xl border p-4 text-sm transition sm:flex-row sm:items-center sm:justify-between ${
                    isSelected
                      ? 'border-[#174C36] bg-[#F4F9F4] ring-1 ring-[#174C36]/25'
                      : 'border-slate-200 bg-white hover:border-[#A8C3B1]'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${statusPill.cls}`}
                      >
                        {statusPill.label}
                      </span>
                      <CopyIdButton
                        value={row.reservationId}
                        label={`${vi ? 'Đơn' : 'Res'}: ${row.reservationId.slice(0, 8).toUpperCase()}`}
                      />
                      <span className="text-[11px] text-slate-400">
                        {new Date(row.createdAt).toLocaleDateString(vi ? 'vi-VN' : 'en-GB')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                      <div>
                        <span className="text-[11px] text-slate-500">{text.due}: </span>
                        <strong className="text-lg font-bold tracking-tight tabular-nums text-[#174C36]">
                          {money(row.remainingAmount)}
                        </strong>
                      </div>
                      <span className="text-xs tabular-nums text-slate-500">
                        {text.paid}: <strong>{money(row.recordedAmount)}</strong> / {money(total)}
                      </span>
                    </div>

                    <div className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-[#174C36] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      className={complaintSecondary}
                      onClick={() => void showReceipts(row)}
                    >
                      <History className="h-4 w-4" />
                      {text.history}
                    </button>
                    {row.remainingAmount > 0 && row.status !== 'REFUNDED' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (selected?.id !== row.id) {
                            hashGeneration.current += 1;
                            setSelected(row);
                            setDigest('');
                            setEvidenceFileName('');
                            setBankCodeInput('');
                            setHashing(false);
                            setNotice('');
                            setActionError('');
                          }
                          window.requestAnimationFrame(() =>
                            formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
                          );
                        }}
                        className={complaintPrimary}
                      >
                        {text.open}
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          {!loading && !visibleRows.length && (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
              <Inbox className="mx-auto h-8 w-8 text-[#A3B5A6]" />
              <p className="mt-3 text-sm text-slate-500">
                {error
                  ? vi
                    ? 'Không tải được danh sách nghĩa vụ hoàn tiền. Hãy thử tải lại.'
                    : 'Unable to load refund obligations. Please reload.'
                  : text.empty}
              </p>
            </div>
          )}
        </div>
        <PaginationBar
          className="mt-4"
          page={refundsQuery.page}
          size={refundsQuery.size}
          totalElements={refundsQuery.totalElements}
          totalPages={refundsQuery.totalPages}
          itemCount={rows.length}
          hasNext={refundsQuery.hasNext}
          hasPrevious={refundsQuery.hasPrevious}
          loading={loading}
          disabled={busy}
          error={loadError || null}
          onRetry={refundsQuery.refresh}
          onPageChange={refundsQuery.setPage}
          onSizeChange={refundsQuery.setSize}
          itemLabel={vi ? 'khoản hoàn' : 'refunds'}
          emptyLabel={text.empty}
        />
        {receipts && (
          <div className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-[#F8FAF7] p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-[#174C36]">
                {vi ? 'Lịch sử chứng từ đã ghi nhận' : 'Recorded bank refund receipts'} ({receipts.length})
              </h4>
              <button
                type="button"
                onClick={() => setReceipts(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" />
                {text.cancel}
              </button>
            </div>
            {!receipts.length && <p className="text-slate-500">{text.noReceipts}</p>}
            <div className="space-y-2">
              {receipts.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-extrabold tabular-nums text-[#174C36]">
                      {money(r.amount)}
                    </span>
                    <span className="rounded-full bg-[#EDF5EF] px-2.5 py-0.5 text-[10.5px] font-bold text-[#174C36]">
                      {r.bankCode} · {r.transferReference}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {r.recipientName} ({r.recipientAccount}) · {vi ? 'HS' : 'Ref'}:{' '}
                    <span className="font-mono">{r.evidenceReference}</span>
                  </p>
                  {r.reconciliationNote && (
                    <p className="text-[11px] text-slate-500">{r.reconciliationNote}</p>
                  )}
                  <p className="font-mono text-[10px] text-slate-400">
                    {new Date(r.reconciledAt).toLocaleString(vi ? 'vi-VN' : 'en-GB')} · sha256:
                    {r.evidenceSha256.slice(0, 12)}…
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
        {selected && (
          <form
            ref={formRef}
            key={selected.id}
            onSubmit={(event) => void submit(event)}
            className="mt-5 overflow-hidden rounded-2xl border border-[#AFCAB5] bg-[#FBFCFA] shadow-sm"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#DCE7DD] bg-[#EFF5EC] p-4 sm:p-5">
              <div>
                <h4 className="text-base font-bold text-[#174C36]">
                  {vi ? 'Ghi nhận khoản hoàn đã chuyển' : 'Record a completed bank refund'}
                </h4>
                <p className="mt-1 text-xs text-[#6B806C]">
                  {text.due}: <strong>{money(selected.remainingAmount)}</strong>
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                aria-label={text.cancel}
                onClick={() => {
                  hashGeneration.current += 1;
                  setSelected(null);
                }}
                className="rounded-lg p-2 text-slate-500 hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <fieldset disabled={busy} className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              {(
                [
                  'amount',
                  'bankCode',
                  'transferReference',
                  'recipientAccount',
                  'recipientName',
                  'evidenceReference',
                  'transferredAt',
                  'reconciliationNote',
                ] as const
              ).map((field) => (
                <label key={field} className="flex min-w-0 flex-col gap-1 text-sm font-medium">
                  {text[field]}
                  <input
                    name={field}
                    required
                    type={
                      field === 'amount'
                        ? 'number'
                        : field === 'transferredAt'
                          ? 'datetime-local'
                          : 'text'
                    }
                    min={field === 'amount' ? 1 : undefined}
                    max={field === 'amount' ? selected.remainingAmount : undefined}
                    step={field === 'amount' ? 1 : undefined}
                    maxLength={
                      field === 'bankCode'
                        ? 20
                        : field === 'transferReference'
                          ? 100
                          : field === 'recipientAccount'
                            ? 64
                            : field === 'recipientName'
                              ? 160
                              : field === 'evidenceReference'
                                ? 240
                                : 500
                    }
                    {...(field === 'bankCode'
                      ? {
                          value: bankCodeInput,
                          onChange: (e) => setBankCodeInput(e.target.value.toUpperCase()),
                        }
                      : {
                          defaultValue: field === 'amount' ? selected.remainingAmount : undefined,
                        })}
                    className={complaintInput}
                  />
                  {field === 'bankCode' && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {QUICK_BANK_CODES.map((code) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setBankCodeInput(code)}
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition ${
                            bankCodeInput === code
                              ? 'border-[#174C36] bg-[#174C36] text-white'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-[#174C36]/40'
                          }`}
                        >
                          {code}
                        </button>
                      ))}
                    </div>
                  )}
                </label>
              ))}
              <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed border-[#AFC6B3] bg-white p-5 text-center text-xs font-semibold text-slate-700 focus-within:ring-2 focus-within:ring-emerald-700 sm:col-span-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F1F6EF] text-[#56795E]">
                  {hashing ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : digest ? (
                    <CircleCheck className="h-5 w-5" />
                  ) : (
                    <Paperclip className="h-5 w-5" />
                  )}
                </span>
                {text.evidenceSha256}
                <input
                  type="file"
                  required
                  disabled={busy}
                  onChange={async (e) => {
                    const generation = ++hashGeneration.current;
                    setDigest('');
                    const file = e.target.files?.[0];
                    if (!file) {
                      setEvidenceFileName('');
                      setHashing(false);
                      return;
                    }
                    setEvidenceFileName(file.name);
                    setHashing(true);
                    try {
                      const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
                      if (generation === hashGeneration.current)
                        setDigest(
                          [...new Uint8Array(hash)]
                            .map((n) => n.toString(16).padStart(2, '0'))
                            .join(''),
                        );
                    } catch (cause) {
                      if (generation === hashGeneration.current)
                        setActionError(complaintError(cause));
                    } finally {
                      if (generation === hashGeneration.current) setHashing(false);
                    }
                  }}
                  className="max-w-full text-[11px] text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-[#EDF4EC] file:px-3 file:py-2 file:font-semibold file:text-[#174C36]"
                />
                {digest && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-mono text-[10.5px] font-semibold text-[#174C36]">
                    <CircleCheck className="h-3.5 w-3.5" />
                    {evidenceFileName ? `${evidenceFileName} · ` : ''}sha256:{digest.slice(0, 12)}…{digest.slice(-6)}
                  </span>
                )}
                <span className="text-xs font-normal text-slate-500">{text.retain}</span>
              </label>
              <div className="flex flex-wrap gap-3 sm:col-span-2">
                <button
                  type="submit"
                  disabled={busy || !digest || hashing}
                  className={complaintPrimary}
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {busy ? text.saving : text.submit}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    hashGeneration.current += 1;
                    setSelected(null);
                  }}
                  className={complaintSecondary}
                >
                  {text.cancel}
                </button>
              </div>
            </fieldset>
          </form>
        )}
      </div>
    </section>
  );
}
