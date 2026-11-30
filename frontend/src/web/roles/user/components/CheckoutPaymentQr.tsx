import { useEffect, useState } from 'react';
import { Clock3, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { BookingPaymentStatus } from '@shared/types/marketplace';
import { formatVnd } from '@shared/api/marketplaceApi';
import { PaymentMethodLogo } from '@shared/components/ui/PaymentMethodLogo';

interface CheckoutPaymentQrProps {
  qr: NonNullable<BookingPaymentStatus['paymentQr']>;
  provider?: BookingPaymentStatus['provider'];
  amount: number;
  reference: string;
  isBalance?: boolean;
}

export function CheckoutPaymentQr({ qr, provider, amount, reference, isBalance = false }: CheckoutPaymentQrProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const seconds = Math.ceil((Date.parse(qr.holdUntil) - now) / 1000);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return <p className="text-sm text-amber-900" role="status">
      {isBalance ? 'Mã thanh toán đã hết hạn.' : 'Đã hết thời gian giữ sân.'} Vui lòng dừng quét mã.
    </p>;
  }
  const timeLeft = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const { transfer } = qr;
  const resolvedProvider = provider ?? (transfer ? 'VIETQR_NAPAS' : 'MOMO_WALLET');
  const gateway =
    resolvedProvider === 'VIETQR_NAPAS'
      ? 'VietQR'
      : resolvedProvider === 'VNPAY_ESCROW'
        ? 'VNPAY'
        : qr.sandbox
          ? 'MoMo Test'
          : 'MoMo';

  return (
    <section aria-label="Quét QR thanh toán" className="mt-5 rounded-3xl border border-neutral-200 bg-[#F8FAF8] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-[#16422C]">
          <PaymentMethodLogo code={resolvedProvider} size={28} />
          QR thanh toán {gateway}
        </h4>
        <p className="flex items-center gap-1.5 text-xs text-neutral-700">
          <Clock3 aria-hidden="true" className="h-4 w-4" />
          {isBalance ? 'Mã còn hạn' : 'Còn giữ sân'} <span className="font-semibold tabular-nums">{timeLeft}</span>
        </p>
      </div>
      <div className="my-4 flex justify-center">
        <div className="w-full max-w-[250px] rounded-xl border border-neutral-200 bg-white p-2.5">
          <QRCodeSVG value={qr.payload} size={226} marginSize={4} level="M"
            className="block h-auto w-full" title={`Mã QR thanh toán ${gateway}`} />
        </div>
      </div>
      <p className="text-center text-xl font-semibold tabular-nums text-[#16422C]">{formatVnd(amount)}</p>
      <p className="mt-2 text-center text-sm text-neutral-700">
        {transfer
          ? qr.sandbox
            ? 'Dùng Test Callback của VietQR để mô phỏng giao dịch Ký quỹ này.'
            : 'Quét mã bằng ứng dụng ngân hàng. Tiền được tạm giữ an toàn tại Tài khoản Ký quỹ ArenaPulse.'
          : resolvedProvider === 'VNPAY_ESCROW'
            ? 'Quét mã QR hoặc bấm nút bên dưới để hoàn tất thanh toán qua Cổng Ký quỹ VNPAY.'
            : `Mở ứng dụng ${gateway}, chọn quét mã rồi xác nhận số tiền trong ứng dụng.`}
      </p>
      {resolvedProvider === 'VNPAY_ESCROW' && qr.payload.startsWith('http') && (
        <div className="mt-3 flex justify-center">
          <a
            href={qr.payload}
            className="inline-flex items-center justify-center rounded-full bg-[#16422C] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0F172A] transition"
          >
            Mở cổng thanh toán VNPAY →
          </a>
        </div>
      )}
      {qr.sandbox && (
        <p className="mt-2 text-center text-xs font-medium text-amber-900">
          {transfer
            ? 'Sandbox VietQR · Không chuyển tiền thật.'
            : resolvedProvider === 'VNPAY_ESCROW'
              ? 'Sandbox VNPAY · Dùng thẻ test / VNPAY Sandbox.'
              : 'Giao dịch thử nghiệm. Dùng ví MoMo Test.'}
        </p>
      )}
      {transfer && (
        <dl className="mt-4 space-y-2 rounded-xl border border-neutral-200 bg-white p-3 text-xs">
          <div className="mb-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-[11px] text-emerald-900 space-y-0.5">
            <div className="flex items-center gap-1.5 font-bold text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              Ký quỹ Bảo lãnh ArenaPulse (Shopee Guarantee)
            </div>
            <div>
              {transfer.lessorBankVerified
                ? `Tiền chuyển vào STK Ký quỹ Hệ thống ArenaPulse bên dưới để tạm giữ an toàn; chỉ giải ngân về STK đã KYC của đối tác (${transfer.lessorBankName || transfer.lessorBankCode}) sau khi bạn check-in nhận sân.`
                : 'Tiền chuyển vào Tài khoản Ký quỹ Hệ thống ArenaPulse bên dưới để bảo vệ quyền hoàn cọc 100% nếu sân sự cố.'}
            </div>
          </div>
          <div><dt className="text-neutral-600">Ngân hàng ký quỹ nhận</dt><dd>{transfer.bankName || transfer.bankCode}</dd></div>
          <div><dt className="text-neutral-600">Chủ tài khoản ký quỹ</dt><dd>{transfer.accountName}</dd></div>
          <div><dt className="text-neutral-600">Số tài khoản nhận</dt><dd className="select-all font-mono font-semibold">{transfer.virtualAccount || transfer.bankAccount}</dd></div>
          <div><dt className="text-neutral-600">Nội dung chuyển khoản</dt><dd className="select-all break-all font-mono font-semibold">{transfer.content}</dd></div>
        </dl>
      )}
      <p className="mt-3 break-all border-t border-neutral-200 pt-3 text-xs text-neutral-600">
        Mã giao dịch <span className="font-mono font-semibold">{reference}</span>
      </p>
    </section>
  );
}
