import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock3,
  Landmark,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { CheckoutProvider, PartnerEscrowWallet } from '@shared/types/marketplace';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { PaymentMethodLogo } from '@shared/components/ui/PaymentMethodLogo';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import { describeSystemError } from '@shared/utils/systemMessages';

interface LessorBankKycPanelProps {
  tenantId: string;
  wallet: PartnerEscrowWallet | null;
  fallbackProviderName: string;
  onRefreshWallet: () => Promise<void> | void;
  onFlashToast: (msg: string) => void;
}

const VIETNAMESE_BANKS = [
  { code: 'VCB', name: 'Vietcombank' },
  { code: 'TCB', name: 'Techcombank' },
  { code: 'MB', name: 'MB Bank' },
  { code: 'BIDV', name: 'BIDV' },
  { code: 'CTG', name: 'VietinBank' },
  { code: 'ACB', name: 'ACB' },
  { code: 'VPB', name: 'VPBank' },
  { code: 'TPB', name: 'TPBank' },
  { code: 'VIB', name: 'VIB' },
  { code: 'STB', name: 'Sacombank' },
];

const PAYMENT_PROVIDER_OPTIONS: { code: CheckoutProvider; label: string; desc: string }[] = [
  { code: 'VIETQR_NAPAS', label: 'Chuyển khoản VietQR', desc: 'Quét mã QR ngân hàng 24/7 vào ký quỹ sàn' },
  { code: 'VNPAY_ESCROW', label: 'Cổng VNPAY', desc: 'ATM nội địa, VNPAY-QR & thẻ Visa/Master' },
  { code: 'MOMO_WALLET', label: 'Ví MoMo', desc: 'Quét mã QR bằng ứng dụng Ví MoMo' },
];

export const LessorBankKycPanel: React.FC<LessorBankKycPanelProps> = ({
  tenantId,
  wallet,
  fallbackProviderName,
  onRefreshWallet,
  onFlashToast,
}) => {
  const [formOpen, setFormOpen] = useState(false);
  const [bankCode, setBankCode] = useState(wallet?.bankCode || 'VCB');
  const [bankAccountNumber, setBankAccountNumber] = useState(wallet?.bankAccountNumberRaw || '');
  const [bankAccountHolder, setBankAccountHolder] = useState(wallet?.bankAccountHolder || '');
  const [branchName, setBranchName] = useState('');
  const [representativeCccd, setRepresentativeCccd] = useState('');
  const [representativeName, setRepresentativeName] = useState('');
  const [taxCode, setTaxCode] = useState(wallet?.taxCode && wallet.taxCode !== '—' ? wallet.taxCode : '');
  const [proofNote, setProofNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [savingProviders, setSavingProviders] = useState(false);
  const [selectedProviders, setSelectedProviders] = useState<CheckoutProvider[]>(
    wallet?.acceptedPaymentProviders?.length
      ? wallet.acceptedPaymentProviders
      : ['VIETQR_NAPAS', 'MOMO_WALLET', 'VNPAY_ESCROW']
  );
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (wallet?.acceptedPaymentProviders?.length) {
      setSelectedProviders(wallet.acceptedPaymentProviders);
    }
  }, [wallet?.acceptedPaymentProviders]);

  const bankRequests = wallet?.bankKycRequests ?? [];
  const hasPending = bankRequests.some((r) => r.status === 'PENDING_KYC_VERIFY');
  const bankVerified = Boolean(wallet?.bankVerified);

  const handleToggleProvider = (code: CheckoutProvider) => {
    setSelectedProviders((prev) => {
      if (prev.includes(code)) {
        if (prev.length <= 1) {
          onFlashToast('Cần giữ tối thiểu 1 phương thức thanh toán online cho cơ sở.');
          return prev;
        }
        return prev.filter((item) => item !== code);
      }
      return [...prev, code];
    });
  };

  const handleSaveProviders = async () => {
    setSavingProviders(true);
    try {
      await marketplaceApi.updateVenue(tenantId, { acceptedPaymentProviders: selectedProviders });
      onFlashToast('✓ Đã lưu danh sách cổng thanh toán online chấp nhận tại cơ sở.');
      await onRefreshWallet();
    } catch (err) {
      onFlashToast(describeSystemError(err, 'Không thể lưu cổng thanh toán của cơ sở.').message);
    } finally {
      setSavingProviders(false);
    }
  };

  const handleSubmitBankKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const bankMeta = VIETNAMESE_BANKS.find((b) => b.code === bankCode);
      await marketplaceApi.submitTenantBankKycRequest(tenantId, {
        bankCode,
        bankName: bankMeta?.name ?? bankCode,
        bankAccountNumber: bankAccountNumber.trim(),
        bankAccountHolder: bankAccountHolder.trim(),
        branchName: branchName.trim() || undefined,
        representativeCccd: representativeCccd.trim(),
        representativeName: representativeName.trim(),
        taxCode: taxCode.trim() || undefined,
        proofNote: proofNote.trim() || undefined,
      });
      setFormOpen(false);
      setProofNote('');
      onFlashToast('Đã gửi yêu cầu xác thực Tài khoản Ngân hàng sang Role MODERATOR (Quản lý Cộng đồng & Xác thực Cá nhân/KYC)!');
      await onRefreshWallet();
    } catch (err) {
      setError(describeSystemError(err, 'Không thể gửi yêu cầu xác thực ngân hàng.').message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-bold text-[#16422C]">
              <Landmark className="h-3.5 w-3.5" />
              Cài đặt Ngân hàng Nhận Chuyển Khoản &amp; Giải Ngân
            </span>
            {bankVerified ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                Đã xác thực KYC bởi Kiểm duyệt viên
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900">
                <AlertTriangle className="h-3.5 w-3.5" />
                Chưa xác thực KYC Ngân hàng
              </span>
            )}
          </div>
          <h3 className="text-base sm:text-lg font-bold text-[#0F172A]">
            Tài khoản Thụ hưởng từ Người Thuê &amp; Sổ Đối soát ({wallet?.tenantName || fallbackProviderName})
          </h3>
          <p className="max-w-2xl text-xs text-neutral-500 leading-relaxed">
            Để bảo vệ hai chiều theo chuẩn Ký quỹ (Escrow), toàn bộ tiền cọc &amp; thanh toán online đi qua tài khoản Ký quỹ ArenaPulse. Tài khoản ngân hàng sau khi được{' '}
            <strong>MODERATOR</strong> xác thực KYC sẽ dùng làm tài khoản nhận giải ngân (Payout) sau khi khách check-in hoặc hoàn tất đối soát No-Show.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16422C]/25 bg-[#F4F8F4] px-3.5 py-2 text-xs font-bold text-[#16422C]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Ký quỹ Escrow 100% · STK nhận Giải ngân (Payout)
          </span>

          <ActionButton
            variant="outline"
            size="sm"
            disabled={hasPending}
            onClick={() => {
              setBankCode(wallet?.bankCode && wallet.bankCode !== 'NAPAS' ? wallet.bankCode : 'VCB');
              setBankAccountNumber(wallet?.bankAccountNumberRaw ?? '');
              setBankAccountHolder(wallet?.bankAccountHolder ?? '');
              setFormOpen((v) => !v);
            }}
          >
            {hasPending ? 'Đang chờ Moderator duyệt...' : formOpen ? 'Đóng form cài đặt' : 'Cập nhật / Setting Bank KYC'}
          </ActionButton>
        </div>
      </div>

      {/* Active Verified Bank Card */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#16422C]/15 bg-[#F7FAF7] p-4 sm:grid-cols-3 text-xs">
        <div>
          <span className="text-neutral-500">Ngân hàng thụ hưởng</span>
          <div className="mt-0.5 text-sm font-bold text-[#0F172A]">
            {wallet?.bankName || wallet?.bankCode || '—'} ({wallet?.bankCode || 'NAPAS'})
          </div>
        </div>
        <div>
          <span className="text-neutral-500">Số tài khoản đang kích hoạt</span>
          <div className="mt-0.5 font-mono text-sm font-bold text-[#16422C]">
            {wallet?.bankAccountNumberRaw || wallet?.maskedBankAccountNumber || 'Chưa cấu hình'}
          </div>
        </div>
        <div>
          <span className="text-neutral-500">Tên chủ tài khoản (khớp Pháp nhân / CCCD)</span>
          <div className="mt-0.5 text-sm font-bold text-[#0F172A]">
            {wallet?.bankAccountHolder || '—'}
          </div>
        </div>
      </div>

      {/* Venue Online Payment Gateway Selection (Escrow) */}
      <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold text-[#0F172A]">
              Cổng thanh toán online Chủ sân cho phép khách dùng khi đặt sân (qua Ký quỹ Escrow)
            </div>
            <p className="mt-0.5 text-[11px] text-neutral-500">
              Khách hàng đặt sân thuộc cơ sở này sẽ thấy các cổng bạn bật ở đây (trong phạm vi cổng hệ thống đang kết nối).
            </p>
          </div>
          <ActionButton
            type="button"
            variant="forest"
            size="sm"
            disabled={savingProviders}
            onClick={() => void handleSaveProviders()}
          >
            {savingProviders ? 'Đang lưu...' : 'Lưu cổng thanh toán'}
          </ActionButton>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {PAYMENT_PROVIDER_OPTIONS.map((opt) => {
            const active = selectedProviders.includes(opt.code);
            return (
              <button
                key={opt.code}
                type="button"
                aria-pressed={active}
                onClick={() => handleToggleProvider(opt.code)}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition cursor-pointer ${
                  active
                    ? 'border-[#16422C] bg-[#F4F8F4] ring-1 ring-[#16422C]/25'
                    : 'border-neutral-200 bg-white opacity-70 hover:opacity-100'
                }`}
              >
                <PaymentMethodLogo code={opt.code} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1 font-bold text-[#0F172A]">
                    <span>{opt.label}</span>
                    <span className={`text-[10px] font-bold ${active ? 'text-[#16422C]' : 'text-neutral-400'}`}>
                      {active ? 'Đang bật' : 'Đã tắt'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-neutral-500">{opt.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Bank KYC Setting Form */}
      <AnimatePresence>
        {formOpen && !hasPending && (
          <motion.form
            onSubmit={handleSubmitBankKyc}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: EXPO_EASE }}
            className="overflow-hidden rounded-2xl border border-[#16422C]/25 bg-[#F4F8F4]/70 p-5 space-y-4"
          >
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#16422C]">
              <Building2 className="h-4 w-4" />
              Hồ sơ Setting Tài khoản Ngân hàng (Xác thực CCCD &amp; Pháp nhân)
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <label className="block">
                <span className="font-semibold text-neutral-700">Ngân hàng nhận tiền *</span>
                <select
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-semibold"
                >
                  {VIETNAMESE_BANKS.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-neutral-700">Số tài khoản (6–22 số) *</span>
                <input
                  type="text"
                  required
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder="VD: 0011004289686"
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-mono font-bold"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-neutral-700">Tên chủ tài khoản (Không dấu) *</span>
                <input
                  type="text"
                  required
                  value={bankAccountHolder}
                  onChange={(e) => setBankAccountHolder(e.target.value)}
                  placeholder="VD: TRAN MINH DUC hoặc CTCP ..."
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-semibold uppercase"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
              <label className="block">
                <span className="font-semibold text-neutral-700">CCCD 12 số Người đại diện *</span>
                <input
                  type="text"
                  required
                  maxLength={12}
                  value={representativeCccd}
                  onChange={(e) => setRepresentativeCccd(e.target.value.replace(/\D/g, ''))}
                  placeholder="001092004567"
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-mono"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-neutral-700">Họ tên trên CCCD *</span>
                <input
                  type="text"
                  required
                  value={representativeName}
                  onChange={(e) => setRepresentativeName(e.target.value)}
                  placeholder="TRẦN MINH ĐỨC"
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-neutral-700">Mã số thuế (Modulo-11)</span>
                <input
                  type="text"
                  value={taxCode}
                  onChange={(e) => setTaxCode(e.target.value)}
                  placeholder="0109887765"
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-mono"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-neutral-700">Chi nhánh</span>
                <input
                  type="text"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder="CN Hai Bà Trưng"
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2"
                />
              </label>
            </div>

            <label className="block text-xs">
              <span className="font-semibold text-neutral-700">Ghi chú / Link sao kê đối chiếu gửi Kiểm duyệt viên</span>
              <input
                type="text"
                value={proofNote}
                onChange={(e) => setProofNote(e.target.value)}
                placeholder="VD: Đồng bộ TK nhận tiền cọc đặt sân trực tiếp từ user..."
                className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2"
              />
            </label>

            <div className="flex justify-end gap-2">
              <ActionButton type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
                Hủy
              </ActionButton>
              <ActionButton type="submit" variant="forest" size="sm" disabled={submitting}>
                {submitting ? 'Đang gửi kiểm duyệt...' : 'Gửi sang MODERATOR xác thực KYC'}
              </ActionButton>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Request History */}
      {bankRequests.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-neutral-500">
            Lịch sử Setting &amp; Xác thực KYC Ngân hàng ({bankRequests.length})
          </div>
          <div className="space-y-2 text-xs">
            {bankRequests.slice(0, 5).map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] px-4 py-3"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#0F172A]">{req.requestCode}</span>
                    <span className="font-bold text-[#16422C]">
                      {req.bankCode} · {req.bankAccountNumber} ({req.bankAccountHolder})
                    </span>
                    <span className="rounded-full bg-white border border-neutral-200 px-2 py-0.5 text-[10px] font-bold text-neutral-700">
                      Match Score: {req.holderMatchScore}/100
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    CCCD đại diện: {req.maskedRepresentativeCccd} ({req.representativeName})
                    {req.reviewNote ? ` · Phản hồi Mod: "${req.reviewNote}"` : ''}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold ${
                    req.status === 'APPROVED'
                      ? 'bg-emerald-100 text-emerald-800'
                      : req.status === 'REJECTED'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {req.status === 'APPROVED' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : req.status === 'REJECTED' ? (
                    <XCircle className="h-3.5 w-3.5" />
                  ) : (
                    <Clock3 className="h-3.5 w-3.5" />
                  )}
                  {req.status === 'APPROVED'
                    ? 'Đã duyệt KYC'
                    : req.status === 'REJECTED'
                      ? 'Từ chối'
                      : 'Chờ Moderator duyệt'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

