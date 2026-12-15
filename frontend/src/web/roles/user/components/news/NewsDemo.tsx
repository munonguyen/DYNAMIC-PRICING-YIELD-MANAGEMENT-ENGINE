import { useTranslation } from 'react-i18next';
import { ArrowRight, FlaskConical } from 'lucide-react';

export function DemoBanner() {
  const { t } = useTranslation();
  return (
    <div className="sports-demo-banner">
      <strong><FlaskConical size={16} aria-hidden />{t('news.desk.preview')}</strong>
      <span>{t('news.desk.previewNote')}</span>
      <a href={location.pathname}>{t('news.desk.exitDemo')}<ArrowRight size={15} aria-hidden /></a>
    </div>
  );
}
