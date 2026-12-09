import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Headphones,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { complaintsApi } from '@shared/api/complaintsApi';
import { fetchMyComplaintsPage, isAbortError } from '@shared/api/paginationApi';
import type { ComplaintCategory, ComplaintDetail, CreateComplaint } from '@shared/types/complaints';
import { ComplaintConversation } from '@shared/components/complaints/ComplaintConversation';
import {
  categoryLabel,
  complaintCategories,
  ComplaintAmounts,
  complaintError,
  complaintInput,
  ComplaintNotice,
  complaintPrimary,
  ComplaintProgress,
  complaintSecondary,
  ComplaintStatusBadge,
  CopyIdButton,
  QUICK_BANK_CODES,
  useComplaintLocale,
} from '@shared/components/complaints/ComplaintPrimitives';

export function CustomerComplaintPanel({
  reservationId,
  paidAmount = 0,
}: {
  reservationId: string;
  paidAmount?: number;
}) {
  const { vi, tr, money, date } = useComplaintLocale();
  const [detail, setDetail] = useState<ComplaintDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [refund, setRefund] = useState(false);
  const [bankCode, setBankCode] = useState('');
  const [requestedAmount, setRequestedAmount] = useState<string>(String(paidAmount));
  const [descriptionText, setDescriptionText] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    setLoading(true);
    setError('');
    setDetail(null);
    setCreating(false);
    setExpanded(false);
    setRefund(false);
    setBankCode('');
    setRequestedAmount(String(paidAmount));
    setDescriptionText('');
    fetchMyComplaintsPage({
      reservationId,
      page: 0,
      size: 20,
      signal: controller.signal,
    })
      .then(async (pageResult) => {
        const found =
          pageResult.items.find((item) => item.reservationId === reservationId) ??
          pageResult.items[0];
        const result = found ? await complaintsApi.detail(found.id) : null;
        if (current && !controller.signal.aborted) {
          setDetail(result);
          if (result) setExpanded(true);
        }
      })
      .catch((cause) => {
        if (current && !controller.signal.aborted && !isAbortError(cause)) {
          setError(complaintError(cause));
        }
      })
      .finally(() => {
        if (current && !controller.signal.aborted) setLoading(false);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [reservationId, revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const amount = refund ? Number(form.get('requestedAmount')) : 0;
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > paidAmount) return;
    const body: CreateComplaint = {
      reservationId,
      category: String(form.get('category')) as ComplaintCategory,
      subject: String(form.get('subject')).trim(),
      description: String(form.get('description')).trim(),
      requestedAmount: amount,
      bankCode: refund ? String(form.get('bankCode')).trim() : '',
      recipientAccount: refund ? String(form.get('recipientAccount')).trim() : '',
      recipientName: refund ? String(form.get('recipientName')).trim() : '',
    };
    setBusy(true);
    setError('');
    try {
      setDetail(await complaintsApi.create(body));
      setCreating(false);
      setExpanded(true);
    } catch (cause) {
      setError(complaintError(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-[#D6E3D9] bg-white text-left">
      <div className="flex items-start gap-3 bg-[#F3F7F1] p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D5E3D8] bg-white text-[#174C36]">
          <Headphones className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#5B7766]">
            {tr('HỖ TRỢ ĐƠN ĐẶT', 'BOOKING SUPPORT')}
          </p>
          <h4 className="mt-1 text-sm font-bold text-[#173C2C]">
            {tr('Khiếu nại & hoàn tiền', 'Complaints & refunds')}
          </h4>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            {tr(
              'Một hồ sơ rõ ràng. Mọi bước xử lý đều được ghi nhận.',
              'One clear case. Every step recorded.',
            )}
          </p>
        </div>
        {detail && <ComplaintStatusBadge status={detail.complaint.status} />}
      </div>
      <div className="space-y-4 p-4">
        {error && <ComplaintNotice>{error}</ComplaintNotice>}
        {loading ? (
          <div role="status" className="flex items-center gap-2 py-5 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            {tr('Đang kiểm tra hồ sơ…', 'Loading your case…')}
          </div>
        ) : !detail && !creating ? (
          <>
            <p className="text-xs leading-relaxed text-slate-600">
              {tr(
                'Sân không đúng cam kết, thanh toán có vấn đề hoặc cần kiểm tra khoản hoàn? Gửi thông tin để bộ phận kiểm toán xem xét.',
                'An issue with your venue, payment or refund? Share the details with our review team.',
              )}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-[10px] text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-[#246044]" />
                {tr('Hồ sơ & chứng cứ được bảo mật', 'Your case and evidence stay private')}
              </span>
              <button
                type="button"
                disabled={!!error}
                onClick={() => setCreating(true)}
                className={complaintPrimary}
              >
                <Plus className="h-4 w-4" />
                {tr('Gửi khiếu nại', 'Open a complaint')}
              </button>
            </div>
            {error && (
              <button
                type="button"
                className={complaintSecondary}
                onClick={() => setRevision((n) => n + 1)}
              >
                <RefreshCw className="h-4 w-4" />
                {tr('Thử lại', 'Try again')}
              </button>
            )}
          </>
        ) : creating ? (
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h5 className="text-sm font-bold text-slate-900">
                {tr('Thông tin khiếu nại', 'Tell us what happened')}
              </h5>
              <button
                type="button"
                disabled={busy}
                onClick={() => setCreating(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label={tr('Đóng biểu mẫu', 'Close form')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              {tr('Vấn đề cần hỗ trợ', 'Issue category')}
              <select name="category" className={`${complaintInput} mt-1.5`} disabled={busy}>
                {complaintCategories.map((category) => (
                  <option key={category} value={category}>
                    {categoryLabel(category, vi)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              {tr('Tiêu đề', 'Subject')}
              <input
                name="subject"
                required
                maxLength={160}
                disabled={busy}
                className={`${complaintInput} mt-1.5`}
                placeholder={tr('Tóm tắt vấn đề bạn gặp phải', 'A short summary of the issue')}
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              {tr('Mô tả chi tiết', 'What happened?')}
              <textarea
                name="description"
                required
                minLength={10}
                maxLength={4000}
                rows={4}
                disabled={busy}
                value={descriptionText}
                onChange={(event) => setDescriptionText(event.target.value)}
                className={`${complaintInput} mt-1.5 resize-y`}
                placeholder={tr(
                  'Thời điểm, sự việc và cách bạn mong muốn được hỗ trợ…',
                  'When it happened, the issue and how we can help…',
                )}
              />
              <span className="mt-1 flex items-center justify-between text-[10.5px] font-normal text-slate-400 tabular-nums">
                <span>
                  {descriptionText.trim().length < 10
                    ? tr('Tối thiểu 10 ký tự', 'Minimum 10 characters')
                    : tr('Đủ điều kiện mô tả', 'Description ready')}
                </span>
                <span>{descriptionText.trim().length}/4000</span>
              </span>
            </label>
            <div className="rounded-xl border border-slate-200 bg-[#FAFBF9] p-3">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={refund}
                  disabled={busy || paidAmount <= 0}
                  onChange={(event) => setRefund(event.target.checked)}
                  className="h-4 w-4 rounded accent-[#174C36]"
                />
                {tr('Tôi đề nghị xem xét hoàn tiền', 'I would like to request a refund')}
              </label>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                {paidAmount > 0
                  ? tr(
                      `Đã xác nhận thu online: ${money(paidAmount)}. Số đề nghị là tổng khoản hoàn cho đơn này.`,
                      `Verified online payment: ${money(paidAmount)}. Request the total refund for this booking.`,
                    )
                  : tr(
                      'Bạn vẫn có thể khiếu nại. Khoản trả trực tiếp tại sân cần được đối soát với cơ sở.',
                      'You can still open a complaint. Payments made at the venue require reconciliation with the venue.',
                    )}
              </p>
            </div>
            {refund && (
              <fieldset
                disabled={busy}
                className="space-y-3 rounded-xl border border-emerald-100 bg-[#F5F9F5] p-3"
              >
                <legend className="px-1 text-xs font-bold text-[#174C36]">
                  {tr('Đề nghị hoàn tiền', 'Refund request')}
                </legend>
                <label className="block text-xs font-semibold text-slate-700">
                  {tr('Tổng số tiền đề nghị (VND)', 'Total amount requested (VND)')}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {[
                      { label: '50%', val: Math.max(1, Math.round(paidAmount * 0.5)) },
                      { label: tr('100% tối đa', '100% max'), val: paidAmount },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setRequestedAmount(String(preset.val))}
                        className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#174C36] transition hover:bg-[#E7F7D4]"
                      >
                        {preset.label} ({money(preset.val)})
                      </button>
                    ))}
                  </div>
                  <input
                    name="requestedAmount"
                    type="number"
                    required
                    min={1}
                    max={paidAmount}
                    step={1}
                    value={requestedAmount}
                    onChange={(event) => setRequestedAmount(event.target.value)}
                    className={`${complaintInput} mt-1.5`}
                  />
                </label>
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-slate-700">
                      {tr('Mã ngân hàng nhận', 'Recipient bank code')}
                    </span>
                  </div>
                  <div className="mb-2 flex flex-wrap gap-1">
                    {QUICK_BANK_CODES.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setBankCode(code)}
                        className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-bold transition ${
                          bankCode === code
                            ? 'border-[#174C36] bg-[#174C36] text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-[#174C36]/40'
                        }`}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block min-w-0 text-xs font-semibold text-slate-700">
                    {tr('Mã ngân hàng', 'Bank code')}
                    <input
                      name="bankCode"
                      required
                      maxLength={20}
                      value={bankCode}
                      onChange={(event) => setBankCode(event.target.value.toUpperCase())}
                      placeholder="VCB"
                      className={`${complaintInput} mt-1.5`}
                    />
                  </label>
                  <label className="block min-w-0 text-xs font-semibold text-slate-700">
                    {tr('Số tài khoản nhận', 'Recipient account')}
                    <input
                      name="recipientAccount"
                      required
                      maxLength={64}
                      autoComplete="off"
                      className={`${complaintInput} mt-1.5`}
                    />
                  </label>
                </div>
                <label className="block text-xs font-semibold text-slate-700">
                  {tr('Tên chủ tài khoản', 'Account holder name')}
                  <input
                    name="recipientName"
                    required
                    maxLength={160}
                    className={`${complaintInput} mt-1.5`}
                  />
                </label>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  {tr(
                    'Bộ phận kiểm toán sẽ xác minh trước khi quyết định. Gửi đề nghị chưa đồng nghĩa khoản hoàn được duyệt.',
                    'The review team will verify your request before deciding. Submission does not mean a refund has been approved.',
                  )}
                </p>
              </fieldset>
            )}
            <p className="text-[11px] leading-relaxed text-slate-500">
              {tr(
                'Gửi trong 30 ngày kể từ khi đơn hoàn tất, bị hủy hoặc được ghi nhận vắng mặt. Sau khi gửi, bạn có thể đính kèm tối đa 5 ảnh hoặc tệp PDF và theo dõi phản hồi tại đây.',
                'Submit within 30 days of completion, cancellation or no-show. After submitting, attach up to 5 images or PDFs and follow the response here.',
              )}
            </p>
            <button type="submit" disabled={busy} className={`${complaintPrimary} w-full`}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              {tr('Gửi hồ sơ khiếu nại', 'Submit complaint')}
            </button>
          </form>
        ) : (
          detail && (
            <>
              <ComplaintProgress status={detail.complaint.status} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <CopyIdButton
                    value={detail.complaint.id}
                    label={`#${detail.complaint.id.slice(0, 8).toUpperCase()}`}
                  />
                  <span className="text-[10.5px] text-slate-500">
                    {date(detail.complaint.createdAt)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  aria-expanded={expanded}
                  onClick={() => setExpanded((value) => !value)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200"
                >
                  <span>{detail.complaint.subject}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition ${expanded ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
              {detail.complaint.status === 'NEEDS_INFORMATION' && (
                <p className="rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-orange-900">
                  {tr(
                    'Bộ phận kiểm toán cần bạn bổ sung thêm thông tin hoặc chứng cứ ở phần trao đổi bên dưới.',
                    'The review team requested additional information or evidence below.',
                  )}
                </p>
              )}
              {expanded && (
                <>
                  <ComplaintAmounts complaint={detail.complaint} />
                  {detail.complaint.status === 'REFUND_APPROVED' && (
                    <p className="rounded-xl bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-900">
                      {tr(
                        'Khoản hoàn đã được duyệt và đang chờ kế toán đối soát giao dịch ngân hàng. Bạn sẽ thấy số tiền đã hoàn khi chứng từ được ghi nhận.',
                        'Your refund is approved and awaits bank reconciliation. Recorded refunds will appear after finance confirms the transfer evidence.',
                      )}
                    </p>
                  )}
                  <ComplaintConversation
                    key={detail.complaint.id}
                    detail={detail}
                    onUpdated={setDetail}
                    onWorking={setBusy}
                  />
                </>
              )}
            </>
          )
        )}
      </div>
    </section>
  );
}
