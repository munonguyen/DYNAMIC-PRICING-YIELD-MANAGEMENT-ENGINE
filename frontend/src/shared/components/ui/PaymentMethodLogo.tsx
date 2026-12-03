import type { CheckoutProvider } from '@shared/types/marketplace';

interface PaymentMethodLogoProps {
  code?: CheckoutProvider | null;
  size?: number;
  decorative?: boolean;
}

export function PaymentMethodLogo({ code, size = 36, decorative = true }: PaymentMethodLogoProps) {
  if (code !== 'PAYOS') return null;
  return <span aria-hidden={decorative || undefined} className="inline-flex shrink-0 items-center font-bold text-[#16422C]"
    style={{ minHeight: Math.max(30, size), fontSize: Math.max(16, size * 0.55) }}>payOS</span>;
}
