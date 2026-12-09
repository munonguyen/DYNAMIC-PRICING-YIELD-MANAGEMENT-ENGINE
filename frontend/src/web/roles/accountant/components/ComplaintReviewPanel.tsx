import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  ClipboardCheck,
  Inbox,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { complaintsApi } from '@shared/api/complaintsApi';
import { fetchFinanceComplaintsPage } from '@shared/api/paginationApi';
import { usePaginatedQuery } from '@shared/hooks/usePaginatedQuery';
import { PaginationBar } from '@shared/components/ui/PaginationBar';
import type { ComplaintCase, ComplaintDecision, ComplaintDetail } from '@shared/types/complaints';
import { ApiRequestError } from '@shared/utils/systemMessages';
import { ComplaintConversation } from '@shared/components/complaints/ComplaintConversation';
import {
  categoryLabel,
  ComplaintAmounts,
  complaintError,
  complaintInput,
  complaintIsOpen,
  ComplaintNotice,
  complaintPrimary,
  ComplaintProgress,
  complaintSecondary,
  ComplaintStatusBadge,
  CopyIdButton,
  useComplaintLocale,
} from '@shared/components/complaints/ComplaintPrimitives';

export function ComplaintReviewPanel() {
  const { vi, tr, money, date } = useComplaintLocale();
  const [detail, setDetail] = useState<ComplaintDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionErrorStatus, setActionErrorStatus] = useState<number | undefined>(undefined);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const selection = useRef(0);
  const detailRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const complaintsQuery = usePaginatedQuery<ComplaintCase, { status: string; q: string }>({
    filters: { status: filter, q: debouncedSearch },
    initialSize: 20,
    keepPreviousData: false,
    fetcher: ({ page, size, filters, signal }) =>
      fetchFinanceComplaintsPage({
        page,
        size,
        status: filters.status || undefined,
        q: filters.q || undefined,
        signal,
      }),
  });

  const rows = complaintsQuery.items;
  const loading = complaintsQuery.isFetching;
  const loadError = complaintsQuery.error ? complaintError(complaintsQuery.error) : '';
  const loadErrorStatus =
    complaintsQuery.error instanceof ApiRequestError ? complaintsQuery.error.status : undefined;
  const error = actionError || loadError;
  const errorStatus = actionError ? actionErrorStatus : loadErrorStatus;

  useEffect(
    () => () => {
      selection.current += 1;
    },
    [],
  );

  async function select(row: ComplaintCase) {
    const generation = ++selection.current;
    setDetailLoading(true);
    setActionError('');
    setActionErrorStatus(undefined);
    setDetail(null);
    try {
      const data = await complaintsApi.detail(row.id);
      if (selection.current === generation) {
        setDetail(data);
        if (window.innerWidth < 1024) {
          window.requestAnimationFrame(() =>
            detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          );
        }
      }
    } catch (cause) {
      if (selection.current === generation) {
        setActionError(complaintError(cause));
        setActionErrorStatus(cause instanceof ApiRequestError ? cause.status : undefined);
      }
    } finally {
      if (selection.current === generation) setDetailLoading(false);
    }
  }
  function update(data: ComplaintDetail) {
    setDetail(data);
    if (filter && data.complaint.status !== filter) {
      complaintsQuery.handleRowsRemoved(1);
    } else {
      complaintsQuery.refresh();
    }
  }
  const visible = rows;
  const needsReview = rows.filter((item) => complaintIsOpen(item.status)).length;
  const approved = rows.filter((item) => item.status === 'REFUND_APPROVED').length;

  return (
    <section
      id="complaint-review"
      className="min-w-0 overflow-hidden rounded-[28px] border border-[#D6E3D9] bg-[#FAFBF8] shadow-sm"
    >
      <div className="border-b border-[#DCE6DE] bg-white px-4 py-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#174C36] text-white">
              <ShieldCheck className="h-6 w-6" />
            </span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#66806D]">
                {tr('KIỂM TOÁN & CHĂM SÓC KHÁCH HÀNG', 'CUSTOMER CARE & REVIEW')}
              </p>
              <h3 className="mt-1 text-xl font-bold tracking-tight text-[#153C2A]">
                {tr('Trung tâm khiếu nại', 'Complaint review desk')}
              </h3>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-500">
                {tr(
                  'Kiểm tra hồ sơ, đối chiếu chứng cứ và đưa ra quyết định có căn cứ.',
                  'Review the case, compare evidence and record a reasoned decision.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => {
              complaintsQuery.refresh();
              if (detail) void select(detail.complaint);
            }}
            className={complaintSecondary}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            {tr('Tải lại', 'Refresh')}
          </button>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            [Inbox, tr('Tổng hồ sơ khớp bộ lọc', 'Total matching cases'), complaintsQuery.totalElements],
            [Search, tr('Cần xem xét · trong trang', 'Awaiting decision · this page'), needsReview],
            [ClipboardCheck, tr('Đã duyệt · trong trang', 'Approved · this page'), approved],
          ].map(([Icon, label, value]) => {
            const Glyph = Icon as typeof Inbox;
            return (
              <div
                key={String(label)}
                className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-[#F8FAF7] p-3.5"
              >
                <Glyph className="h-5 w-5 shrink-0 text-[#5B7B63]" />
                <div>
                  <p className="text-[11px] text-slate-500">{String(label)}</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums tracking-tight text-[#174C36]">
                    {loading || Boolean(error) ? '—' : String(value)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {error && (
        <div className="space-y-2 px-4 pt-4 sm:px-6">
          <ComplaintNotice>{error}</ComplaintNotice>
          {errorStatus === 404 && (
            <p
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900"
            >
              {tr(
                'Chức năng xử lý khiếu nại hiện tạm chưa khả dụng trên máy chủ này. Vui lòng thử lại sau hoặc liên hệ bộ phận hỗ trợ nếu sự cố tiếp diễn.',
                'Complaint review is temporarily unavailable on this server. Please try again later or contact support if the issue persists.',
              )}
            </p>
          )}
        </div>
      )}
      <div className="grid min-w-0 lg:grid-cols-[minmax(260px,0.85fr)_minmax(0,1.65fr)]">
        <aside className="min-w-0 space-y-4 border-b border-[#DCE6DE] bg-[#F8FAF6] p-4 lg:border-b-0 lg:border-r sm:p-5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              {tr('Hàng chờ xử lý', 'Case inbox')}
            </h4>
            <span className="text-[10px] text-slate-400 tabular-nums">
              {tr('Trang', 'Page')} {complaintsQuery.page + 1}
              {complaintsQuery.totalPages > 0 ? ` / ${complaintsQuery.totalPages}` : ''}
            </span>
          </div>
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                ['', tr('Tất cả', 'All')],
                ['SUBMITTED', tr('Tiếp nhận', 'Submitted')],
                ['UNDER_REVIEW', tr('Xem xét', 'Reviewing')],
                ['NEEDS_INFORMATION', tr('Cần bổ sung', 'Need info')],
                ['REFUND_APPROVED', tr('Đã duyệt hoàn', 'Approved')],
                ['REFUNDED', tr('Đã hoàn', 'Refunded')],
                ['REJECTED', tr('Từ chối', 'Declined')],
                ['RESOLVED', tr('Giải quyết', 'Resolved')],
              ] as const
            ).map(([statusKey, label]) => {
              const active = filter === statusKey;
              return (
                <button
                  key={statusKey || 'ALL'}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setFilter(statusKey);
                  }}
                  className={`min-h-9 shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                    active
                      ? 'border-[#174C36] bg-[#174C36] text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-[#174C36]/40'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <label className="relative block">
            <Search className="absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
            <span className="sr-only">{tr('Tìm khiếu nại', 'Search complaints')}</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={tr('Tìm tiêu đề, mã hồ sơ, cụm sân…', 'Search subject, case ID, venue…')}
              className={`${complaintInput} pl-9`}
            />
          </label>
          <div className="max-h-[620px] space-y-2 overflow-y-auto p-0.5">
            {loading ? (
              <div role="status" className="flex items-center gap-2 py-8 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                {tr('Đang tải hàng chờ…', 'Loading inbox…')}
              </div>
            ) : (
              visible.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  disabled={busy}
                  onClick={() => void select(row)}
                  className={`w-full min-w-0 rounded-2xl border p-4 text-left transition ${detail?.complaint.id === row.id ? 'border-[#7FA98C] bg-white shadow-sm ring-1 ring-[#7FA98C]/30' : 'border-slate-200 bg-white hover:border-[#A8C3B1]'} disabled:opacity-50`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-slate-400">
                      #{row.id.slice(0, 8).toUpperCase()}
                    </span>
                    <ComplaintStatusBadge status={row.status} />
                  </div>
                  <p className="break-words text-sm font-bold text-slate-800">{row.subject}</p>
                  <p className="mt-1 break-words text-xs text-slate-500">{row.venueName}</p>
                  <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
                    <span className="text-[10px] text-slate-400">{date(row.createdAt)}</span>
                    <strong className="text-sm tabular-nums text-[#174C36]">
                      {money(row.requestedAmount)}
                    </strong>
                  </div>
                </button>
              ))
            )}
            {!loading && !visible.length && (
              <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-10 text-center">
                <Inbox className="mx-auto h-8 w-8 text-[#9EB3A2]" />
                <p className="mt-3 text-sm font-semibold text-slate-700">
                  {error
                    ? tr('Chưa tải được hồ sơ', 'Cases could not be loaded')
                    : tr('Không có hồ sơ phù hợp', 'No matching cases')}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {tr(
                    'Đổi bộ lọc hoặc tải lại để kiểm tra.',
                    'Change the filter or refresh the inbox.',
                  )}
                </p>
              </div>
            )}
          </div>
          <PaginationBar
            compact
            page={complaintsQuery.page}
            size={complaintsQuery.size}
            totalElements={complaintsQuery.totalElements}
            totalPages={complaintsQuery.totalPages}
            itemCount={rows.length}
            hasNext={complaintsQuery.hasNext}
            hasPrevious={complaintsQuery.hasPrevious}
            loading={loading}
            disabled={busy}
            error={loadError || null}
            onRetry={complaintsQuery.refresh}
            onPageChange={complaintsQuery.setPage}
            onSizeChange={complaintsQuery.setSize}
            itemLabel={tr('hồ sơ', 'cases')}
          />
        </aside>
        <div ref={detailRef} className="min-w-0 bg-white p-4 sm:p-6">
          {detailLoading ? (
            <div
              role="status"
              className="flex min-h-64 items-center justify-center gap-2 text-sm text-slate-500"
            >
              <Loader2 className="h-5 w-5 animate-spin" />
              {tr('Đang mở hồ sơ…', 'Opening case…')}
            </div>
          ) : !detail ? (
            <div className="flex min-h-96 flex-col items-center justify-center px-6 text-center">
              <span className="flex h-20 w-20 items-center justify-center rounded-3xl border border-[#DAE7DB] bg-[#F1F6EF]">
                <BriefcaseBusiness className="h-9 w-9 text-[#55795C]" />
              </span>
              <h4 className="mt-5 text-lg font-bold text-[#174C36]">
                {tr('Mỗi hồ sơ, một quyết định rõ ràng', 'Every case deserves a clear decision')}
              </h4>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
                {tr(
                  'Chọn một hồ sơ để xem giao dịch, chứng cứ và trao đổi với khách trước khi xử lý.',
                  'Select a case to review payment information, evidence and the customer conversation.',
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetail(null)}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 lg:hidden"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      {tr('Hàng chờ', 'Inbox')}
                    </button>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#64806B]">
                      {categoryLabel(detail.complaint.category, vi)}
                    </span>
                  </div>
                  <ComplaintStatusBadge status={detail.complaint.status} />
                </div>
                <h4 className="break-words text-xl font-bold tracking-tight text-slate-900">
                  {detail.complaint.subject}
                </h4>
                <p className="mt-2 text-xs text-slate-500">
                  {detail.complaint.venueName} · {detail.complaint.groupName}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <CopyIdButton
                    value={detail.complaint.id}
                    label={`${tr('Mã HS', 'Case')}: #${detail.complaint.id.slice(0, 8).toUpperCase()}`}
                  />
                  <CopyIdButton
                    value={detail.complaint.reservationId}
                    label={`${tr('Đơn', 'Res')}: ${detail.complaint.reservationId.slice(0, 8).toUpperCase()}`}
                  />
                </div>
              </div>
              <ComplaintProgress status={detail.complaint.status} />
              <ComplaintAmounts complaint={detail.complaint} />
              <div className="rounded-2xl border border-slate-200 bg-[#FAFBF9] p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {tr('Nội dung ban đầu', 'Original complaint')}
                </p>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600">
                  {detail.complaint.description}
                </p>
              </div>
              {detail.complaint.requestedAmount > 0 && (
                <div className="flex items-start gap-3 rounded-xl bg-[#F0F5EF] p-4">
                  <ArrowDownRight className="mt-0.5 h-5 w-5 shrink-0 text-[#487351]" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#174C36]">
                      {tr('Tài khoản khách đề nghị nhận', 'Requested recipient account')}
                    </p>
                    <p className="mt-1 break-all text-xs leading-relaxed text-slate-600">
                      {detail.complaint.bankCode} · {detail.complaint.recipientAccount}
                      <br />
                      {detail.complaint.recipientName}
                    </p>
                    <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
                      {tr('Đã thu online có xác nhận', 'Verified online collection')}:{' '}
                      {money(detail.complaint.paidAmount)}
                    </p>
                  </div>
                </div>
              )}
              <ComplaintConversation
                key={detail.complaint.id}
                detail={detail}
                onUpdated={update}
                onWorking={setBusy}
              />
              {complaintIsOpen(detail.complaint.status) ? (
                <ComplaintDecisionForm
                  key={`${detail.complaint.id}-${detail.complaint.version}`}
                  detail={detail}
                  locked={busy}
                  onWorking={setBusy}
                  onUpdated={update}
                />
              ) : (
                detail.complaint.refundObligationId && (
                  <div className="rounded-2xl border border-emerald-200 bg-[#F0F7F0] p-4">
                    <p className="text-sm font-bold text-[#174C36]">
                      {tr('Quyết định đã được lưu', 'Decision recorded')}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      {tr(
                        'Duyệt hoàn tạo nghĩa vụ chi. Chỉ ghi nhận đã hoàn sau khi đối soát giao dịch ngân hàng và chứng từ.',
                        'Approval creates a refund obligation. A refund is recorded only after bank transfer and evidence reconciliation.',
                      )}
                    </p>
                    <a href="#customer-refunds" className={`${complaintPrimary} mt-3`}>
                      {tr('Đến đối soát hoàn tiền', 'Go to refund reconciliation')}
                      <ArrowRight className="h-4 w-4" />
                    </a>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function ComplaintDecisionForm({
  detail,
  locked,
  onWorking,
  onUpdated,
}: {
  detail: ComplaintDetail;
  locked: boolean;
  onWorking: (value: boolean) => void;
  onUpdated: (value: ComplaintDetail) => void;
}) {
  const { tr, money } = useComplaintLocale();
  const maxApprove = Math.min(detail.complaint.requestedAmount, detail.complaint.paidAmount);
  const minApprove = Math.max(1, detail.complaint.minimumRefundAmount);
  const [action, setAction] = useState<ComplaintDecision['action']>('START_REVIEW');
  const [approvedAmountText, setApprovedAmountText] = useState<string>(
    String(maxApprove > 0 ? maxApprove : detail.complaint.requestedAmount),
  );
  const [noteText, setNoteText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || locked) return;
    const note = noteText.trim();
    const amount = Number(approvedAmountText);
    if (note.length < 10) {
      setError(
        tr(
          'Vui lòng nhập kết luận & căn cứ xử lý ít nhất 10 ký tự.',
          'Please enter at least 10 characters explaining the decision and evidence reviewed.',
        ),
      );
      return;
    }
    if (action === 'APPROVE_REFUND') {
      if (maxApprove < minApprove) {
        setError(
          tr(
            'Số tiền đã thu online xác nhận không đủ để duyệt khoản hoàn mới.',
            'Verified online collected amount cannot cover a new refund approval.',
          ),
        );
        return;
      }
      if (!Number.isSafeInteger(amount) || amount < minApprove || amount > maxApprove) {
        setError(
          tr(
            `Tổng số tiền hoàn được duyệt phải nằm trong khoảng ${money(minApprove)} – ${money(maxApprove)}.`,
            `Total approved refund must be between ${money(minApprove)} and ${money(maxApprove)}.`,
          ),
        );
        return;
      }
    }
    setBusy(true);
    onWorking(true);
    setError('');
    try {
      onUpdated(
        await complaintsApi.decide(detail.complaint.id, {
          action,
          note,
          version: detail.complaint.version,
          ...(action === 'APPROVE_REFUND' ? { approvedAmount: amount } : {}),
        }),
      );
    } catch (cause) {
      setError(complaintError(cause));
    } finally {
      setBusy(false);
      onWorking(false);
    }
  }
  const disabled = busy || locked;
  const decisionOptions: Array<{ value: ComplaintDecision['action']; label: string }> = [
    { value: 'START_REVIEW', label: tr('Tiếp nhận & xem xét', 'Start reviewing') },
    { value: 'REQUEST_INFORMATION', label: tr('Yêu cầu bổ sung', 'Request more info') },
    ...(detail.complaint.requestedAmount > 0
      ? [{ value: 'APPROVE_REFUND' as const, label: tr('Chấp thuận hoàn tiền', 'Approve refund') }]
      : []),
    { value: 'RESOLVE', label: tr('Giải quyết (không hoàn)', 'Resolve (no refund)') },
    { value: 'REJECT', label: tr('Không chấp thuận', 'Decline case') },
  ];

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-4 rounded-2xl border border-[#C9DCCC] bg-[#F5F8F2] p-4 sm:p-5"
    >
      <div className="flex items-center gap-2">
        <ClipboardCheck className="h-5 w-5 text-[#174C36]" />
        <h5 className="text-sm font-bold text-[#174C36]">
          {tr('Quyết định kiểm toán', 'Review decision')}
        </h5>
      </div>
      <div>
        <span className="block text-xs font-semibold text-slate-700">
          {tr('Hướng xử lý', 'Decision')}
        </span>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {decisionOptions.map((opt) => {
            const active = action === opt.value;
            const tone =
              opt.value === 'REJECT'
                ? active
                  ? 'border-rose-600 bg-rose-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-rose-300'
                : active
                  ? 'border-[#174C36] bg-[#174C36] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-[#174C36]/40';
            return (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                onClick={() => setAction(opt.value)}
                className={`min-h-10 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${tone}`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
      {action === 'APPROVE_REFUND' && (
        <label className="block text-xs font-semibold text-slate-700">
          {tr('Tổng số tiền hoàn được duyệt (VND)', 'Total approved refund (VND)')}
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {[
              {
                label: '50%',
                val: Math.max(minApprove, Math.min(maxApprove, Math.round(maxApprove * 0.5))),
              },
              { label: tr('100% đề nghị', '100% requested'), val: maxApprove },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={disabled}
                onClick={() => setApprovedAmountText(String(preset.val))}
                className="min-h-9 rounded-full border border-emerald-200 bg-white px-3 py-1 text-[11px] font-semibold tabular-nums text-[#174C36] hover:bg-[#E7F7D4]"
              >
                {preset.label} ({money(preset.val)})
              </button>
            ))}
          </div>
          <input
            type="number"
            name="approvedAmount"
            required
            min={minApprove}
            max={maxApprove}
            step={1}
            value={approvedAmountText}
            onChange={(event) => setApprovedAmountText(event.target.value)}
            disabled={disabled}
            className={`${complaintInput} mt-1.5`}
          />
          <span className="mt-1.5 block text-[11px] font-normal leading-relaxed text-slate-500">
            {tr('Nghĩa vụ hoàn hiện có', 'Existing refund entitlement')}:{' '}
            {money(detail.complaint.minimumRefundAmount)}.{' '}
            {tr(
              'Khoản duyệt là tổng nghĩa vụ hoàn của đơn, bao gồm các khoản đã hoàn.',
              'The approved total includes refunds already recorded for this booking.',
            )}
          </span>
        </label>
      )}
      <label className="block text-xs font-semibold text-slate-700">
        {tr('Kết luận & căn cứ xử lý', 'Decision and supporting reasons')}
        <textarea
          name="note"
          required
          minLength={10}
          maxLength={4000}
          rows={3}
          disabled={disabled}
          value={noteText}
          onChange={(event) => setNoteText(event.target.value)}
          placeholder={tr(
            'Ghi rõ chứng cứ đã kiểm tra và lý do quyết định…',
            'Record the evidence reviewed and the reasons for this decision…',
          )}
          className={`${complaintInput} mt-1.5 resize-y`}
        />
        <span className="mt-1 flex items-center justify-between text-[10px] font-normal text-slate-400 tabular-nums">
          <span>
            {tr(
              'Khách hàng sẽ thấy nội dung này trong lịch sử hồ sơ.',
              'This explanation will appear in the customer’s case history.',
            )}
          </span>
          <span>{noteText.trim().length}/10+</span>
        </span>
      </label>
      {error && <ComplaintNotice>{error}</ComplaintNotice>}
      <button type="submit" disabled={disabled} className={`${complaintPrimary} w-full sm:w-auto`}>
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <ClipboardCheck className="h-4 w-4" />
        )}
        {tr('Lưu quyết định', 'Save decision')}
      </button>
    </form>
  );
}
