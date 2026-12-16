import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Ban,
  Eye,
  Image as ImageIcon,
  Info,
  Pencil,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import type {
  CupRules,
  NewsArticleItem,
  NewsCategory,
  NewsLayout,
  NewsPublishingContext,
  PublishNewsArticle,
} from '@shared/types/marketplace';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';
import { DynamicNewsCard, EventStatusBadge } from './NewsEventCards';
import {
  buildDefaultFutureVnLocal,
  defaultLayoutForCategory,
  deriveEventTemporalStatus,
  EDITORIAL_CATEGORIES,
  EVENT_CATEGORIES,
  EVENT_LAYOUT_PRESETS,
  formatEventTimeWindowVn,
  isEventCategory,
  isSafeCoverImageUrl,
  isSafeExternalUrl,
  isoToVnDateTimeLocal,
  matchScore,
  MAX_EVENT_CAPACITY,
  MAX_EVENT_MONEY_VND,
  NEWS_COVER_PRESETS,
  resolveEffectiveLayout,
  vnDateTimeLocalToIso,
} from './newsEventHelpers';

import { sportCover, sportKey, vnDay, vnTime } from './sportsDesk';
import type { VenueDraft } from './VenueNewsBoard';

interface NewsEventComposerProps {
  draft: VenueDraft | null;
  selectedSport: string;
  sports: string[];
  context: NewsPublishingContext;
  authorName: string;
  lang: string;
  editingArticle: NewsArticleItem | null;
  submitting: boolean;
  serverError: string;
  onSubmit: (payload: PublishNewsArticle, editingSlug: string | null) => Promise<void>;
  onCancel: () => void;
}

function parseOptionalNonNegInt(raw: string): number | null | 'INVALID' {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return 'INVALID';
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return 'INVALID';
  return parsed;
}

export const NewsEventComposer: React.FC<NewsEventComposerProps> = ({
  context,
  draft,
  selectedSport,
  sports,
  authorName,
  lang,
  editingArticle,
  submitting,
  serverError,
  onSubmit,
  onCancel,
}) => {
  const { t } = useTranslation();

  const isEditingEvent = Boolean(editingArticle?.event);

  const allowedCategories = useMemo<NewsCategory[]>(() => {
    if (isEditingEvent && editingArticle) {
      return [editingArticle.category];
    }
    const list: NewsCategory[] = [];
    if (!editingArticle && context.venues.length > 0) {
      list.push(...EVENT_CATEGORIES);
    }
    if (context.canPublishEditorial) {
      list.push(...EDITORIAL_CATEGORIES);
    }
    return list;
  }, [context, editingArticle, isEditingEvent]);

  const initialCategory: NewsCategory = useMemo(() => {
    if (editingArticle && allowedCategories.includes(editingArticle.category)) {
      return editingArticle.category;
    }
    if (draft === 'registration') return 'TOURNAMENT';
    if (draft === 'notice') return 'NOTICE';
    if (draft === 'result' || draft === 'fixture') return 'MATCH';
    if (!context.canPublishEditorial && context.venues.length > 0) {
      return 'MATCH';
    }
    return allowedCategories[0] ?? 'MATCH';
  }, [editingArticle, allowedCategories, context, draft]);

  const [category, setCategory] = useState<NewsCategory>(initialCategory);
  const [layout, setLayout] = useState<NewsLayout>(() =>
    editingArticle ? resolveEffectiveLayout(editingArticle) : defaultLayoutForCategory(initialCategory)
  );
  const [title, setTitle] = useState<string>(() => editingArticle?.title ?? '');
  const [sapo, setSapo] = useState<string>(() => editingArticle?.sapo ?? '');
  const [heading, setHeading] = useState<string>(
    () =>
      editingArticle?.sections?.[0]?.heading ??
      (isEventCategory(initialCategory) ? t('news.events.eventDefaultHeading') : t('news.defaultHeading'))
  );
  const [body, setBody] = useState<string>(() =>
    editingArticle
      ? editingArticle.sections.flatMap((s) => s.paragraphs).join('\n\n')
      : ''
  );
  const [quote, setQuote] = useState<string>(() => editingArticle?.pullQuote ?? '');
  const [coverImageUrl, setCoverImageUrl] = useState<string>(() => editingArticle?.coverImageUrl ?? '');

  // Event-specific state
  const [tenantId, setTenantId] = useState<string>(
    () => editingArticle?.event?.tenantId ?? context.venues[0]?.tenantId ?? ''
  );
  const [sportName, setSportName] = useState<string>(() => editingArticle?.event?.sportName ?? selectedSport);
  const [startsAtLocal, setStartsAtLocal] = useState<string>(() =>
    editingArticle?.event?.startsAt
      ? isoToVnDateTimeLocal(editingArticle.event.startsAt)
      : buildDefaultFutureVnLocal(draft === 'result' ? -1 : draft === 'notice' ? 0 : 24)
  );
  const [endsAtLocal, setEndsAtLocal] = useState<string>(() =>
    editingArticle?.event?.endsAt
      ? isoToVnDateTimeLocal(editingArticle.event.endsAt)
      : draft === 'result' ? isoToVnDateTimeLocal(new Date().toISOString()) : buildDefaultFutureVnLocal(26)
  );
  const [regDeadlineLocal, setRegDeadlineLocal] = useState<string>(() =>
    editingArticle?.event?.registrationDeadline
      ? isoToVnDateTimeLocal(editingArticle.event.registrationDeadline)
      : ''
  );
  const [teamA, setTeamA] = useState<string>(() => editingArticle?.event?.teamA ?? '');
  const [teamB, setTeamB] = useState<string>(() => editingArticle?.event?.teamB ?? '');
  const [scoreA, setScoreA] = useState('');
  const [scoreB, setScoreB] = useState('');
  const existing = editingArticle?.event;
  const [notifyFollowers, setNotifyFollowers] = useState(false);
  const [courtName, setCourtName] = useState(existing?.courtName ?? '');
  const [mode, setMode] = useState<CupRules['mode'] | 'EXTERNAL'>(existing?.registration?.mode ?? (existing ? 'EXTERNAL' : 'SINGLE'));
  const [minimum, setMinimum] = useState(existing?.registration?.minPlayers ?? 5);
  const [maximum, setMaximum] = useState(existing?.registration?.maxPlayers ?? 12);
  const [question, setQuestion] = useState(existing?.registration?.question ?? '');
  const [customMode, setCustomMode] = useState(false);
  useEffect(() => {
    if (existing || customMode || category !== 'TOURNAMENT') return;
    const teamSize = new Map([['bong da', 7], ['bong ro', 5], ['bong chuyen', 6]]).get(sportKey(sportName));
    setMode(teamSize ? 'TEAM' : 'SINGLE');
    if (teamSize) setMinimum(teamSize);
  }, [sportName, existing, customMode, category]);
  const native = category === 'TOURNAMENT' && mode !== 'EXTERNAL';
  const locked = !!existing?.registered;
  const [resultMode, setResultMode] = useState(draft === 'result');
  const [format, setFormat] = useState<string>(() => editingArticle?.event?.format ?? '');
  const [skillLevel, setSkillLevel] = useState<string>(() => editingArticle?.event?.skillLevel ?? '');
  const [capacityStr, setCapacityStr] = useState<string>(() =>
    typeof editingArticle?.event?.capacity === 'number' ? String(editingArticle.event.capacity) : ''
  );
  const [feeStr, setFeeStr] = useState<string>(() =>
    typeof editingArticle?.event?.participationFeeVnd === 'number'
      ? String(editingArticle.event.participationFeeVnd)
      : ''
  );
  const [prizeStr, setPrizeStr] = useState<string>(() =>
    typeof editingArticle?.event?.prizePoolVnd === 'number'
      ? String(editingArticle.event.prizePoolVnd)
      : ''
  );
  const [registrationUrl, setRegistrationUrl] = useState<string>(
    () => editingArticle?.event?.registrationUrl ?? ''
  );
  const [contactPhone, setContactPhone] = useState<string>(
    () => editingArticle?.event?.contactPhone ?? ''
  );
  const [eventStatus, setEventStatus] = useState<'SCHEDULED' | 'CANCELLED'>(
    () => editingArticle?.event?.status ?? 'SCHEDULED'
  );
  const [validationError, setValidationError] = useState<string>('');

  // Re-hydrate when editingArticle changes
  useEffect(() => {
    const nextCat = initialCategory;
    setCategory(nextCat);
    setLayout(
      editingArticle ? resolveEffectiveLayout(editingArticle) : defaultLayoutForCategory(nextCat)
    );
    setTitle(editingArticle?.title ?? '');
    setSapo(editingArticle?.sapo ?? '');
    setHeading(
      editingArticle?.sections?.[0]?.heading ??
        (isEventCategory(nextCat) ? t('news.events.eventDefaultHeading') : t('news.defaultHeading'))
    );
    setBody(
      editingArticle ? editingArticle.sections.flatMap((s) => s.paragraphs).join('\n\n') : ''
    );
    setQuote(editingArticle?.pullQuote ?? '');
    setCoverImageUrl(editingArticle?.coverImageUrl ?? '');
    setTenantId(editingArticle?.event?.tenantId ?? context.venues[0]?.tenantId ?? '');
    setSportName(editingArticle?.event?.sportName ?? selectedSport);
    setStartsAtLocal(
      editingArticle?.event?.startsAt
        ? isoToVnDateTimeLocal(editingArticle.event.startsAt)
        : buildDefaultFutureVnLocal(draft === 'result' ? -1 : draft === 'notice' ? 0 : 24)
    );
    setEndsAtLocal(
      editingArticle?.event?.endsAt
        ? isoToVnDateTimeLocal(editingArticle.event.endsAt)
        : draft === 'result' ? isoToVnDateTimeLocal(new Date().toISOString()) : buildDefaultFutureVnLocal(26)
    );
    setRegDeadlineLocal(
      editingArticle?.event?.registrationDeadline
        ? isoToVnDateTimeLocal(editingArticle.event.registrationDeadline)
        : ''
    );
    setScoreA(String(editingArticle?.event?.teamAScore ?? ''));
    setScoreB(String(editingArticle?.event?.teamBScore ?? ''));
    setResultMode(draft === 'result' || editingArticle?.event?.teamAScore != null);
    setTeamA(editingArticle?.event?.teamA ?? '');
    setTeamB(editingArticle?.event?.teamB ?? '');
    setFormat(editingArticle?.event?.format ?? '');
    setSkillLevel(editingArticle?.event?.skillLevel ?? '');
    setCapacityStr(
      typeof editingArticle?.event?.capacity === 'number' ? String(editingArticle.event.capacity) : ''
    );
    setFeeStr(
      typeof editingArticle?.event?.participationFeeVnd === 'number'
        ? String(editingArticle.event.participationFeeVnd)
        : ''
    );
    setPrizeStr(
      typeof editingArticle?.event?.prizePoolVnd === 'number'
        ? String(editingArticle.event.prizePoolVnd)
        : ''
    );
    setCourtName(editingArticle?.event?.courtName ?? '');
    setMode(editingArticle?.event?.registration?.mode ?? (editingArticle?.event ? 'EXTERNAL' : 'SINGLE'));
    setMinimum(editingArticle?.event?.registration?.minPlayers ?? 5);
    setMaximum(editingArticle?.event?.registration?.maxPlayers ?? 12);
    setQuestion(editingArticle?.event?.registration?.question ?? '');
    setRegistrationUrl(editingArticle?.event?.registrationUrl ?? '');
    setContactPhone(editingArticle?.event?.contactPhone ?? '');
    setEventStatus(editingArticle?.event?.status ?? 'SCHEDULED');
    setValidationError('');
  }, [editingArticle, initialCategory, draft, selectedSport, context, t]);

  const isEvent = isEventCategory(category);
  const venueOptions = useMemo(() => {
    const base = context.venues.map((v) => ({
      value: v.tenantId,
      label: v.address ? `${v.name} — ${v.address}` : v.name,
    }));
    if (
      editingArticle?.event &&
      !base.some((opt) => opt.value === editingArticle.event!.tenantId)
    ) {
      base.unshift({
        value: editingArticle.event.tenantId,
        label: editingArticle.event.venueAddress
          ? `${editingArticle.event.venueName} — ${editingArticle.event.venueAddress}`
          : editingArticle.event.venueName,
      });
    }
    return base;
  }, [context.venues, editingArticle]);

  const selectedVenue = useMemo(() => {
    const fromContext = context.venues.find((v) => v.tenantId === tenantId);
    if (fromContext) return fromContext;
    if (editingArticle?.event && editingArticle.event.tenantId === tenantId) {
      return {
        tenantId: editingArticle.event.tenantId,
        name: editingArticle.event.venueName,
        address: editingArticle.event.venueAddress,
      };
    }
    return null;
  }, [context.venues, tenantId, editingArticle]);

  const postingResult = category === 'MATCH' && resultMode && eventStatus !== 'CANCELLED';
  const handleCategoryChange = (next: NewsCategory) => {
    if (isEditingEvent) return;
    if (next === 'NOTICE') {
      setRegDeadlineLocal(''); setSkillLevel(''); setCapacityStr(''); setFeeStr(''); setPrizeStr(''); setRegistrationUrl('');
    }
    setCategory(next);
    setValidationError('');
    if (isEventCategory(next)) {
      if (layout === 'EDITORIAL') {
        setLayout(defaultLayoutForCategory(next));
      } else if (next === 'MATCH' && layout === 'TOURNAMENT') {
        setLayout('MATCHDAY');
      } else if (next === 'TOURNAMENT' && layout === 'MATCHDAY') {
        setLayout('TOURNAMENT');
      }
      if (!tenantId && context.venues[0]) {
        setTenantId(context.venues[0].tenantId);
      }
    } else {
      setLayout('EDITORIAL');
    }
  };

  const quickResult = postingResult && !editingArticle;
  const endIso = vnDateTimeLocalToIso(endsAtLocal);
  const autoTitle = postingResult && teamA.trim() && teamB.trim() && scoreA && scoreB
    ? [teamA.trim().slice(0, 92), Number(scoreA), '–', Number(scoreB), teamB.trim().slice(0, 92)].join(' ')
    : '';
  const autoSummary = postingResult && endIso && Number.isFinite(Date.parse(endIso))
    ? t('news.desk.summary', { sport: sportName.trim(), venue: selectedVenue?.name, date: vnTime(endIso) + ' · ' + vnDay(endIso) }).slice(0, 400)
    : '';
  const autoBody = autoTitle && autoSummary ? autoTitle + '. ' + autoSummary : '';
  // Correct generated match reports together with the score, preserving custom prose.
  const previous = editingArticle?.event;
  const previousLine = previous && matchScore(previous) ? [previous.teamA?.slice(0, 92), matchScore(previous), previous.teamB?.slice(0, 92)].join(' ') : '';
  const reportTitle = autoTitle && previousLine && title.trim() === previousLine ? autoTitle : title.trim() || (quickResult ? autoTitle : '');
  const reportBody = autoBody && previousLine && body.trim() === previousLine + '. ' + editingArticle?.sapo ? autoBody : body.trim() || (quickResult ? autoBody : '');
  const cover = coverImageUrl.trim() || (isEvent && sportName.trim() ? sportCover(sportName) : '');

  // Build real-time preview article for live card preview
  const previewArticle = useMemo<NewsArticleItem>(() => {
    const capParsed = parseOptionalNonNegInt(capacityStr);
    const feeParsed = parseOptionalNonNegInt(feeStr);
    const prizeParsed = parseOptionalNonNegInt(prizeStr);
    const previewStarts = vnDateTimeLocalToIso(startsAtLocal) || new Date(Date.now() + 86_400_000).toISOString();
    const previewEnds = vnDateTimeLocalToIso(endsAtLocal) || new Date(Date.now() + 93_600_000).toISOString();

    return {
      id: 'preview-draft',
      slug: 'preview-draft',
      category,
      categoryLabel: t(`news.categories.${category}`),
      title: reportTitle || t('news.titlePlaceholder'),
      sapo: sapo.trim() || autoSummary || t('news.sapoPlaceholder'),
      authorName: authorName || 'ArenaPulse',
      authorRole: selectedVenue?.name || 'Venue Partner',
      publishedDate: new Date().toISOString().slice(0, 10),
      readMinutes: Math.max(1, Math.ceil((body.trim().split(/\s+/).filter(Boolean).length || 60) / 180)),
      coverImageUrl: cover,
      imageCaption: '',
      pullQuote: quote.trim(),
      keyTakeaways: [],
      sections: [{ heading: heading.trim(), paragraphs: [reportBody] }],
      layout: isEvent ? (layout === 'EDITORIAL' ? defaultLayoutForCategory(category) : layout) : 'EDITORIAL',
      event: isEvent
        ? {
            tenantId: selectedVenue?.tenantId ?? '',
            venueName: selectedVenue?.name ?? t('news.events.composer.venuePlaceholder'),
            venueAddress: selectedVenue?.address ?? '',
            organizerName: authorName || selectedVenue?.name || 'ArenaPulse',
            sportName: sportName.trim() || 'Pickleball',
            startsAt: previewStarts,
            endsAt: previewEnds,
            registrationDeadline: regDeadlineLocal ? vnDateTimeLocalToIso(regDeadlineLocal) : null,
            teamAScore: postingResult && scoreA ? Number(scoreA) : null,
            teamBScore: postingResult && scoreB ? Number(scoreB) : null,
            teamA: teamA.trim() || (category === 'MATCH' ? 'Team A' : null),
            teamB: teamB.trim() || (category === 'MATCH' ? 'Team B' : null),
            format: format.trim() || null,
            skillLevel: skillLevel.trim() || null,
            capacity: typeof capParsed === 'number' && capParsed > 0 ? capParsed : null,
            participationFeeVnd: typeof feeParsed === 'number' ? feeParsed : null,
            prizePoolVnd: typeof prizeParsed === 'number' ? prizeParsed : null,
            registrationUrl: registrationUrl.trim() || null,
            contactPhone: contactPhone.trim() || null,
            status: eventStatus,
          }
        : null,
    };
  }, [
    category,
    layout,
    title,
    sapo,
    heading,
    body,
    quote,
    cover,
    reportTitle,
    autoSummary,
    reportBody,
    selectedVenue,
    authorName,
    sportName,
    startsAtLocal,
    endsAtLocal,
    regDeadlineLocal,
    teamA,
    teamB,
    postingResult,
    scoreA,
    scoreB,
    format,
    skillLevel,
    capacityStr,
    feeStr,
    prizeStr,
    registrationUrl,
    contactPhone,
    eventStatus,
    isEvent,
    t,
  ]);

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setValidationError('');

    const trimmedTitle = reportTitle;
    const trimmedSapo = sapo.trim() || autoSummary;
    const trimmedBody = reportBody;
    const trimmedCover = cover;

    if (!quickResult && !trimmedTitle) {
      setValidationError(t('news.events.validation.titleRequired'));
      return;
    }
    if (!quickResult && !trimmedSapo) {
      setValidationError(t('news.events.validation.sapoRequired'));
      return;
    }
    if (!quickResult && !trimmedBody) {
      setValidationError(t('news.events.validation.bodyRequired'));
      return;
    }
    if (trimmedCover && !isSafeCoverImageUrl(trimmedCover)) {
      setValidationError(t('news.events.validation.invalidCoverUrl'));
      return;
    }

    if (!isEvent) {
      const payload: PublishNewsArticle = {
        category,
        title: trimmedTitle,
        sapo: trimmedSapo,
        heading: heading.trim() || t('news.defaultHeading'),
        body: trimmedBody,
        quote: quote.trim(),
        layout: 'EDITORIAL',
        coverImageUrl: trimmedCover || undefined,
        event: null,
      };
      await onSubmit(payload, editingArticle?.slug ?? null);
      return;
    }

    if (!tenantId || !selectedVenue) {
      setValidationError(t('news.events.validation.venueRequired'));
      return;
    }
    const trimmedSport = sportName.trim();
    if (!trimmedSport) {
      setValidationError(t('news.events.validation.sportRequired'));
      return;
    }
    if (!startsAtLocal) {
      setValidationError(t('news.events.validation.startsAtRequired'));
      return;
    }
    if (!endsAtLocal) {
      setValidationError(t('news.events.validation.endsAtRequired'));
      return;
    }

    const startsIso = vnDateTimeLocalToIso(startsAtLocal);
    const endsIso = vnDateTimeLocalToIso(endsAtLocal);
    const startMs = Date.parse(startsIso);
    const endMs = Date.parse(endsIso);

    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      setValidationError(t('news.events.validation.endsAfterStart'));
      return;
    }

    if (postingResult) {
      if (endMs > Date.now() || ![scoreA, scoreB].every(score => /^\d{1,3}$/.test(score))) {
        setValidationError(t('news.board.invalidScore'));
        return;
      }
    } else if (!editingArticle && category !== 'NOTICE') {
      const nowMs = Date.now();
      if (startMs <= nowMs || endMs <= nowMs) {
        setValidationError(t('news.events.validation.mustBeFuture'));
        return;
      }
    }

    let deadlineIso: string | null = null;
    if (category !== 'NOTICE' && !postingResult && regDeadlineLocal.trim()) {
      deadlineIso = vnDateTimeLocalToIso(regDeadlineLocal);
      const deadlineMs = Date.parse(deadlineIso);
      if (!Number.isFinite(deadlineMs) || deadlineMs > startMs) {
        setValidationError(t('news.events.validation.deadlineBeforeStart'));
        return;
      }
    }

    const trimmedTeamA = teamA.trim();
    const trimmedTeamB = teamB.trim();
    if (category === 'MATCH') {
      if (!trimmedTeamA || !trimmedTeamB) {
        setValidationError(t('news.events.validation.teamsRequired'));
        return;
      }
      if (trimmedTeamA.toLowerCase() === trimmedTeamB.toLowerCase()) {
        setValidationError(t('news.events.validation.teamsDistinct'));
        return;
      }
    }

    const trimmedFormat = format.trim();
    if (category === 'TOURNAMENT' && !trimmedFormat) {
      setValidationError(t('news.events.validation.formatRequired'));
      return;
    }

    const capParsed = parseOptionalNonNegInt(capacityStr);
    if (
      capParsed === 'INVALID' ||
      (typeof capParsed === 'number' && (capParsed < Math.max(1, existing?.registered ?? 0) || capParsed > MAX_EVENT_CAPACITY))
    ) {
      setValidationError(t('news.events.validation.invalidCapacity'));
      return;
    }
    const feeParsed = parseOptionalNonNegInt(feeStr);
    const prizeParsed = parseOptionalNonNegInt(prizeStr);
    if (
      feeParsed === 'INVALID' ||
      prizeParsed === 'INVALID' ||
      (typeof feeParsed === 'number' && feeParsed > MAX_EVENT_MONEY_VND) ||
      (typeof prizeParsed === 'number' && prizeParsed > MAX_EVENT_MONEY_VND)
    ) {
      setValidationError(t('news.events.validation.invalidMoney'));
      return;
    }

    const trimmedRegUrl = native || category === 'NOTICE' ? '' : registrationUrl.trim();
    if (trimmedRegUrl && !isSafeExternalUrl(trimmedRegUrl)) {
      setValidationError(t('news.events.validation.invalidRegistrationUrl'));
      return;
    }

    if (native && (!capParsed || (mode === 'TEAM' && (!Number.isInteger(minimum) || !Number.isInteger(maximum) || minimum < 2 || maximum > 30 || minimum > maximum)) ||
        (!editingArticle && Date.parse(deadlineIso || startsIso) <= Date.now()))) {
      setValidationError(t('news.cup.invalid'));
      return;
    }
    if (!native && category === 'TOURNAMENT' &&
        ((!trimmedRegUrl && !contactPhone.trim()) || (!editingArticle && Date.parse(deadlineIso || startsIso) <= Date.now()))) {
      setValidationError(t('news.board.needContact'));
      return;
    }
    const lockedCategory = isEditingEvent && editingArticle ? editingArticle.category : category;
    const lockedTenantId =
      isEditingEvent && editingArticle?.event ? editingArticle.event.tenantId : tenantId;
    const effectiveLayout: NewsLayout =
      layout === 'EDITORIAL' ? defaultLayoutForCategory(lockedCategory) : layout;

    const payload: PublishNewsArticle = {
      category: lockedCategory,
      notifyFollowers: !editingArticle && notifyFollowers,
      title: trimmedTitle,
      sapo: trimmedSapo,
      heading: quickResult && !heading.trim() ? t('news.desk.final') : heading.trim() || t('news.events.eventDefaultHeading'),
      body: trimmedBody,
      quote: quote.trim(),
      layout: effectiveLayout,
      coverImageUrl: trimmedCover || undefined,
      event: {
        tenantId: lockedTenantId,
        courtName: courtName.trim() || null,
        registration: native ? {
          mode, minPlayers: mode === 'TEAM' ? minimum : mode === 'PAIR' ? 2 : 1,
          maxPlayers: mode === 'TEAM' ? maximum : mode === 'PAIR' ? 2 : 1,
          question: question.trim() || null,
        } : null,
        sportName: trimmedSport,
        startsAt: startsIso,
        endsAt: endsIso,
        registrationDeadline: deadlineIso,
        teamA: category === 'MATCH' ? trimmedTeamA : null,
        teamB: category === 'MATCH' ? trimmedTeamB : null,
        teamAScore: postingResult ? Number(scoreA) : null,
        teamBScore: postingResult ? Number(scoreB) : null,
        format: trimmedFormat || null,
        skillLevel: skillLevel.trim() || null,
        capacity: capParsed,
        participationFeeVnd: feeParsed,
        prizePoolVnd: prizeParsed,
        registrationUrl: trimmedRegUrl || null,
        contactPhone: contactPhone.trim() || null,
        status: editingArticle ? eventStatus : 'SCHEDULED',
      },
    };

    await onSubmit(payload, editingArticle?.slug ?? null);
  };

  const displayError = validationError || serverError;

  return (
    <form
      onSubmit={handleSubmitForm}
      noValidate
      className="mt-6 rounded-[28px] border border-[#16422C]/25 bg-white p-5 shadow-sm sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 pb-4">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A]">
            {editingArticle
              ? t('news.events.composer.editHeading', { title: editingArticle.title })
              : isEvent
                ? t('news.events.composer.createEventHeading')
                : t('news.composerHeading')}
          </h2>
          <p className="mt-1 flex items-start gap-1.5 text-xs text-neutral-600">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16422C]" aria-hidden="true" />
            <span>{t('news.events.composer.operatorNotice')}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="ap-news-focus inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border border-neutral-200 px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{editingArticle ? t('news.events.composer.cancelEditBtn') : t('news.closeComposer')}</span>
        </button>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-7 2xl:grid-cols-12">
        {/* Form Fields */}
        <div className="space-y-4 text-xs 2xl:col-span-7">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="news-cat" className="mb-1 block font-semibold text-neutral-700">
                {t('news.catLabel')}
              </label>
              <PillSelect
                id="news-cat"
                variant="field"
                ariaLabel={t('news.catLabel')}
                value={category}
                disabled={isEditingEvent}
                onChange={(v) => handleCategoryChange(v as NewsCategory)}
                options={allowedCategories.map((c) => ({
                  value: c,
                  label: t(`news.categories.${c}`),
                }))}
              />
            </div>

            {isEvent && (
              <div>
                <label htmlFor="news-venue" className="mb-1 block font-semibold text-neutral-700">
                  {t('news.events.composer.venueLabel')}
                </label>
                <PillSelect
                  id="news-venue"
                  variant="field"
                  ariaLabel={t('news.events.composer.venueLabel')}
                  value={tenantId}
                  disabled={isEditingEvent}
                  onChange={(v) => {
                    if (!isEditingEvent) setTenantId(v);
                  }}
                  options={venueOptions}
                />
              </div>
            )}
          </div>

          {isEditingEvent && (
            <p className="text-[11px] text-neutral-500">
              {t('news.events.composer.lockedOnEditHint')}
            </p>
          )}

          {/* Event Layout Presets (3 visual styles) */}
          {isEvent && (
            <div>
              <span className="mb-1.5 block font-semibold text-neutral-700">
                {t('news.events.composer.layoutPresetLabel')}
              </span>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {EVENT_LAYOUT_PRESETS.map((preset) => {
                  const active = layout === preset;
                  const Icon =
                    preset === 'MATCHDAY' ? Swords : preset === 'TOURNAMENT' ? Trophy : Sparkles;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setLayout(preset)}
                      aria-pressed={active}
                      className={`ap-news-focus cursor-pointer rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-[#16422C] bg-[#F4F8F4] ring-1 ring-[#16422C]'
                          : 'border-neutral-200 bg-white hover:border-neutral-300'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                        <Icon className="h-3.5 w-3.5 text-[#16422C]" aria-hidden="true" />
                        <span>{t(`news.events.layouts.${preset}`)}</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-neutral-500">
                        {t(`news.events.layoutDesc.${preset}`)}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {quickResult && <p className="border-l-4 border-[#16422C] bg-[#F1F7EF] p-3 text-sm text-[#16422C]">{t('news.desk.quick')}</p>}
          {/* Core Headline & Deck */}
          <div className="grid grid-cols-1 gap-3.5">
            <div>
              <label htmlFor="news-title" className="mb-1 block font-semibold text-neutral-700">
                {quickResult ? t('news.titleLabel').replace(' *', '') + ' · ' + t('news.desk.optional') : t('news.titleLabel')}
              </label>
              <input
                id="news-title"
                type="text"
                required={!quickResult}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={autoTitle || t('news.titlePlaceholder')}
                className="w-full rounded-xl border border-neutral-200 bg-[#FAFBF9] px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="news-sapo" className="mb-1 block font-semibold text-neutral-700">
                {quickResult ? t('news.sapoLabel').replace(' *', '') + ' · ' + t('news.desk.optional') : t('news.sapoLabel')}
              </label>
              <input
                id="news-sapo"
                type="text"
                required={!quickResult}
                value={sapo}
                onChange={(e) => setSapo(e.target.value)}
                placeholder={autoSummary || t('news.sapoPlaceholder')}
                className="w-full rounded-xl border border-neutral-200 bg-[#FAFBF9] px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Event Schedule & Match/Tournament Details */}
          {isEvent && (
            <div className="space-y-3.5 rounded-2xl border border-neutral-200/80 bg-[#FAFBF9] p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="news-sport" className="mb-1 block font-semibold text-neutral-700">
                    {t('news.events.composer.sportLabel')}
                  </label>
                  <input
                    id="news-sport" readOnly={locked}
                    list="news-sport-options"
                    maxLength={100}
                    type="text"
                    required
                    value={sportName}
                    onChange={(e) => setSportName(e.target.value)}
                    placeholder={t('news.events.composer.sportPlaceholder')}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:outline-none"
                  />
                  <datalist id="news-sport-options">
                    {sports.map(name => <option key={name} value={name} />)}
                  </datalist>
                </div>
                <div>
                  <label htmlFor="news-format" className="mb-1 block font-semibold text-neutral-700">
                    {category === 'TOURNAMENT'
                      ? t('news.events.composer.formatRequiredLabel')
                      : t('news.events.composer.formatLabel')}
                  </label>
                  <input
                    id="news-format" readOnly={locked}
                    type="text"
                    required={category === 'TOURNAMENT'}
                    value={format}
                    onChange={(e) => setFormat(e.target.value)}
                    placeholder={t('news.events.composer.formatPlaceholder')}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:outline-none"
                  />
                </div>
              </div>

              {category === 'MATCH' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="news-team-a" className="mb-1 block font-semibold text-neutral-700">
                      {t('news.events.composer.teamALabel')}
                    </label>
                    <input
                      id="news-team-a"
                      type="text"
                      required
                      value={teamA}
                      onChange={(e) => setTeamA(e.target.value)}
                      placeholder={t('news.events.composer.teamAPlaceholder')}
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="news-team-b" className="mb-1 block font-semibold text-neutral-700">
                      {t('news.events.composer.teamBLabel')}
                    </label>
                    <input
                      id="news-team-b"
                      type="text"
                      required
                      value={teamB}
                      onChange={(e) => setTeamB(e.target.value)}
                      placeholder={t('news.events.composer.teamBPlaceholder')}
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {category === 'MATCH' && eventStatus !== 'CANCELLED' && (
                <fieldset className="space-y-3 rounded-2xl border border-[#16422C]/15 bg-[#F4F8F4] p-4 text-[#16422C]">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
                    <input type="checkbox" id="news-result" className="size-4 accent-[#16422C]" checked={resultMode}
                      onChange={e => {
                        const checked = e.target.checked;
                        setResultMode(checked);
                        if (checked && !editingArticle && Date.parse(endIso) > Date.now()) {
                          setStartsAtLocal(buildDefaultFutureVnLocal(-1));
                          setEndsAtLocal(isoToVnDateTimeLocal(new Date().toISOString()));
                        }
                      }} />
                    {t('news.board.scores')}
                  </label>
                  {postingResult && <>
                    <p>{t('news.board.scoreHelp')}</p>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="min-w-0 font-semibold">{t('news.board.scoreA')}
                        <input id="news-score-a" type="number" min="0" max="999" required inputMode="numeric" value={scoreA}
                          onChange={e => setScoreA(e.target.value)} className="mt-1 w-full rounded-xl border border-neutral-200 bg-white p-2 text-center text-xl font-bold" />
                      </label>
                      <label className="min-w-0 font-semibold">{t('news.board.scoreB')}
                        <input id="news-score-b" type="number" min="0" max="999" required inputMode="numeric" value={scoreB}
                          onChange={e => setScoreB(e.target.value)} className="mt-1 w-full rounded-xl border border-neutral-200 bg-white p-2 text-center text-xl font-bold" />
                      </label>
                    </div>
                  </>}
                </fieldset>
              )}
              <label className="venue-field">{t('news.cup.court')}
                <input id="news-court" maxLength={100} value={courtName} onChange={e => setCourtName(e.target.value)} />
              </label>
              {!editingArticle && <label className="venue-check"><input type="checkbox" checked={notifyFollowers}
                onChange={e => setNotifyFollowers(e.target.checked)} />{t('news.cup.notify')}</label>}
              {category === 'TOURNAMENT' && <fieldset disabled={locked} className="venue-rules">
                <legend>{t('news.cup.mode')}</legend>
                <select id="news-mode" aria-label={t('news.cup.mode')} value={mode} onChange={e => { setCustomMode(true); setMode(e.target.value as typeof mode); }}>
                  {(['SINGLE', 'PAIR', 'TEAM', 'EXTERNAL'] as const).map(m => <option key={m} value={m}>
                    {m === 'EXTERNAL' ? t('news.cup.external') : t('news.cup.' + m) + ' · ArenaPulse'}
                  </option>)}
                </select>
                {native && <>
                  <p>{t('news.cup.unit')}</p>
                  {mode === 'TEAM' && <div className="venue-pair">
                    <label>{t('news.cup.min')}<input type="number" min={2} max={30} required value={minimum || ''} onChange={e => setMinimum(+e.target.value)} /></label>
                    <label>{t('news.cup.max')}<input type="number" min={minimum || 2} max={30} required value={maximum || ''} onChange={e => setMaximum(+e.target.value)} /></label>
                  </div>}
                  <label>{t('news.cup.question')}<input maxLength={160} value={question} onChange={e => setQuestion(e.target.value)} /></label>
                  <p>{t('news.cup.questionNote')}</p>
                  {locked && <strong>{t('news.cup.locked')}</strong>}
                </>}
                {!native && <p>{t('news.board.cupHelp')}</p>}
              </fieldset>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="news-starts" className="mb-1 block font-semibold text-neutral-700">
                    {t('news.events.composer.startsAtLabel')}
                  </label>
                  <input
                    id="news-starts"
                    type="datetime-local"
                    required
                    value={startsAtLocal}
                    onChange={(e) => setStartsAtLocal(e.target.value)}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-[#0F172A] tabular-nums focus:border-[#16422C] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="news-ends" className="mb-1 block font-semibold text-neutral-700">
                    {t('news.events.composer.endsAtLabel')}
                  </label>
                  <input
                    id="news-ends"
                    type="datetime-local"
                    required
                    value={endsAtLocal}
                    onChange={(e) => setEndsAtLocal(e.target.value)}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-[#0F172A] tabular-nums focus:border-[#16422C] focus:outline-none"
                  />
                </div>
                <div hidden={category === 'NOTICE'}>
                  <label htmlFor="news-deadline" className="mb-1 block font-semibold text-neutral-700">
                    {t('news.events.composer.regDeadlineLabel')}
                  </label>
                  <input
                    id="news-deadline"
                    disabled={postingResult}
                    type="datetime-local"
                    value={regDeadlineLocal}
                    onChange={(e) => setRegDeadlineLocal(e.target.value)}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-[#0F172A] tabular-nums focus:border-[#16422C] focus:outline-none"
                  />
                </div>
              </div>

              <div hidden={category === 'NOTICE'} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label htmlFor="news-skill" className="mb-1 block font-semibold text-neutral-700">
                    {t('news.events.composer.skillLevelLabel')}
                  </label>
                  <input
                    id="news-skill"
                    type="text"
                    value={skillLevel}
                    onChange={(e) => setSkillLevel(e.target.value)}
                    placeholder={t('news.events.composer.skillLevelPlaceholder')}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[#0F172A] focus:border-[#16422C] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="news-capacity" className="mb-1 block font-semibold text-neutral-700">
                    {t(native ? 'news.cup.capacity' : 'news.events.composer.capacityLabel')}
                  </label>
                  <input
                    id="news-capacity" required={native}
                    type="number"
                    min={1}
                    max={MAX_EVENT_CAPACITY}
                    step={1}
                    value={capacityStr}
                    onChange={(e) => setCapacityStr(e.target.value)}
                    placeholder={t('news.events.composer.capacityPlaceholder')}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[#0F172A] tabular-nums focus:border-[#16422C] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="news-fee" className="mb-1 block font-semibold text-neutral-700">
                    {t('news.events.composer.entryFeeLabel')}
                  </label>
                  <input
                    id="news-fee"
                    type="number"
                    min={0}
                    max={MAX_EVENT_MONEY_VND}
                    step={1000}
                    value={feeStr}
                    onChange={(e) => setFeeStr(e.target.value)}
                    placeholder={t('news.events.composer.entryFeePlaceholder')}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[#0F172A] tabular-nums focus:border-[#16422C] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="news-prize" className="mb-1 block font-semibold text-neutral-700">
                    {t('news.events.composer.prizePoolLabel')}
                  </label>
                  <input
                    id="news-prize"
                    type="number"
                    min={0}
                    max={MAX_EVENT_MONEY_VND}
                    step={10000}
                    value={prizeStr}
                    onChange={(e) => setPrizeStr(e.target.value)}
                    placeholder={t('news.events.composer.prizePoolPlaceholder')}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[#0F172A] tabular-nums focus:border-[#16422C] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div hidden={native || category === 'NOTICE'}>
                  <label htmlFor="news-reg-url" className="mb-1 block font-semibold text-neutral-700">
                    {t('news.events.composer.registrationUrlLabel')}
                  </label>
                  <input
                    id="news-reg-url" disabled={native}
                    type="url"
                    value={registrationUrl}
                    onChange={(e) => setRegistrationUrl(e.target.value)}
                    placeholder={t('news.events.composer.registrationUrlPlaceholder')}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[#0F172A] focus:border-[#16422C] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="news-phone" className="mb-1 block font-semibold text-neutral-700">
                    {t('news.events.composer.contactPhoneLabel')}
                  </label>
                  <input
                    id="news-phone"
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder={t('news.events.composer.contactPhonePlaceholder')}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[#0F172A] focus:border-[#16422C] focus:outline-none"
                  />
                </div>
              </div>

              {editingArticle && (
                <div>
                  <label htmlFor="news-event-status" className="mb-1 block font-semibold text-neutral-700">
                    {t('news.events.composer.statusLabel')}
                  </label>
                  <PillSelect
                    id="news-event-status"
                    variant="field"
                    ariaLabel={t('news.events.composer.statusLabel')}
                    value={eventStatus}
                    onChange={(v) => setEventStatus(v as 'SCHEDULED' | 'CANCELLED')}
                    options={[
                      { value: 'SCHEDULED', label: t('news.events.composer.statusScheduled') },
                      { value: 'CANCELLED', label: t('news.events.composer.statusCancelled') },
                    ]}
                  />
                </div>
              )}
            </div>
          )}

          {/* Cover Image Presets & URL */}
          <div className="space-y-2">
            <label htmlFor="news-cover" className="flex items-center gap-1.5 font-semibold text-neutral-700">
              <ImageIcon className="h-3.5 w-3.5 text-[#16422C]" aria-hidden="true" />
              <span>{t('news.events.composer.coverSectionLabel')}</span>
            </label>
            <input
              id="news-cover"
              type="text"
              value={coverImageUrl}
              onChange={(e) => setCoverImageUrl(e.target.value)}
              placeholder={t('news.events.composer.coverUrlPlaceholder')}
              className="w-full rounded-xl border border-neutral-200 bg-[#FAFBF9] px-3.5 py-2 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {NEWS_COVER_PRESETS.map((preset) => {
                const selected = coverImageUrl.trim() === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setCoverImageUrl(preset.url)}
                    className={`ap-news-focus cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      selected
                        ? 'border-[#16422C] bg-[#16422C] text-white'
                        : 'border-neutral-200 bg-white text-neutral-600 hover:border-[#16422C]/50'
                    }`}
                  >
                    {t(preset.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section Heading, Quote, Body */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="news-head" className="mb-1 block font-semibold text-neutral-700">
                {t('news.mainHeadingLabel')}
              </label>
              <input
                id="news-head"
                type="text"
                value={heading}
                onChange={(e) => setHeading(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-[#FAFBF9] px-3.5 py-2 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="news-quote" className="mb-1 block font-semibold text-neutral-700">
                {t('news.quoteLabel')}
              </label>
              <input
                id="news-quote"
                type="text"
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                placeholder={t('news.quotePlaceholder')}
                className="w-full rounded-xl border border-neutral-200 bg-[#FAFBF9] px-3.5 py-2 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="news-body" className="mb-1 block font-semibold text-neutral-700">
              {quickResult ? t('news.bodyLabel').replace(' *', '') + ' · ' + t('news.desk.optional') : t('news.bodyLabel')}
            </label>
            <textarea
              id="news-body"
              rows={4}
              placeholder={autoBody}
              required={!quickResult}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 bg-[#FAFBF9] px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
            />
          </div>

          {displayError && (
            <p
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
            >
              {displayError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <ActionButton variant="outline" size="md" onClick={onCancel} disabled={submitting}>
              {editingArticle ? t('news.events.composer.cancelEditBtn') : t('news.closeComposer')}
            </ActionButton>
            <ActionButton type="submit" variant="forest" size="md" disabled={submitting}>
              {submitting
                ? editingArticle
                  ? t('news.savingEditBtn')
                  : t('news.publishingBtn')
                : editingArticle
                  ? t('news.saveEditBtn')
                  : t('news.publishBtn')}
            </ActionButton>
          </div>
        </div>

        {/* Sticky Live Visual Card Preview */}
        <div className="2xl:col-span-5">
          <div className="2xl:sticky 2xl:top-24 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-[0.08em] text-[#16422C]">
              <span className="inline-flex items-center gap-1.5">
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('news.events.composer.livePreviewLabel')}</span>
              </span>
              <span className="text-[11px] font-medium normal-case text-neutral-500">
                {t(`news.events.layouts.${previewArticle.layout ?? 'EDITORIAL'}`)}
              </span>
            </div>
            <div className="pointer-events-none select-none">
              <DynamicNewsCard
                article={previewArticle}
                onOpen={() => undefined}
                lang={lang}
                interactive={false}
              />
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};

interface MyPublishedNewsPanelProps {
  articles: NewsArticleItem[];
  loading: boolean;
  lang: string;
  cancellingSlug: string | null;
  actionError?: string;
  loadError?: string;
  onRetry?: () => void;
  canEditItem?: (article: NewsArticleItem) => boolean;
  onOpen: (article: NewsArticleItem) => void;
  onEdit: (article: NewsArticleItem) => void;
  onCancelEvent: (article: NewsArticleItem) => Promise<void> | void;
  onClose: () => void;
}

export const MyPublishedNewsPanel: React.FC<MyPublishedNewsPanelProps> = ({
  articles,
  loading,
  lang,
  cancellingSlug,
  actionError = '',
  loadError = '',
  onRetry,
  canEditItem,
  onOpen,
  onEdit,
  onCancelEvent,
  onClose,
}) => {
  const { t } = useTranslation();
  const [confirmSlug, setConfirmSlug] = useState<string | null>(null);

  return (
    <section
      aria-label={t('news.events.manage.heading')}
      className="mt-6 rounded-[24px] border border-neutral-200 bg-white p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-3">
        <h2 className="text-sm font-bold text-[#0F172A]">
          {t('news.events.manage.heading')} ({articles.length})
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="ap-news-focus inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-neutral-200 text-neutral-600 hover:bg-neutral-50"
          aria-label={t('news.closeComposer')}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
        >
          {actionError}
        </div>
      )}

      {loading ? (
        <p role="status" className="py-4 text-xs text-neutral-500">
          {t('news.events.manage.loading')}
        </p>
      ) : loadError ? (
        <div role="alert" className="my-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-900">{loadError}<button type="button" className="ml-3 font-bold underline" onClick={onRetry}>{t('news.retry')}</button></div>
      ) : articles.length === 0 ? (
        <p className="py-5 text-center text-xs text-neutral-500">
          {t('news.events.manage.empty')}
        </p>
      ) : (
        <div className="mt-3 divide-y divide-neutral-100">
          {articles.map((item) => {
            const ev = item.event;
            const status = ev ? deriveEventTemporalStatus(ev) : null;
            const isConfirming = confirmSlug === item.slug;
            const isBusy = cancellingSlug === item.slug;
            return (
              <div key={item.id} className="py-3.5 text-xs">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[#F4F8F4] px-2.5 py-0.5 text-[10.5px] font-bold text-[#16422C]">
                        {item.categoryLabel}
                      </span>
                      {status && <EventStatusBadge status={status} surface="light" />}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpen(item)}
                      className="ap-news-focus mt-1 block cursor-pointer text-left text-sm font-semibold text-[#0F172A] hover:text-[#16422C] hover:underline"
                    >
                      {item.title}
                    </button>
                    <div className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
                      {item.authorName} · {item.authorRole} · {ev
                        ? `${ev.venueName} · ${formatEventTimeWindowVn(ev.startsAt, ev.endsAt, lang)}`
                        : item.publishedDate}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {(!canEditItem || canEditItem(item)) && (
                      <button
                        type="button"
                        onClick={() => onEdit(item)}
                        className="ap-news-focus inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 font-semibold text-[#0F172A] hover:border-[#16422C]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('news.events.manage.editBtn')}</span>
                      </button>
                    )}
                    {ev && ev.status !== 'CANCELLED' && !isConfirming && (
                      <button
                        type="button"
                        onClick={() => setConfirmSlug(item.slug)}
                        className="ap-news-focus inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('news.events.manage.cancelEventBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {isConfirming && ev && (
                  <div className="mt-2.5 flex flex-col gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="font-medium text-rose-900">
                      {t('news.events.manage.confirmCancelPrompt')}
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          await onCancelEvent(item);
                          setConfirmSlug(null);
                        }}
                        className="min-h-8 cursor-pointer rounded-full bg-rose-700 px-3 py-1 font-semibold text-white hover:bg-rose-800 disabled:opacity-55"
                      >
                        {isBusy
                          ? t('news.events.manage.cancellingBtn')
                          : t('news.events.manage.confirmCancelBtn')}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmSlug(null)}
                        className="min-h-8 cursor-pointer rounded-full border border-neutral-300 bg-white px-3 py-1 font-semibold text-neutral-700"
                      >
                        {t('news.events.manage.keepActiveBtn')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
