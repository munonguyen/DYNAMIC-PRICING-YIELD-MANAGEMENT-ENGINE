import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CircleCheck, FlaskConical, Trophy, X } from 'lucide-react';
import type { NewsArticleItem } from '@shared/types/marketplace';
import { formatEventDateTimeVn, formatEventVnd } from './newsEventHelpers';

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

export function DemoRegistration({ item, lang }: { item: NewsArticleItem; lang: string }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [confirmed, setConfirmed] = useState(false);
  const event = item.event;
  if (!event) return null;
  const fee = event.participationFeeVnd === 0 ? t('news.events.freeEntry') : formatEventVnd(event.participationFeeVnd, lang);
  return <>
    <button type="button" className="sports-demo-action" onClick={() => dialog.current?.showModal()}>
      {t('news.desk.tryRegister')}<ArrowRight size={15} aria-hidden />
    </button>
    <dialog ref={dialog} className="sports-demo-dialog" aria-labelledby={heading} onClose={() => setConfirmed(false)}>
      <header>
        <strong><FlaskConical size={16} aria-hidden />{t('news.desk.preview')}</strong>
        <button type="button" aria-label={t('news.desk.dismiss')} onClick={() => dialog.current?.close()}><X size={18} aria-hidden /></button>
      </header>
      {confirmed ? <CircleCheck size={32} aria-hidden /> : <Trophy size={32} aria-hidden />}
      <h2 id={heading} aria-live="polite">{confirmed ? t('news.desk.demoDone') : item.title}</h2>
      {confirmed && <b>{item.title}</b>}
      <p>{event.venueName} · {event.format}</p>
      <p>{formatEventDateTimeVn(event.startsAt, lang)} · {fee}</p>
      <p className="sports-demo-notice">{t('news.desk.demoNotice')}</p>
      <button type="button" className="sports-demo-action" onClick={() => setConfirmed(!confirmed)}>
        {t(confirmed ? 'news.desk.resetDemo' : 'news.desk.confirmDemo')}
      </button>
    </dialog>
  </>;
}
