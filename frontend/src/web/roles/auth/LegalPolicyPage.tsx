import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, FileText, Globe, ShieldCheck } from 'lucide-react';
import { ArenaPulseLogo } from '@shared/components/ui/ArenaPulseLogo';
import type { LegalDocTab } from '@shared/components/auth/LegalPolicyModal';

interface LegalSection {
  heading: string;
  body: string;
}

interface LegalPolicyPageProps {
  activeDoc: LegalDocTab;
  onSelectDoc: (doc: LegalDocTab) => void;
  onBackHome: () => void;
}

/** Public standalone page serving ArenaPulse Terms of Use (/terms) and Privacy Policy (/privacy). */
export const LegalPolicyPage: React.FC<LegalPolicyPageProps> = ({
  activeDoc,
  onSelectDoc,
  onBackHome,
}) => {
  const { t } = useTranslation();

  const rawSections = t(
    activeDoc === 'terms' ? 'auth.legalConsent.termsSections' : 'auth.legalConsent.privacySections',
    { returnObjects: true }
  );
  const sections: LegalSection[] = Array.isArray(rawSections)
    ? rawSections.filter(
        (item): item is LegalSection =>
          Boolean(item && typeof item === 'object' && 'heading' in item && 'body' in item)
      )
    : [];

  return (
    <section className="mx-auto max-w-4xl px-4 py-10 sm:px-8 sm:py-14">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] shadow-xs transition hover:border-neutral-300 hover:bg-neutral-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('nav.home')}
        </button>

        <div className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-600">
          <Globe className="h-3.5 w-3.5 text-[#0284C7]" />
          <span>arenapulse.online</span>
        </div>
      </div>

      <div className="overflow-hidden rounded-3xl border border-neutral-200/90 bg-white shadow-sm">
        <div className="border-b border-neutral-100 bg-gradient-to-br from-[#F8FAFC] via-white to-[#EFF6FF]/60 px-6 py-7 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <ArenaPulseLogo variant="dark" size="sm" />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF6FF] px-3 py-1 text-xs font-semibold text-[#0284C7]">
              {activeDoc === 'terms' ? (
                <FileText className="h-3.5 w-3.5" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              {t('auth.legalConsent.modalBadge')}
            </span>
          </div>

          <h1 className="mt-5 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            {activeDoc === 'terms'
              ? t('auth.legalConsent.termsTitle')
              : t('auth.legalConsent.privacyTitle')}
          </h1>
          <p className="mt-1.5 text-xs text-neutral-500">
            {t('auth.legalConsent.updatedAt')} {t('footer.tagline')}
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                onSelectDoc('terms');
              }}
              className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                activeDoc === 'terms'
                  ? 'bg-[#0284C7] text-white shadow-xs'
                  : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 hover:text-[#0F172A]'
              }`}
            >
              {t('auth.legalConsent.termsLink')}
            </a>
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onSelectDoc('privacy');
              }}
              className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                activeDoc === 'privacy'
                  ? 'bg-[#0284C7] text-white shadow-xs'
                  : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 hover:text-[#0F172A]'
              }`}
            >
              {t('auth.legalConsent.privacyLink')}
            </a>
          </div>
        </div>

        <div className="space-y-5 px-6 py-7 sm:px-8 sm:py-8">
          <article className="rounded-2xl border border-[#0284C7]/20 bg-[#EFF6FF]/50 p-5">
            <h2 className="text-base font-semibold text-[#0F172A]">
              Đơn vị / Cá nhân chịu trách nhiệm &amp; Liên hệ (Responsible Owner)
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-neutral-700">
              Dự án <strong>ArenaPulse</strong> (https://arenapulse.online) do{' '}
              <strong>Nguyễn Thế Nam</strong> chịu trách nhiệm phát triển và hỗ trợ người dùng.
              Email: <a href="mailto:munonguyen2005@gmail.com" className="font-semibold text-[#0284C7] hover:underline">munonguyen2005@gmail.com</a> · Số điện thoại:{' '}
              <a href="tel:0373457169" className="font-semibold text-[#0284C7] hover:underline">0373457169</a>.
            </p>
          </article>

          {activeDoc === 'terms' && (
            <article className="rounded-2xl border border-neutral-200 bg-white p-5">
              <h2 className="text-base font-semibold text-[#0F172A]">
                Bảng giá công khai &amp; Chính sách đổi trả / hoàn tiền
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                Giá thuê sân công khai theo ca (60–90 phút): Cầu lông 95.000đ–220.000đ/giờ (cọc 30%),
                Pickleball 120.000đ–420.000đ/giờ (cọc 35%–40%), Tennis 210.000đ–460.000đ/giờ (cọc 40%),
                Bóng đá 7v7 520.000đ–1.180.000đ/ca (cọc 35%). Hỗ trợ thanh toán qua payOS hoặc trực tiếp tại sân.
                Đơn giữ chỗ 10 phút chưa thanh toán tự hủy không mất phí; hoàn tiền 100% khi sân bảo trì hoặc mưa bão không thể thi đấu,
                xử lý đối soát hoàn tiền trong 1–5 ngày làm việc.
              </p>
            </article>
          )}

          {sections.map((section) => (
            <article
              key={section.heading}
              className="rounded-2xl border border-neutral-100 bg-[#F8FAFC]/70 p-5"
            >
              <h2 className="text-base font-semibold text-[#0F172A]">{section.heading}</h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600">{section.body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};

