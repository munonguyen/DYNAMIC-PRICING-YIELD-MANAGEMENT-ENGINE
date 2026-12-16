import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CircleCheck, Plus, Trophy, X } from 'lucide-react';
import { newsEventsApi } from '@shared/api/newsEventsApi';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { CupEntry, CupReceipt, CupStatus, NewsArticleItem } from '@shared/types/marketplace';
import { formatEventDateTimeVn, formatEventVnd, registrationOpen } from './newsEventHelpers';

export function EntryDetails({ receipt, lang, question }: { receipt: CupReceipt; lang: string; question?: string | null }) {
  const { t } = useTranslation();
  const { entry } = receipt;
  return <div className="venue-receipt">
    <strong>{entry.teamName || (entry.players[0]?.name ?? '')}</strong>
    <small>{t('news.cup.submitted')} {formatEventDateTimeVn(receipt.submittedAt, lang)}</small>
    {receipt.consentedAt && <small>{t('news.cup.consentAudit')} {formatEventDateTimeVn(receipt.consentedAt, lang)}{receipt.consentVersion && ' · ' + receipt.consentVersion}</small>}
    <div>{entry.phone} · {entry.email}</div>
    <ol>{entry.players.map((player,i) => <li key={i}>{i === 0 && entry.teamName && <b>{t('news.cup.leader')} · </b>}{player.name}{player.position && ' · ' + player.position}</li>)}</ol>
    {entry.answer && <p><b>{question}</b> {entry.answer}</p>}
  </div>;
}

export function TournamentEntry({ item, lang, preview, detail = false }: {
  item: NewsArticleItem; lang: string; preview: boolean; detail?: boolean;
}) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const ev = item.event!;
  const form = ev.registration!;
  const signedIn = preview || !!marketplaceApi.getAccessToken();
  const [count, setCount] = useState(form.minPlayers);
  const [status, setStatus] = useState<CupStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [opened, setOpened] = useState(false);
  const [retry, setRetry] = useState(0);
  const mine = status?.mine;
  const used = status?.registered ?? ev.registered ?? 0;
  const open = registrationOpen({ ...ev, registered: used }, Date.now());
  const canWithdraw = ev.status === 'CANCELLED' || Date.now() < Date.parse(ev.registrationDeadline || ev.startsAt);
  const team = form.mode === 'TEAM';
  const fee = ev.participationFeeVnd === 0 ? t('news.events.freeEntry') : formatEventVnd(ev.participationFeeVnd, lang);
  useEffect(() => {
    if (!signedIn || preview || (!opened && !detail)) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    newsEventsApi.status(item.slug, controller.signal).then(data => {
      if (!controller.signal.aborted) setStatus(data);
    }).catch(() => { if (!controller.signal.aborted) setError(t('news.cup.error')); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [signedIn, preview, opened, detail, retry, item.slug, t]);

  async function save(entry?: CupEntry) {
    setError('');
    setLoading(true);
    try {
      const next = preview ? { registered: (ev.registered ?? 0) + (entry ? 1 : 0), mine: entry ? { submittedAt: new Date().toISOString(), consentedAt: new Date().toISOString(), consentVersion: 'venue-tournament-entry-v1', entry } : null }
        : entry ? await newsEventsApi.register(item.slug, entry) : await newsEventsApi.withdraw(item.slug);
      setStatus(next);
      setConfirm(false);
      dialog.current?.scrollTo(0,0);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('news.cup.error'));
    } finally { setLoading(false); }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    const data = new FormData(e.currentTarget);
    const field = (key: string) => String(data.get(key) ?? '').trim();
    void save({ phone: field('phone').replace(/[ .()-]/g, ''), email: field('email'), teamName: team ? field('team') : null,
      answer: field('answer'), consent: data.has('consent'),
      players: Array.from({length:count}, (_,i) => ({ name: field('player'+i), position: field('position'+i) })) });
  }
  const sample = (value: string) => preview ? value : '';
  return <>
    <button type="button" className="sports-demo-action" onClick={() => { setOpened(true); dialog.current?.showModal(); }}>
      {mine ? t('news.cup.saved') : t(preview ? 'news.desk.tryRegister' : 'news.board.register')}<ArrowRight size={15} aria-hidden />
    </button>
    <dialog className="sports-demo-dialog venue-entry" ref={dialog} aria-labelledby={id}
      onCancel={e => { if (loading) e.preventDefault(); }} onClose={() => { setConfirm(false); setOpened(false); setError(''); }}>
      <header><strong><Trophy size={17} />{t(preview ? 'news.desk.preview' : 'news.cup.form')}</strong>
        <button type="button" disabled={loading} aria-label={t('news.desk.dismiss')} onClick={() => dialog.current?.close()}><X size={18} /></button></header>
      <h2 id={id}>{item.title}</h2>
      <p>{ev.venueName} · {ev.format} · {t('news.cup.' + form.mode)}</p>
      <p>{formatEventDateTimeVn(ev.startsAt, lang)}{fee && ' · ' + fee}</p>
      <p>{t('news.cup.places',{used, total:ev.capacity})}</p>
      {preview && <p className="sports-demo-notice">{t('news.desk.demoNotice')} {t('news.cup.sample')}</p>}
      {loading && <p role="status">{t('news.loadingList')}</p>}
      {!signedIn ? <a className="sports-demo-action" href="/login">{t('news.cup.login')}</a>
        : !preview && !status ? !loading && <button className="sports-demo-action" onClick={() => setRetry(r=>r+1)}>{t('news.retry')}</button>
        : mine ? <>
          <h3 role="status"><CircleCheck size={19} />{t(preview ? 'news.desk.demoDone' : 'news.cup.saved')}</h3>
          <EntryDetails receipt={mine} question={form.question} lang={lang} />
          {canWithdraw && <button className="venue-withdraw" disabled={loading} onClick={() => confirm || preview ? void save() : setConfirm(true)}>
            {t(preview ? 'news.desk.resetDemo' : confirm ? 'news.cup.confirm' : 'news.cup.withdraw')}
          </button>}
        </> : !open ? <p className="sports-demo-notice">{t('news.cup.closed')}</p> :
        <form onSubmit={submit}>
          <h3>{t('news.cup.' + form.mode)}{team && ' · ' + t('news.cup.teamSize',{min:form.minPlayers,max:form.maxPlayers})}</h3>
          {team && <label>{t('news.cup.team')}<input required name="team" maxLength={100} defaultValue={sample('FC Mây Xanh')} /></label>}
          <label>{t(team ? 'news.cup.captain' : 'news.cup.player')}<input name="player0" required maxLength={100} defaultValue={sample('Minh An')} /></label>
          <div className="venue-pair">
            <label>{t('news.cup.phone')}<input type="tel" inputMode="tel" name="phone" required maxLength={30} onChange={e => { const value = e.currentTarget.value.replace(/[ .()-]/g, ''); e.currentTarget.setCustomValidity(/^\+?\d{8,15}$/.test(value) ? '' : t('news.cup.phoneHint')); }} title={t('news.cup.phoneHint')} defaultValue={sample('0900000000')} /></label>
            <label>{t('news.cup.email')}<input type="email" required name="email" maxLength={200} defaultValue={sample('demo@example.test')} /></label>
          </div>
          {team && <label>{t('news.cup.position')}<input name="position0" maxLength={60} defaultValue={sample('10')} /></label>}
          {Array.from({length:count-1}, (_,k) => <div key={k} className={team ? 'venue-pair' : ''}>
            <label>{t('news.cup.partner')} {k+2}<input required name={'player'+(k+1)} maxLength={100} defaultValue={sample(['Bảo Nam','Hoàng Hà','Phương Chi','Thanh Tú','Gia Huy','Đức Long'][k] ?? 'Player '+(k+2))} /></label>
            {team && <label>{t('news.cup.position')}<input name={'position'+(k+1)} maxLength={60} /></label>}
          </div>)}
          <div className="venue-actions">
            {count < form.maxPlayers && <button type="button" onClick={() => setCount(count+1)}><Plus size={14}/>{t('news.cup.add')}</button>}
            {count > form.minPlayers && <button type="button" onClick={() => setCount(count-1)}>{t('news.cup.remove')}</button>}
          </div>
          {form.question && <label>{form.question}<input name="answer" required maxLength={500} defaultValue={sample('ArenaPulse')} /></label>}
          <p>{t('news.cup.private')}</p>
          {!preview && <label className="venue-check"><input required name="consent" type="checkbox" />{t('news.cup.consent')}</label>}
          <button type="submit" disabled={loading} className="sports-demo-action">{t(preview ? 'news.desk.confirmDemo' : 'news.cup.submit')}</button>
        </form>}
      {error && <p role="alert">{error}</p>}
    </dialog>
  </>;
}
