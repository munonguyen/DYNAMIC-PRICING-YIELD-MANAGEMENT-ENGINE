import React from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Mail, Phone, RefreshCw, ShieldCheck, UserCheck } from 'lucide-react';
import type { AppPageId } from '@shared/types/marketplace';

interface PublicPolicyAndContactSectionProps {
  onNavigate: (page: AppPageId) => void;
}

const PUBLIC_PRICING_TIERS = [
  {
    sportVi: 'Cầu lông (thảm Yonex chuẩn BWF)',
    sportEn: 'Badminton (BWF Yonex Mat)',
    durationVi: '60 phút',
    durationEn: '60 mins',
    rangeVi: '95.000đ – 220.000đ / giờ',
    rangeEn: '95,000 – 220,000 VND / hr',
    baseVi: '140.000đ',
    baseEn: '140,000 VND',
    depositVi: '30% hoặc trả đủ / tại sân',
    depositEn: '30% deposit, full online, or at venue',
  },
  {
    sportVi: 'Pickleball (chuẩn thi đấu / mái che)',
    sportEn: 'Pickleball (Tournament / Covered)',
    durationVi: '60 phút',
    durationEn: '60 mins',
    rangeVi: '120.000đ – 420.000đ / giờ',
    rangeEn: '120,000 – 420,000 VND / hr',
    baseVi: '200.000đ – 280.000đ',
    baseEn: '200,000 – 280,000 VND',
    depositVi: '35% – 40% hoặc trả đủ',
    depositEn: '35% – 40% deposit or full online',
  },
  {
    sportVi: 'Quần vợt / Tennis (Acrylic US Open)',
    sportEn: 'Tennis (US Open Acrylic)',
    durationVi: '60 phút',
    durationEn: '60 mins',
    rangeVi: '210.000đ – 460.000đ / giờ',
    rangeEn: '210,000 – 460,000 VND / hr',
    baseVi: '310.000đ',
    baseEn: '310,000 VND',
    depositVi: '40% hoặc trả đủ',
    depositEn: '40% deposit or full online',
  },
  {
    sportVi: 'Bóng đá 7v7 (cỏ nhân tạo FIFA Quality Pro)',
    sportEn: '7v7 Football (FIFA Quality Pro Turf)',
    durationVi: '90 phút',
    durationEn: '90 mins',
    rangeVi: '520.000đ – 1.180.000đ / ca',
    rangeEn: '520,000 – 1,180,000 VND / slot',
    baseVi: '780.000đ',
    baseEn: '780,000 VND',
    depositVi: '35% hoặc trả đủ / tại sân',
    depositEn: '35% deposit, full online, or at venue',
  },
];

/** Public pricing schedule, refund policy, and project owner contact disclosure on the storefront homepage. */
export const PublicPolicyAndContactSection: React.FC<PublicPolicyAndContactSectionProps> = ({
  onNavigate,
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language?.toLowerCase().startsWith('en');

  return (
    <section
      id="public-pricing-and-contact"
      className="border-t border-neutral-200/80 bg-[#F8FAFC] py-10 sm:py-16"
    >
      <div className="mx-auto max-w-[1400px] space-y-6 px-4 sm:space-y-10 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-xs font-semibold text-[#16422C]">
              {isEn ? 'Transparent Pricing & Policies' : 'Minh bạch Giá, Hoàn tiền & Pháp lý'}
            </span>
            <h2 className="mt-2.5 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
              {isEn
                ? 'Public Court Pricing, Refund Policy & Project Contact'
                : 'Bảng Giá Thuê Sân Công Khai, Chính Sách Hoàn Tiền & Liên Hệ'}
            </h2>
            <p className="mt-1.5 max-w-3xl text-sm text-neutral-600">
              {isEn
                ? 'Rates are locked for 10 minutes upon hold creation with zero hidden fees. Online payments run through payOS or pay-at-venue where enabled.'
                : 'Giá thuê được khóa trong 10 phút khi giữ sân và hiển thị rõ tỷ lệ cọc, hoàn hủy trước khi thanh toán qua payOS hoặc thanh toán trực tiếp tại sân.'}
            </p>
          </div>
          <div className="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap">
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('terms');
              }}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition hover:border-[#0284C7] hover:text-[#0284C7]"
            >
              <FileText className="h-3.5 w-3.5 shrink-0" />
              {isEn ? 'Terms & Refund Policy' : 'Điều khoản & Hoàn tiền'}
            </a>
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('privacy');
              }}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition hover:border-[#0284C7] hover:text-[#0284C7]"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              {isEn ? 'Privacy Policy' : 'Chính sách bảo mật'}
            </a>
          </div>
        </div>

        <div className="grid gap-3 sm:hidden">
          {PUBLIC_PRICING_TIERS.map((row) => (
            <article key={row.sportVi} className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs">
              <h3 className="text-sm font-bold leading-relaxed text-[#0F172A]">
                {isEn ? row.sportEn : row.sportVi}
              </h3>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-neutral-100 pt-3 text-sm">
                <div className="col-span-2 min-w-0">
                  <dt className="text-xs text-neutral-500">{isEn ? 'Public Price Range' : 'Bảng giá công khai'}</dt>
                  <dd className="mt-1 font-semibold tabular-nums text-[#16422C]">{isEn ? row.rangeEn : row.rangeVi}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-neutral-500">{isEn ? 'Slot Duration' : 'Thời lượng ca'}</dt>
                  <dd className="mt-1 font-medium text-neutral-700">{isEn ? row.durationEn : row.durationVi}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-neutral-500">{isEn ? 'Base Rate' : 'Giá cơ sở'}</dt>
                  <dd className="mt-1 font-medium tabular-nums text-neutral-700">{isEn ? row.baseEn : row.baseVi}</dd>
                </div>
                <div className="col-span-2 min-w-0">
                  <dt className="text-xs text-neutral-500">{isEn ? 'Deposit / Payment' : 'Đặt cọc / Thanh toán'}</dt>
                  <dd className="mt-1 text-neutral-700">{isEn ? row.depositEn : row.depositVi}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>

        <div className="hidden overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xs sm:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  <th className="px-5 py-3.5">{isEn ? 'Sport / Facility Type' : 'Bộ môn / Loại sân'}</th>
                  <th className="px-5 py-3.5">{isEn ? 'Slot Duration' : 'Thời lượng ca'}</th>
                  <th className="px-5 py-3.5">{isEn ? 'Public Price Range' : 'Bảng giá công khai'}</th>
                  <th className="px-5 py-3.5">{isEn ? 'Base Rate' : 'Giá cơ sở'}</th>
                  <th className="px-5 py-3.5">{isEn ? 'Deposit / Payment' : 'Đặt cọc / Thanh toán'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-neutral-700">
                {PUBLIC_PRICING_TIERS.map((row) => (
                  <tr key={row.sportVi} className="hover:bg-neutral-50/70">
                    <td className="px-5 py-3.5 font-semibold text-[#0F172A]">
                      {isEn ? row.sportEn : row.sportVi}
                    </td>
                    <td className="px-5 py-3.5">{isEn ? row.durationEn : row.durationVi}</td>
                    <td className="px-5 py-3.5 font-semibold text-[#16422C]">{isEn ? row.rangeEn : row.rangeVi}</td>
                    <td className="px-5 py-3.5">{isEn ? row.baseEn : row.baseVi}</td>
                    <td className="px-5 py-3.5">{isEn ? row.depositEn : row.depositVi}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs sm:p-6">
            <div className="flex items-start gap-2 text-sm font-bold text-[#0F172A]">
              <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-[#0284C7]" />
              <span>
                {isEn
                  ? 'Rescheduling, Cancellation & Refund Policy'
                  : 'Chính sách đổi lịch, hủy đơn & hoàn tiền'}
              </span>
            </div>
            <ul className="mt-3.5 space-y-2 text-sm leading-relaxed text-neutral-600">
              <li>
                {isEn
                  ? '• Unpaid holds (HELD) expire automatically after 10 minutes with zero charge.'
                  : '• Đơn giữ chỗ chưa thanh toán (HELD) tự hủy sau 10 phút và không phát sinh phí.'}
              </li>
              <li>
                {isEn
                  ? '• 100% deposit/payment refund or free rescheduling if a court closes due to maintenance or severe weather.'
                  : '• Hoàn tiền 100% tiền cọc/thanh toán hoặc hỗ trợ đổi khung giờ miễn phí nếu sân bảo trì hoặc mưa bão không thể thi đấu.'}
              </li>
              <li>
                {isEn
                  ? '• Standard cancellations follow the venue policy snapshot at checkout; refund requests are logged within 24h and settled in 1–5 business days.'
                  : '• Hủy trước giờ chơi theo chính sách cụm sân ghi nhận tại checkout; yêu cầu hoàn tiền được tiếp nhận trong 24 giờ và đối soát về tài khoản trong 1–5 ngày làm việc.'}
              </li>
            </ul>
          </div>

          <div className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs sm:p-6">
            <div className="flex items-start gap-2 text-sm font-bold text-[#0F172A]">
              <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16422C]" />
              <span>
                {isEn
                  ? 'Responsible Person & Official Support Contact'
                  : 'Thông tin cá nhân chịu trách nhiệm & Liên hệ hỗ trợ'}
              </span>
            </div>
            <div className="mt-3.5 space-y-2.5 text-sm text-neutral-600">
              <p>
                <strong className="text-[#0F172A]">
                  {isEn ? 'Project Owner / Operator:' : 'Cá nhân chịu trách nhiệm:'}
                </strong>{' '}
                Nguyễn Thế Nam (ArenaPulse — arenapulse.online)
              </p>
              <p className="flex min-w-0 items-start gap-2">
                <Mail className="mt-3 h-4 w-4 shrink-0 text-[#0284C7]" />
                <span className="min-w-0">
                  <strong className="text-[#0F172A]">Email:</strong>{' '}
                  <a
                    href="mailto:munonguyen2005@gmail.com"
                    className="inline-block min-h-11 max-w-full break-all py-2.5 align-middle font-medium text-[#0284C7] hover:underline"
                  >
                    munonguyen2005@gmail.com
                  </a>
                </span>
              </p>
              <p className="flex min-w-0 items-start gap-2">
                <Phone className="mt-3 h-4 w-4 shrink-0 text-[#16422C]" />
                <span>
                  <strong className="text-[#0F172A]">
                    {isEn ? 'Phone:' : 'Số điện thoại:'}
                  </strong>{' '}
                  <a href="tel:0373457169" className="inline-block min-h-11 py-2.5 align-middle font-medium text-[#16422C] hover:underline">
                    0373457169
                  </a>
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

