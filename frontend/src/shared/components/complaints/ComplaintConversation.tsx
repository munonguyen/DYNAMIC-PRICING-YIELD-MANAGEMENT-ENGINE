import { useRef, useState, type FormEvent } from 'react';
import {
  Download,
  FileText,
  Loader2,
  MessageSquareText,
  Paperclip,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { complaintsApi } from '@shared/api/complaintsApi';
import type { ComplaintDetail } from '@shared/types/complaints';
import {
  complaintError,
  complaintInput,
  complaintIsOpen,
  ComplaintNotice,
  complaintPrimary,
  useComplaintLocale,
} from './ComplaintPrimitives';

export function ComplaintConversation({
  detail,
  onUpdated,
  onWorking,
}: {
  detail: ComplaintDetail;
  onUpdated: (detail: ComplaintDetail) => void;
  onWorking?: (busy: boolean) => void;
}) {
  const { tr, date } = useComplaintLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const { complaint, events, evidence } = detail;
  const open = complaintIsOpen(complaint.status);
  const work = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    onWorking?.(true);
    setError('');
    try {
      await task();
    } catch (cause) {
      setError(complaintError(cause));
    } finally {
      setBusy(false);
      onWorking?.(false);
    }
  };

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!message.trim()) return;
    await work(async () => {
      onUpdated(await complaintsApi.message(complaint.id, message.trim()));
      setMessage('');
    });
  }
  async function upload(file: File | undefined) {
    if (!file) return;
    if (
      file.size > 5 * 1024 * 1024 ||
      !['image/png', 'image/jpeg', 'application/pdf'].includes(file.type)
    ) {
      setError(
        tr('Chọn ảnh JPG, PNG hoặc PDF không quá 5 MB.', 'Choose a JPG, PNG or PDF up to 5 MB.'),
      );
      return;
    }
    await work(async () => {
      onUpdated(await complaintsApi.upload(complaint.id, file));
    });
    if (input.current) input.current.value = '';
  }
  const eventAction = (action: string) =>
    ({
      SUBMITTED: tr('Gửi yêu cầu', 'Case submitted'),
      START_REVIEW: tr('Bắt đầu kiểm tra', 'Review started'),
      REQUEST_INFORMATION: tr('Yêu cầu bổ sung', 'Information requested'),
      APPROVE_REFUND: tr('Chấp thuận hoàn tiền', 'Refund approved'),
      REJECT: tr('Không chấp thuận', 'Request declined'),
      RESOLVE: tr('Giải quyết hồ sơ', 'Case resolved'),
      MESSAGE: tr('Trao đổi', 'Message'),
      EVIDENCE_ADDED: tr('Bổ sung chứng cứ', 'Evidence added'),
    })[action] || tr('Cập nhật hồ sơ', 'Case update');

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Paperclip className="h-4 w-4 text-[#246044]" />
            {tr('Chứng cứ đính kèm', 'Supporting evidence')}{' '}
            <span className="font-normal text-slate-400">{evidence.length}/5</span>
          </h4>
          <span className="flex items-center gap-1 text-[10px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5" />
            {tr('Chỉ người có quyền xem', 'Private access')}
          </span>
        </div>
        {!evidence.length && (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-3 text-xs leading-relaxed text-slate-500">
            {tr(
              'Thêm ảnh hiện trường, biên nhận hoặc tài liệu để bộ phận kiểm toán có căn cứ xem xét.',
              'Add venue photos, receipts or documents to help the review team assess your case.',
            )}
          </p>
        )}
        {evidence.map((file) => {
          const isPdf = file.contentType?.toLowerCase().includes('pdf');
          return (
            <button
              key={file.id}
              type="button"
              disabled={busy}
              onClick={() =>
                void work(async () => {
                  await complaintsApi.download(complaint.id, file.id, file.filename);
                })
              }
              className="flex w-full min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-emerald-300 hover:bg-emerald-50/30 disabled:opacity-50"
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[10px] font-extrabold ${
                  isPdf ? 'bg-rose-50 text-rose-700' : 'bg-[#EDF5EF] text-[#174C36]'
                }`}
              >
                {isPdf ? 'PDF' : <FileText className="h-4 w-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-all text-xs font-semibold text-slate-800">
                  {file.filename}
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 tabular-nums">
                  <span>{Math.max(1, Math.round(file.size / 1024))} KB</span>
                  <span>·</span>
                  <span>{date(file.createdAt)}</span>
                  {file.sha256 && (
                    <>
                      <span>·</span>
                      <span className="font-mono text-slate-400">
                        sha256:{file.sha256.slice(0, 8)}…
                      </span>
                    </>
                  )}
                </span>
              </span>
              <Download className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
          );
        })}
        {open && evidence.length < 5 && (
          <label
            className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#A8C3B1] bg-[#F4F8F4] px-3 py-3 text-xs font-semibold text-[#174C36] focus-within:ring-2 focus-within:ring-emerald-700 ${busy ? 'pointer-events-none opacity-50' : ''}`}
          >
            <Paperclip className="h-4 w-4" />
            {tr(
              'Thêm tệp · JPG, PNG, PDF · tối đa 5 MB',
              'Add a file · JPG, PNG, PDF · up to 5 MB',
            )}
            <input
              ref={input}
              type="file"
              className="sr-only"
              disabled={busy}
              accept="image/png,image/jpeg,application/pdf"
              onChange={(event) => void upload(event.target.files?.[0])}
            />
          </label>
        )}
      </div>
      <div>
        <h4 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
          <MessageSquareText className="h-4 w-4 text-[#246044]" />
          {tr('Lịch sử xử lý & trao đổi', 'Activity & conversation')}
        </h4>
        <ol className="space-y-0">
          {events.map((event, i) => (
            <li key={event.id} className="relative flex gap-3 pb-5 last:pb-0">
              <div className="relative flex w-7 shrink-0 justify-center">
                <span
                  className={`relative z-10 mt-0.5 flex h-7 w-7 items-center justify-center rounded-full border text-[10px] font-bold ${event.actorRole === 'USER' ? 'border-slate-200 bg-white text-slate-600' : 'border-[#C9DECF] bg-[#EDF5EF] text-[#174C36]'}`}
                >
                  {event.actorRole === 'USER' ? tr('KH', 'CU') : <ShieldCheck className="h-3.5 w-3.5" />}
                </span>
                {i < events.length - 1 && (
                  <span className="absolute bottom-0 top-7 w-px bg-slate-200" />
                )}
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                  <p className="text-xs font-bold text-slate-800">{eventAction(event.action)}</p>
                  <time className="text-[10px] text-slate-400" dateTime={event.createdAt}>
                    {date(event.createdAt)}
                  </time>
                </div>
                <p className="mt-0.5 text-[10px] font-medium text-slate-500">
                  {event.actorRole === 'USER'
                    ? tr('Khách hàng', 'Customer')
                    : tr('Bộ phận kiểm toán', 'Review team')}
                </p>
                <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-600">
                  {event.message}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
      {error && <ComplaintNotice>{error}</ComplaintNotice>}
      {open && (
        <form
          onSubmit={(event) => void send(event)}
          className="space-y-3 rounded-2xl border border-slate-200 bg-[#FAFBF9] p-3.5"
        >
          <label className="block text-xs font-semibold text-slate-700">
            {tr('Bổ sung thông tin', 'Add a message')}
            <textarea
              required
              maxLength={4000}
              rows={3}
              disabled={busy}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder={tr('Cung cấp thêm chi tiết cho hồ sơ này…', 'Add details to this case…')}
              className={`${complaintInput} mt-2 resize-y`}
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] text-slate-400">
              {tr(
                'Nội dung được lưu vào lịch sử hồ sơ.',
                'Messages are retained in the case history.',
              )}
            </p>
            <button type="submit" disabled={busy || !message.trim()} className={complaintPrimary}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {tr('Gửi thông tin', 'Send message')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
