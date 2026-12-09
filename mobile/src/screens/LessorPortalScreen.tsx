import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import i18n from 'i18next';
import { useTranslation } from 'react-i18next';
import type {
  AnalyticsDashboardData,
  AuthSession,
  CommissionDebtQrResult,
  CourtReviewItem,
  LessorBookingOrder,
  OperatingHoursWindow,
  PartnerEscrowWallet,
  PhysicalCourtUnit,
  PublishedListing,
  ResourceGroupDetail,
  SportTypeItem,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, formatReviewStars, formatVnd } from '@/utils/formatters';
import { courtFormatLabel, formatsForSport } from '@/data/courtFormats';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { QrMatrixView } from '@/components/common/QrMatrixView';
import { CourtModelEditorModal } from '@/screens/CourtModelEditorModal';
import { FadeSlideIn, PulseDot } from '@/components/common/MotionPrimitives';

interface LessorPortalScreenProps {
  session: AuthSession;
  tenantId: string | null;
  sports: SportTypeItem[];
  onOpenPricingStudio: () => void;
  onOpenChat: () => void;
  onCatalogueChanged: () => Promise<void> | void;
}

type LessorSubTab = 'OVERVIEW' | 'GROUPS' | 'ORDERS' | 'WALLET' | 'STAFF' | 'REVIEWS';

const OPERATING_DAY_IDS = [1, 2, 3, 4, 5, 6, 7] as const;

function buildDefaultOperatingHours(): OperatingHoursWindow[] {
  return OPERATING_DAY_IDS.map((dayOfWeek) => ({
    dayOfWeek,
    opensAt: '06:00:00',
    closesAt: '23:00:00',
    closesNextDay: false,
  }));
}

function normalizeTimeToApi(value: string): string {
  const trimmed = value.trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`;
  return trimmed;
}

function toShortTime(value: string): string {
  return /^\d{2}:\d{2}/.test(value) ? value.slice(0, 5) : value;
}

function parseTimeMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3] ?? '0');
  if (h < 0 || h > 23 || m < 0 || m > 59 || s !== 0) return null;
  return h * 60 + m;
}

function validateOperatingHoursDraft(
  windows: OperatingHoursWindow[],
  slotMinutes: number
): string | null {
  if (windows.length > 14) {
    return i18n.t('lessorPortal.maxWindows');
  }
  const safeSlot = slotMinutes > 0 ? slotMinutes : 60;
  const grid = safeSlot % 60 === 0 ? 60 : 30;
  const intervals: [number, number][] = [];
  for (const w of windows) {
    const openMin = parseTimeMinutes(w.opensAt);
    const closeMin = parseTimeMinutes(w.closesAt);
    if (openMin === null || closeMin === null || w.dayOfWeek < 1 || w.dayOfWeek > 7) {
      return i18n.t('lessorPortal.badTimeFormat');
    }
    const validOrder = w.closesNextDay ? closeMin <= openMin : closeMin > openMin;
    if (!validOrder) {
      return w.closesNextDay
        ? i18n.t('lessorPortal.badNextDayOrder')
        : i18n.t('lessorPortal.badOrder');
    }
    const duration = (w.closesNextDay ? 24 * 60 : 0) + closeMin - openMin;
    if (openMin % grid !== 0 || closeMin % grid !== 0 || duration <= 0 || duration % safeSlot !== 0) {
      return i18n.t('lessorPortal.badSlotStep', { slot: safeSlot });
    }
    const start = (w.dayOfWeek - 1) * 24 * 60 + openMin;
    intervals.push([start, start + duration]);
  }
  const weekMinutes = 7 * 24 * 60;
  for (let i = 0; i < intervals.length; i += 1) {
    const [ls, le] = intervals[i];
    for (let j = 0; j < intervals.length; j += 1) {
      if (i === j) continue;
      const [rs, re] = intervals[j];
      for (const shift of [-weekMinutes, 0, weekMinutes]) {
        if (ls < re + shift && le > rs + shift) {
          return i18n.t('lessorPortal.overlappingWindows');
        }
      }
    }
  }
  return null;
}

function canonicalOperatingHours(windows: OperatingHoursWindow[]): string {
  return JSON.stringify(
    [...windows]
      .map((w) => ({
        dayOfWeek: w.dayOfWeek,
        opensAt: normalizeTimeToApi(w.opensAt),
        closesAt: normalizeTimeToApi(w.closesAt),
        closesNextDay: Boolean(w.closesNextDay),
      }))
      .sort(
        (a, b) =>
          a.dayOfWeek - b.dayOfWeek ||
          a.opensAt.localeCompare(b.opensAt) ||
          a.closesAt.localeCompare(b.closesAt)
      )
  );
}

interface StaffAccountRow {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  status: string;
}

export const LessorPortalScreen: React.FC<LessorPortalScreenProps> = ({
  session,
  tenantId,
  sports,
  onOpenPricingStudio,
  onOpenChat,
  onCatalogueChanged,
}) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || 'vi';
  const canEditSchedule = session.roles.some(
    (r) => r.roleCode === 'MANAGER' || r.roleCode === 'ADMIN'
  );
  const [subTab, setSubTab] = useState<LessorSubTab>('OVERVIEW');
  const [analytics, setAnalytics] = useState<AnalyticsDashboardData | null>(null);
  const [groups, setGroups] = useState<PublishedListing[]>([]);
  const [orders, setOrders] = useState<LessorBookingOrder[]>([]);
  const [wallet, setWallet] = useState<PartnerEscrowWallet | null>(null);
  const [staffList, setStaffList] = useState<StaffAccountRow[]>([]);
  const [reviews, setReviews] = useState<CourtReviewItem[]>([]);
  const [unitsByGroup, setUnitsByGroup] = useState<Record<string, PhysicalCourtUnit[]>>({});
  const [loading, setLoading] = useState(false);

  const [newGroupCode, setNewGroupCode] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupSport, setNewGroupSport] = useState(sports[0]?.code || 'PICKLEBALL');
  const [newGroupFormatCodes, setNewGroupFormatCodes] = useState<string[]>([]);
  const [newGroupCheckinMode, setNewGroupCheckinMode] = useState<'QR_STAFF' | 'PIN_COUNTER' | 'QR_AND_PIN'>('QR_STAFF');
  const [newGroupUnits, setNewGroupUnits] = useState('4');
  const [newGroupPrice, setNewGroupPrice] = useState('200000');
  const [newGroupAllowDirect, setNewGroupAllowDirect] = useState(false);

  const [slotGroupId, setSlotGroupId] = useState('');
  const [slotHoursFromNow, setSlotHoursFromNow] = useState('2');
  const [editingModelListing, setEditingModelListing] = useState<PublishedListing | null>(null);
  const [editingHoursGroupId, setEditingHoursGroupId] = useState<string | null>(null);
  const [hoursDetailByGroup, setHoursDetailByGroup] = useState<Record<string, ResourceGroupDetail>>({});
  const [hoursDraftByGroup, setHoursDraftByGroup] = useState<Record<string, OperatingHoursWindow[]>>({});
  const [hoursLoadingGroupId, setHoursLoadingGroupId] = useState<string | null>(null);
  const [hoursSavingGroupId, setHoursSavingGroupId] = useState<string | null>(null);
  const [hoursErrorByGroup, setHoursErrorByGroup] = useState<Record<string, string | null>>({});

  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutNote, setPayoutNote] = useState('');
  const [debtQr, setDebtQr] = useState<CommissionDebtQrResult | null>(null);
  const [kycBankCode, setKycBankCode] = useState('VCB');
  const [kycBankAcc, setKycBankAcc] = useState('');
  const [kycBankHolder, setKycBankHolder] = useState('');
  const [kycRepName, setKycRepName] = useState('');
  const [kycRepCccd, setKycRepCccd] = useState('');

  const [staffUsername, setStaffUsername] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffFirstName, setStaffFirstName] = useState('');
  const [staffLastName, setStaffLastName] = useState('');

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPortal = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const [ana, managed, ordList, esc, revList, stfList] = await Promise.all([
        mobileApiClient.fetchLessorAnalytics(14, tenantId),
        mobileApiClient.getManagedListings(tenantId),
        mobileApiClient.getVenueOrders(tenantId),
        mobileApiClient.getTenantEscrowWallet(tenantId),
        mobileApiClient.listLessorReviews(tenantId).catch(() => []),
        mobileApiClient.getVenueStaff(tenantId).catch(() => []),
      ]);
      setAnalytics(ana);
      setGroups(managed);
      setOrders(ordList);
      setWallet(esc);
      setReviews(revList);
      setStaffList(stfList);
      if (managed.length > 0 && !slotGroupId) {
        setSlotGroupId(managed[0].groupId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [tenantId, slotGroupId, t]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const handleTogglePublish = async (g: PublishedListing) => {
    setError(null);
    try {
      await mobileApiClient.publishGroup(g.groupId, g.published === false);
      setNotice(
        g.published === false
          ? t('lessorPortal.publishedNotice', { name: g.groupName })
          : t('lessorPortal.unpublishedNotice', { name: g.groupName }),
      );
      await loadPortal();
      await onCatalogueChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.publishFailed'));
    }
  };

  const handleLoadUnits = async (groupId: string) => {
    try {
      const list = await mobileApiClient.getGroupUnits(groupId);
      setUnitsByGroup((prev) => ({ ...prev, [groupId]: list }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.unitsLoadFailed'));
    }
  };

  const handleToggleUnitStatus = async (unit: PhysicalCourtUnit) => {
    const nextStatus = unit.status === 'ACTIVE' ? 'MAINTENANCE' : 'ACTIVE';
    try {
      await mobileApiClient.updateGroupUnit(unit.id, { status: nextStatus });
      await handleLoadUnits(unit.groupId);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.unitStatusFailed'));
    }
  };

  const handleCreateGroup = async () => {
    if (!tenantId || !newGroupCode.trim() || !newGroupName.trim()) {
      setError(t('lessorPortal.missingGroupFields'));
      return;
    }
    setError(null);
    const base = Math.max(50000, Number(newGroupPrice) || 200000);
    try {
      const created = await mobileApiClient.createManagedGroup({
        tenantId,
        code: newGroupCode.trim().toUpperCase(),
        name: newGroupName.trim(),
        sportCode: newGroupSport,
        totalUnits: Math.max(1, Number(newGroupUnits) || 4),
        basePrice: base,
        minPrice: Math.round(base * 0.7),
        maxPrice: Math.round(base * 1.6),
        depositPercent: 35,
        slotMinutes: 60,
        checkinMode: newGroupCheckinMode,
        balancePaymentMode: newGroupAllowDirect ? 'DIRECT_OPTIONAL' : 'AT_VENUE',
      });
      if (created?.id && newGroupFormatCodes.length > 0) {
        await mobileApiClient.saveCourtPlayProfile(created.id, newGroupFormatCodes, 0).catch(() => undefined);
      }
      setNewGroupCode('');
      setNewGroupName('');
      setNewGroupFormatCodes([]);
      setNewGroupAllowDirect(false);
      setNotice(t('lessorPortal.groupCreated'));
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.groupCreateFailed'));
    }
  };

  const handleToggleDirectMode = async (g: PublishedListing) => {
    const nextMode = g.balancePaymentMode === 'DIRECT_OPTIONAL' ? 'AT_VENUE' : 'DIRECT_OPTIONAL';
    setError(null);
    try {
      await mobileApiClient.updateGroupSettings(g.groupId, { balancePaymentMode: nextMode });
      setNotice(
        nextMode === 'DIRECT_OPTIONAL'
          ? t('lessorPortal.directEnabled', { name: g.groupName })
          : t('lessorPortal.directDisabled', { name: g.groupName }),
      );
      await loadPortal();
      await onCatalogueChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.directToggleFailed'));
    }
  };

  const loadGroupOperatingHours = async (groupId: string) => {
    setHoursLoadingGroupId(groupId);
    setHoursErrorByGroup((prev) => ({ ...prev, [groupId]: null }));
    try {
      const detail = await mobileApiClient.getResourceGroup(groupId);
      const normalized = (detail.operatingHours ?? []).map((w) => ({
        dayOfWeek: w.dayOfWeek,
        opensAt: normalizeTimeToApi(w.opensAt),
        closesAt: normalizeTimeToApi(w.closesAt),
        closesNextDay: Boolean(w.closesNextDay),
      }));
      setHoursDetailByGroup((prev) => ({ ...prev, [groupId]: detail }));
      setHoursDraftByGroup((prev) => ({ ...prev, [groupId]: normalized }));
    } catch (err) {
      setHoursErrorByGroup((prev) => ({
        ...prev,
        [groupId]: err instanceof Error ? err.message : t('lessorPortal.hoursLoadFailed'),
      }));
    } finally {
      setHoursLoadingGroupId((prev) => (prev === groupId ? null : prev));
    }
  };

  const handleSaveOperatingHours = async (g: PublishedListing) => {
    if (!canEditSchedule) return;
    const detail = hoursDetailByGroup[g.groupId];
    const slotMinutes = detail?.slotMinutes ?? g.slotMinutes ?? 60;
    const draft = (hoursDraftByGroup[g.groupId] ?? []).map((w) => ({
      dayOfWeek: w.dayOfWeek,
      opensAt: normalizeTimeToApi(w.opensAt),
      closesAt: normalizeTimeToApi(w.closesAt),
      closesNextDay: Boolean(w.closesNextDay),
    }));
    const clientErr = validateOperatingHoursDraft(draft, slotMinutes);
    if (clientErr) {
      setHoursErrorByGroup((prev) => ({ ...prev, [g.groupId]: clientErr }));
      return;
    }
    setHoursSavingGroupId(g.groupId);
    setHoursErrorByGroup((prev) => ({ ...prev, [g.groupId]: null }));
    try {
      await mobileApiClient.updateGroupSettings(g.groupId, { operatingHours: draft });
      await loadGroupOperatingHours(g.groupId);
      await onCatalogueChanged();
      setNotice(t('lessorPortal.hoursSaved', { name: g.groupName }));
    } catch (err) {
      const raw = err instanceof Error ? err.message : t('lessorPortal.hoursSaveFailed');
      const msg = /align|slot|409|kh\u1edbp|overlap|ch\u1ed3ng/i.test(raw)
        ? t('lessorPortal.hoursAlignSuffix', { raw, slot: slotMinutes })
        : raw;
      setHoursErrorByGroup((prev) => ({ ...prev, [g.groupId]: msg }));
    } finally {
      setHoursSavingGroupId((prev) => (prev === g.groupId ? null : prev));
    }
  };

  const handleRequestDebtQr = async () => {
    if (!tenantId) return;
    setError(null);
    try {
      const qr = await mobileApiClient.requestCommissionDebtQr(tenantId);
      setDebtQr(qr);
      setNotice(t('lessorPortal.debtQrCreated', { amount: formatVnd(qr.amount) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.debtQrFailed'));
    }
  };

  const handleReplyReview = async (reviewId: string) => {
    if (!tenantId) return;
    const text = (replyDrafts[reviewId] || '').trim();
    if (!text) return;
    setError(null);
    try {
      const updated = await mobileApiClient.replyToCourtReview(reviewId, text, tenantId);
      setReviews((prev) => prev.map((r) => (r.id === reviewId ? updated : r)));
      setReplyDrafts((prev) => ({ ...prev, [reviewId]: '' }));
      setNotice(t('lessorPortal.replySuccess'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.replyFailed'));
    }
  };

  const handleSubmitBankKyc = async () => {
    if (!tenantId || !kycBankAcc.trim() || !kycBankHolder.trim() || !kycRepCccd.trim()) {
      setError(t('lessorPortal.bankKycMissing'));
      return;
    }
    setError(null);
    try {
      await mobileApiClient.submitTenantBankKycRequest(tenantId, {
        bankCode: kycBankCode.trim().toUpperCase() || 'VCB',
        bankAccountNumber: kycBankAcc.trim(),
        bankAccountHolder: kycBankHolder.trim().toUpperCase(),
        representativeCccd: kycRepCccd.trim(),
        representativeName: kycRepName.trim() || kycBankHolder.trim(),
      });
      setKycBankAcc('');
      setKycRepCccd('');
      setNotice(t('lessorPortal.bankKycSubmitted'));
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.bankKycFailed'));
    }
  };

  const handleCreateStaff = async () => {
    if (!tenantId || !staffUsername.trim() || !staffPassword.trim() || !staffEmail.trim()) {
      setError(t('lessorPortal.staffMissing'));
      return;
    }
    setError(null);
    try {
      await mobileApiClient.createVenueStaff(tenantId, {
        username: staffUsername.trim(),
        password: staffPassword,
        email: staffEmail.trim(),
        firstName: staffFirstName.trim() || staffUsername.trim(),
        lastName: staffLastName.trim() || t('lessorPortal.defaultStaffLastName'),
      });
      setStaffUsername('');
      setStaffPassword('');
      setStaffEmail('');
      setStaffFirstName('');
      setStaffLastName('');
      setNotice(t('lessorPortal.staffCreated'));
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.staffCreateFailed'));
    }
  };

  const handleCreateQuickSlot = async () => {
    const target = groups.find((g) => g.groupId === slotGroupId) ?? groups[0];
    if (!target) return;
    const hrs = Math.max(1, Number(slotHoursFromNow) || 2);
    const start = new Date();
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() + hrs);
    const end = new Date(start.getTime() + (target.slotMinutes || 60) * 60000);
    try {
      await mobileApiClient.createBusinessSlot(target.groupId, start.toISOString(), end.toISOString());
      setNotice(t('lessorPortal.slotCreated', { name: target.groupName }));
      await loadPortal();
      await onCatalogueChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.slotCreateFailed'));
    }
  };

  const handleManualCheckIn = async (reservationId: string, counterAmount: number) => {
    try {
      await mobileApiClient.manualCheckIn(reservationId, counterAmount);
      setNotice(t('lessorPortal.manualCheckinSuccess'));
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.manualCheckinFailed'));
    }
  };

  const handleSubmitPayout = async () => {
    if (!tenantId) return;
    const amt = Number(payoutAmount);
    if (!amt || amt < 1000) {
      setError(t('lessorPortal.minPayoutError'));
      return;
    }
    setError(null);
    try {
      const res = await mobileApiClient.submitTenantPayoutRequest(tenantId, {
        amount: amt,
        note: payoutNote.trim() || undefined,
      });
      setPayoutAmount('');
      setPayoutNote('');
      setNotice(t('lessorPortal.payoutSubmitted', { code: res.requestCode }));
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessorPortal.payoutFailed'));
    }
  };

  if (!tenantId) {
    return (
      <View style={styles.center}>
        <Ionicons name="business-outline" size={38} color={COLORS.muted} />
        <Text style={styles.emptyTitle}>{t('lessorPortal.noTenantTitle')}</Text>
        <Text style={styles.muted}>{t('lessorPortal.noTenantBody')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabContent}
      >
        <PillChip label={t('lessorPortal.tabOverview')} active={subTab === 'OVERVIEW'} onPress={() => setSubTab('OVERVIEW')} />
        <PillChip
          label={t('lessorPortal.tabGroups', { count: groups.length })}
          active={subTab === 'GROUPS'}
          onPress={() => setSubTab('GROUPS')}
        />
        <PillChip
          label={t('lessorPortal.tabOrders', { count: orders.length })}
          active={subTab === 'ORDERS'}
          onPress={() => setSubTab('ORDERS')}
        />
        <PillChip label={t('lessorPortal.tabWallet')} active={subTab === 'WALLET'} onPress={() => setSubTab('WALLET')} />
        <PillChip
          label={t('lessorPortal.tabStaff', { count: staffList.length })}
          active={subTab === 'STAFF'}
          onPress={() => setSubTab('STAFF')}
        />
        <PillChip
          label={t('lessorPortal.tabReviews', { count: reviews.length })}
          active={subTab === 'REVIEWS'}
          onPress={() => setSubTab('REVIEWS')}
        />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadPortal()} />}
      >
        {/* Executive Partner Console Header */}
        <FadeSlideIn delay={0} distance={10}>
          <View style={styles.commandHero}>
            <View style={styles.rowBetween}>
              <View style={styles.rolePill}>
                <PulseDot color={COLORS.mint} size={7} />
                <Text style={styles.rolePillText}>{t('lessorPortal.heroRole')}</Text>
              </View>
              <Pressable onPress={onOpenChat} style={styles.chatHeaderBtn}>
                <Ionicons name="chatbubble-ellipses-outline" size={14} color={COLORS.forest} />
                <Text style={styles.chatHeaderBtnText}>{t('lessorPortal.chatGuestShort')}</Text>
              </Pressable>
            </View>

            <View style={styles.heroGridRow}>
              <View style={styles.heroStatCell}>
                <Text style={styles.heroStatLbl}>{t('lessorPortal.heroRev14d')}</Text>
                <Text style={styles.heroStatValMint}>{formatVnd(analytics?.grossRevenue ?? 0)}</Text>
              </View>
              <View style={styles.heroStatCell}>
                <Text style={styles.heroStatLbl}>{t('lessorPortal.heroWithdrawable')}</Text>
                <Text style={styles.heroStatValWhite}>
                  {formatVnd(wallet?.withdrawableBalance ?? 0)}
                </Text>
              </View>
            </View>

            <View style={styles.heroGridRow}>
              <View style={styles.heroStatCell}>
                <Text style={styles.heroStatLbl}>{t('lessorPortal.heroBookings')}</Text>
                <Text style={styles.heroStatValCoral}>{t('lessorPortal.heroBookingsVal', { count: analytics?.totalBookings ?? 0 })}</Text>
              </View>
              <View style={styles.heroStatCell}>
                <Text style={styles.heroStatLbl}>{t('lessorPortal.heroOccupancy')}</Text>
                <Text style={styles.heroStatValMint}>{analytics?.avgOccupancyPct ?? 0}%</Text>
              </View>
            </View>
          </View>
        </FadeSlideIn>

        {notice ? (
          <View style={styles.noticeBox}>
            <Ionicons name="checkmark-circle" size={18} color={COLORS.forest} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {subTab === 'OVERVIEW' ? (
          <>
            <FadeSlideIn delay={50} distance={10}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{t('lessorPortal.toolsTitle')}</Text>
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton label={t('lessorPortal.pricingBtn')} onPress={onOpenPricingStudio} variant="forest" compact />
                  </View>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton label={t('lessorPortal.chatCustomersBtn')} onPress={onOpenChat} variant="outline" compact />
                  </View>
                </View>

                <View style={styles.quickNavGrid}>
                  {[
                    { key: 'GROUPS' as const, icon: 'grid-outline' as const, label: t('lessorPortal.quickGroups'), count: groups.length },
                    { key: 'ORDERS' as const, icon: 'receipt-outline' as const, label: t('lessorPortal.quickOrders'), count: orders.length },
                    { key: 'WALLET' as const, icon: 'wallet-outline' as const, label: t('lessorPortal.quickWallet'), count: wallet ? 1 : 0 },
                    { key: 'STAFF' as const, icon: 'people-outline' as const, label: t('lessorPortal.quickStaff'), count: staffList.length },
                    { key: 'REVIEWS' as const, icon: 'star-outline' as const, label: t('lessorPortal.quickReviews'), count: reviews.length },
                  ].map((item) => (
                    <Pressable
                      key={item.key}
                      onPress={() => setSubTab(item.key)}
                      style={styles.quickNavTile}
                    >
                      <Ionicons name={item.icon} size={18} color={COLORS.forest} />
                      <Text style={styles.quickNavLbl}>{item.label}</Text>
                      <Text style={styles.quickNavCnt}>{item.count}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </FadeSlideIn>
          </>
        ) : null}

        {subTab === 'GROUPS' ? (
          <>
            <FadeSlideIn delay={40} distance={10}>
              <View style={styles.card}>
                <View style={styles.iconTitleRow}>
                  <View style={styles.forestIconBadge}>
                    <Ionicons name="flash-outline" size={17} color={COLORS.forest} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{t('lessorPortal.quickSlotTitle')}</Text>
                    <Text style={styles.muted}>{t('lessorPortal.quickSlotSub')}</Text>
                  </View>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {groups.map((g) => (
                    <PillChip
                      key={g.groupId}
                      label={g.groupName}
                      active={slotGroupId === g.groupId}
                      onPress={() => setSlotGroupId(g.groupId)}
                    />
                  ))}
                </ScrollView>
                <TextInput
                  value={slotHoursFromNow}
                  onChangeText={setSlotHoursFromNow}
                  placeholder={t('lessorPortal.quickSlotPlaceholder')}
                  keyboardType="numeric"
                  style={styles.input}
                />
                <PrimaryButton label={t('lessorPortal.createSlotBtn')} onPress={() => void handleCreateQuickSlot()} variant="forest" compact />
              </View>
            </FadeSlideIn>

            {groups.map((g, idx) => (
              <FadeSlideIn key={g.groupId} delay={Math.min(idx * 40, 180)} distance={8}>
                <View
                  style={[
                    styles.accentCard,
                    { borderLeftColor: g.published === false ? COLORS.coral : COLORS.forest },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{g.groupName}</Text>
                    <View
                      style={[
                        styles.pubBadge,
                        { backgroundColor: g.published === false ? '#FEF3C7' : COLORS.mint },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pubBadgeText,
                          { color: g.published === false ? '#92400E' : COLORS.forest },
                        ]}
                      >
                        {g.published === false ? t('lessorPortal.draftBadge') : t('lessorPortal.publishedBadge')}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.groupStatsStrip}>
                    <View style={styles.groupStatBox}>
                      <Text style={styles.muted}>{t('lessorPortal.sportLabel')}</Text>
                      <Text style={styles.boldText}>{g.sportName}</Text>
                    </View>
                    <View style={styles.groupStatBox}>
                      <Text style={styles.muted}>{t('lessorPortal.basePriceLabel')}</Text>
                      <Text style={[styles.boldText, { color: COLORS.forest }]}>{formatVnd(g.basePrice)}</Text>
                    </View>
                    <View style={styles.groupStatBox}>
                      <Text style={styles.muted}>{t('lessorPortal.depositPolicyLabel')}</Text>
                      <Text style={styles.boldText}>
                        {g.balancePaymentMode === 'DIRECT_OPTIONAL'
                          ? t('lessorPortal.directAllowedTag')
                          : t('lessorPortal.depositPctTag', { pct: g.depositPercent })}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.row2}>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={g.published === false ? t('lessorPortal.publishBtn') : t('lessorPortal.unpublishBtn')}
                        onPress={() => void handleTogglePublish(g)}
                        variant={g.published === false ? 'forest' : 'outline'}
                        compact
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('lessorPortal.unitsBtn')}
                        onPress={() => void handleLoadUnits(g.groupId)}
                        variant="ink"
                        compact
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('lessorPortal.modelBtn')}
                        onPress={() => setEditingModelListing(g)}
                        variant="coral"
                        compact
                      />
                    </View>
                  </View>
                  <PrimaryButton
                    label={
                      g.balancePaymentMode === 'DIRECT_OPTIONAL'
                        ? t('lessorPortal.disableDirectBtn')
                        : t('lessorPortal.enableDirectBtn')
                    }
                    onPress={() => void handleToggleDirectMode(g)}
                    variant="outline"
                    compact
                  />

                  <PrimaryButton
                    label={
                      editingHoursGroupId === g.groupId
                        ? t('lessorPortal.closeHoursBtn')
                        : canEditSchedule
                          ? t('lessorPortal.editHoursBtn')
                          : t('lessorPortal.viewHoursBtn')
                    }
                    icon="time-outline"
                    onPress={() => {
                      if (editingHoursGroupId === g.groupId) {
                        setEditingHoursGroupId(null);
                      } else {
                        setEditingHoursGroupId(g.groupId);
                        if (!hoursDetailByGroup[g.groupId]) {
                          void loadGroupOperatingHours(g.groupId);
                        }
                      }
                    }}
                    variant={editingHoursGroupId === g.groupId ? 'forest' : 'outline'}
                    compact
                  />

                  {editingHoursGroupId === g.groupId ? (() => {
                    const detail = hoursDetailByGroup[g.groupId];
                    const storedHours = detail?.operatingHours ?? [];
                    const draftHours = hoursDraftByGroup[g.groupId] ?? [];
                    const isLoadingHours = hoursLoadingGroupId === g.groupId;
                    const isSavingHours = hoursSavingGroupId === g.groupId;
                    const hoursErr = hoursErrorByGroup[g.groupId];
                    const slotMinutes = detail?.slotMinutes ?? g.slotMinutes ?? 60;
                    const timezone = detail?.timezone ?? 'Asia/Ho_Chi_Minh';
                    const hasUnsaved =
                      Boolean(detail) &&
                      canonicalOperatingHours(draftHours) !== canonicalOperatingHours(storedHours);
                    const setDraft = (next: OperatingHoursWindow[]) => {
                      setHoursDraftByGroup((prev) => ({ ...prev, [g.groupId]: next }));
                      setHoursErrorByGroup((prev) => ({ ...prev, [g.groupId]: null }));
                    };

                    return (
                      <View style={styles.hoursPanel} accessibilityLabel={t('lessorPortal.hoursA11yLabel', { name: g.groupName })}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.boldText}>{t('lessorPortal.weeklyHoursTitle')}</Text>
                          {hasUnsaved && canEditSchedule ? (
                            <View style={styles.unsavedPill}>
                              <Text style={styles.unsavedPillText}>{t('lessorPortal.unsavedBadge')}</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.muted}>
                          {t('lessorPortal.hoursMeta', { tz: timezone, slot: slotMinutes, count: draftHours.length })}
                        </Text>
                        <Text style={styles.muted}>
                          {t('lessorPortal.hoursHint')}
                        </Text>

                        {!canEditSchedule ? (
                          <View style={styles.readOnlyBanner}>
                            <Text style={styles.muted}>
                              {t('lessorPortal.hoursReadOnly')}
                            </Text>
                          </View>
                        ) : null}

                        {hoursErr ? (
                          <View style={styles.errorBox}>
                            <Text style={styles.errorText}>{hoursErr}</Text>
                          </View>
                        ) : null}

                        <View style={styles.row2}>
                          <View style={{ flex: 1 }}>
                            <PrimaryButton
                              label={isLoadingHours ? t('lessorPortal.reloadingBtn') : t('lessorPortal.reloadBtn')}
                              onPress={() => void loadGroupOperatingHours(g.groupId)}
                              variant="outline"
                              compact
                              disabled={isLoadingHours || isSavingHours}
                            />
                          </View>
                          {canEditSchedule ? (
                            <View style={{ flex: 1 }}>
                              <PrimaryButton
                                label="06:00–23:00"
                                onPress={() => setDraft(buildDefaultOperatingHours())}
                                variant="outline"
                                compact
                                disabled={isLoadingHours || isSavingHours}
                              />
                            </View>
                          ) : null}
                          {canEditSchedule ? (
                            <View style={{ flex: 1 }}>
                              <PrimaryButton
                                label={t('lessorPortal.closeWeekBtn')}
                                onPress={() => setDraft([])}
                                variant="outline"
                                compact
                                disabled={isLoadingHours || isSavingHours || draftHours.length === 0}
                              />
                            </View>
                          ) : null}
                        </View>

                        {isLoadingHours && !detail ? (
                          <Text style={styles.muted}>{t('lessorPortal.loadingHours')}</Text>
                        ) : detail ? (
                          <View style={{ gap: 8 }}>
                            {OPERATING_DAY_IDS.map((dayOfWeek) => {
                              const dayLabel = t(`lessorPortal.days.${dayOfWeek}`);
                              const dayEntries = draftHours
                                .map((w, index) => ({ w, index }))
                                .filter(({ w }) => w.dayOfWeek === dayOfWeek);
                              const isClosedDay = dayEntries.length === 0;
                              return (
                                <View key={dayOfWeek} style={styles.hoursDayBox}>
                                  <View style={styles.rowBetween}>
                                    <Text style={styles.boldText}>{dayLabel}</Text>
                                    <Text style={styles.muted}>
                                      {isClosedDay
                                        ? t('lessorPortal.closedAllDay')
                                        : t('lessorPortal.openShiftsCount', { count: dayEntries.length })}
                                    </Text>
                                  </View>

                                  {dayEntries.map(({ w, index }, shiftIdx) => (
                                    <View key={`${dayOfWeek}-${index}`} style={styles.hoursShiftBox}>
                                      <View style={styles.row2}>
                                        <View style={{ flex: 1, gap: 4 }}>
                                          <Text style={styles.muted}>{t('lessorPortal.openTimeLabel')}</Text>
                                          <TextInput
                                            accessibilityLabel={t('lessorPortal.openTimeA11y', { day: dayLabel, num: shiftIdx + 1 })}
                                            editable={canEditSchedule && !isSavingHours}
                                            value={toShortTime(w.opensAt)}
                                            onChangeText={(txt) => {
                                              const next = [...draftHours];
                                              next[index] = { ...w, opensAt: txt };
                                              setDraft(next);
                                            }}
                                            placeholder="06:00"
                                            style={styles.input}
                                          />
                                        </View>
                                        <View style={{ flex: 1, gap: 4 }}>
                                          <Text style={styles.muted}>{t('lessorPortal.closeTimeLabel')}</Text>
                                          <TextInput
                                            accessibilityLabel={t('lessorPortal.closeTimeA11y', { day: dayLabel, num: shiftIdx + 1 })}
                                            editable={canEditSchedule && !isSavingHours}
                                            value={toShortTime(w.closesAt)}
                                            onChangeText={(txt) => {
                                              const next = [...draftHours];
                                              next[index] = { ...w, closesAt: txt };
                                              setDraft(next);
                                            }}
                                            placeholder="23:00"
                                            style={styles.input}
                                          />
                                        </View>
                                      </View>

                                      <View style={styles.rowBetween}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                          <Switch
                                            accessibilityLabel={t('lessorPortal.nextDayA11y', { day: dayLabel, num: shiftIdx + 1 })}
                                            disabled={!canEditSchedule || isSavingHours}
                                            value={Boolean(w.closesNextDay)}
                                            onValueChange={(val) => {
                                              const next = [...draftHours];
                                              next[index] = { ...w, closesNextDay: val };
                                              setDraft(next);
                                            }}
                                          />
                                          <Text style={styles.muted}>{t('lessorPortal.nextDayLabel')}</Text>
                                        </View>
                                        {canEditSchedule ? (
                                          <Pressable
                                            accessibilityRole="button"
                                            accessibilityLabel={t('lessorPortal.removeShiftA11y', { day: dayLabel, num: shiftIdx + 1 })}
                                            onPress={() => setDraft(draftHours.filter((_, i) => i !== index))}
                                          >
                                            <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.danger }}>
                                              {t('lessorPortal.removeShiftBtn')}
                                            </Text>
                                          </Pressable>
                                        ) : null}
                                      </View>
                                    </View>
                                  ))}

                                  {canEditSchedule ? (
                                    <View style={styles.row2}>
                                      <View style={{ flex: 1 }}>
                                        <PrimaryButton
                                          label={t('lessorPortal.addShiftBtn')}
                                          onPress={() =>
                                            setDraft([
                                              ...draftHours,
                                              {
                                                dayOfWeek,
                                                opensAt: dayEntries.length === 0 ? '06:00:00' : '14:00:00',
                                                closesAt: dayEntries.length === 0 ? '23:00:00' : '22:00:00',
                                                closesNextDay: false,
                                              },
                                            ])
                                          }
                                          variant="outline"
                                          compact
                                          disabled={draftHours.length >= 14 || isSavingHours}
                                        />
                                      </View>
                                      {!isClosedDay ? (
                                        <View style={{ flex: 1 }}>
                                          <PrimaryButton
                                            label={t('lessorPortal.closeDayBtn')}
                                            onPress={() =>
                                              setDraft(draftHours.filter((w) => w.dayOfWeek !== dayOfWeek))
                                            }
                                            variant="outline"
                                            compact
                                            disabled={isSavingHours}
                                          />
                                        </View>
                                      ) : null}
                                    </View>
                                  ) : null}
                                </View>
                              );
                            })}

                            {canEditSchedule ? (
                              <View style={styles.row2}>
                                {hasUnsaved ? (
                                  <View style={{ flex: 1 }}>
                                    <PrimaryButton
                                      label={t('lessorPortal.undoBtn')}
                                      onPress={() => setDraft(storedHours.map((w) => ({ ...w })))}
                                      variant="outline"
                                      compact
                                      disabled={isSavingHours}
                                    />
                                  </View>
                                ) : null}
                                <View style={{ flex: 1 }}>
                                  <PrimaryButton
                                    label={isSavingHours ? t('lessorPortal.savingHoursBtn') : t('lessorPortal.saveHoursBtn')}
                                    onPress={() => void handleSaveOperatingHours(g)}
                                    variant="forest"
                                    compact
                                    disabled={isSavingHours || isLoadingHours}
                                  />
                                </View>
                              </View>
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                    );
                  })() : null}

                  {unitsByGroup[g.groupId] ? (
                    <View style={styles.unitsWrap}>
                      {unitsByGroup[g.groupId].map((u) => (
                        <PillChip
                          key={u.id}
                          label={`${u.unitNumber} (${u.status === 'ACTIVE' ? t('lessorPortal.unitActive') : u.status})`}
                          active={u.status === 'ACTIVE'}
                          onPress={() => void handleToggleUnitStatus(u)}
                        />
                      ))}
                    </View>
                  ) : null}
                </View>
              </FadeSlideIn>
            ))}

            <FadeSlideIn delay={100} distance={10}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{t('lessorPortal.createGroupTitle')}</Text>
                <TextInput
                  value={newGroupCode}
                  onChangeText={setNewGroupCode}
                  placeholder={t('lessorPortal.groupCodePlaceholder')}
                  autoCapitalize="characters"
                  style={styles.input}
                />
                <TextInput
                  value={newGroupName}
                  onChangeText={setNewGroupName}
                  placeholder={t('lessorPortal.groupNamePlaceholder')}
                  style={styles.input}
                />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {sports.map((s) => (
                    <PillChip
                      key={s.code}
                      label={s.name}
                      active={newGroupSport === s.code}
                      onPress={() => {
                        setNewGroupSport(s.code);
                        setNewGroupFormatCodes([]);
                      }}
                    />
                  ))}
                </ScrollView>
                <View style={{ gap: 6 }}>
                  <Text style={styles.muted}>{t('lessorPortal.createFormatsTitle')}</Text>
                  <Text style={[styles.muted, { fontSize: 11 }]}>{t('lessorPortal.createFormatsHint')}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {formatsForSport(newGroupSport).map((f) => {
                      const active = newGroupFormatCodes.includes(f.code);
                      return (
                        <PillChip
                          key={f.code}
                          label={`${courtFormatLabel(f, lang)} (${f.simultaneousPlayers})`}
                          active={active}
                          onPress={() =>
                            setNewGroupFormatCodes((prev) =>
                              prev.includes(f.code) ? prev.filter((c) => c !== f.code) : [...prev, f.code]
                            )
                          }
                        />
                      );
                    })}
                  </ScrollView>
                </View>
                <View style={styles.row2}>
                  <TextInput
                    value={newGroupUnits}
                    onChangeText={setNewGroupUnits}
                    placeholder={t('lessorPortal.unitsCountPlaceholder')}
                    keyboardType="numeric"
                    style={[styles.input, { flex: 1 }]}
                  />
                  <TextInput
                    value={newGroupPrice}
                    onChangeText={setNewGroupPrice}
                    placeholder={t('lessorPortal.basePricePlaceholder')}
                    keyboardType="numeric"
                    style={[styles.input, { flex: 1 }]}
                  />
                </View>
                <View style={{ gap: 6 }}>
                  <Text style={styles.muted}>{t('lessorPortal.createCheckinModeTitle')}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {(
                      [
                        { id: 'QR_STAFF' as const, label: t('lessorPortal.checkinModeQrOnly') },
                        { id: 'PIN_COUNTER' as const, label: t('lessorPortal.checkinModePinOnly') },
                        { id: 'QR_AND_PIN' as const, label: t('lessorPortal.checkinModeBoth') },
                      ] as const
                    ).map((opt) => (
                      <PillChip
                        key={opt.id}
                        label={opt.label}
                        active={newGroupCheckinMode === opt.id}
                        onPress={() => setNewGroupCheckinMode(opt.id)}
                      />
                    ))}
                  </ScrollView>
                </View>
                <View style={styles.rowBetween}>
                  <Text style={styles.muted}>{t('lessorPortal.allowDirectSwitch')}</Text>
                  <Switch value={newGroupAllowDirect} onValueChange={setNewGroupAllowDirect} />
                </View>
                <PrimaryButton label={t('lessorPortal.createGroupBtn')} onPress={() => void handleCreateGroup()} variant="coral" />
              </View>
            </FadeSlideIn>
          </>
        ) : null}

        {subTab === 'ORDERS' ? (
          orders.map((o, idx) => (
            <FadeSlideIn key={o.reservationId} delay={Math.min(idx * 30, 180)} distance={8}>
              <View
                style={[
                  styles.accentCard,
                  { borderLeftColor: o.status === 'CONFIRMED' ? COLORS.coral : COLORS.forest },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    {o.unitNumber} • {o.customerName}
                  </Text>
                  <Text style={styles.badge}>{o.status}</Text>
                </View>
                <Text style={styles.muted}>
                  {o.groupName} • {o.slotLabel}
                </Text>
                <View style={styles.orderMoneyStrip}>
                  <Text style={styles.muted}>{t('lessorPortal.paidOnlineLine', { amount: formatVnd(o.paidEscrow) })}</Text>
                  <Text
                    style={[
                      styles.boldText,
                      { color: o.remainingAtVenue > 0 ? COLORS.coral : COLORS.forest },
                    ]}
                  >
                    {t('lessorPortal.collectMoreLine', { amount: formatVnd(o.remainingAtVenue) })}
                  </Text>
                </View>
                {o.status === 'CONFIRMED' ? (
                  <PrimaryButton
                    label={
                      o.remainingAtVenue > 0
                        ? t('lessorPortal.collectCheckinBtn', { amount: formatVnd(o.remainingAtVenue) })
                        : t('lessorPortal.manualCheckinBtn')
                    }
                    onPress={() => void handleManualCheckIn(o.reservationId, o.remainingAtVenue)}
                    variant="forest"
                    compact
                  />
                ) : null}
              </View>
            </FadeSlideIn>
          ))
        ) : null}

        {subTab === 'WALLET' && wallet ? (
          <>
            <FadeSlideIn delay={40} distance={10}>
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{t('lessorPortal.walletTitle')}</Text>
                  <View
                    style={[
                      styles.kycPill,
                      { backgroundColor: wallet.bankVerified ? COLORS.mint : '#FEF3C7' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.kycPillText,
                        { color: wallet.bankVerified ? COLORS.forest : '#92400E' },
                      ]}
                    >
                      {wallet.bankVerified ? t('lessorPortal.kycVerifiedBadge') : t('lessorPortal.kycPendingBadge')}
                    </Text>
                  </View>
                </View>

                <Text style={styles.muted}>
                  {t('lessorPortal.legalEntityLine', { name: wallet.legalEntityName, tax: wallet.taxCode })}
                </Text>
                <Text style={styles.muted}>
                  {t('lessorPortal.bankLine', {
                    bank: wallet.bankCode,
                    acct: wallet.maskedBankAccountNumber,
                    holder: wallet.bankAccountHolder,
                  })}
                </Text>

                <View style={styles.walletHeroBox}>
                  <Text style={styles.walletSubLbl}>{t('lessorPortal.withdrawableLabel')}</Text>
                  <Text style={styles.balanceVal}>{formatVnd(wallet.withdrawableBalance)}</Text>
                  <View style={styles.walletMetaRow}>
                    <View style={styles.walletMetaCell}>
                      <Text style={styles.muted}>{t('lessorPortal.held24hLabel')}</Text>
                      <Text style={styles.boldText}>{formatVnd(wallet.heldBalance ?? 0)}</Text>
                    </View>
                    <View style={styles.walletMetaCell}>
                      <Text style={styles.muted}>{t('lessorPortal.reservedLabel')}</Text>
                      <Text style={styles.boldText}>{formatVnd(wallet.reservedBalance ?? 0)}</Text>
                    </View>
                    <View style={styles.walletMetaCell}>
                      <Text style={styles.muted}>{t('lessorPortal.debtLabel')}</Text>
                      <Text style={[styles.boldText, { color: COLORS.coral }]}>
                        {formatVnd(wallet.commissionDebt ?? 0)}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.muted}>
                    {t('lessorPortal.gmvDisbursedLine', {
                      gmv: formatVnd(wallet.grossGmv),
                      disbursed: formatVnd(wallet.alreadyDisbursed),
                    })}
                  </Text>
                </View>

                {(wallet.commissionDebt ?? 0) > 0 ? (
                  <View style={{ gap: SPACING.sm, marginTop: 4 }}>
                    <PrimaryButton
                      label={t('lessorPortal.debtQrBtn', { amount: formatVnd(wallet.commissionDebt ?? 0) })}
                      onPress={() => void handleRequestDebtQr()}
                      variant="coral"
                      compact
                    />
                    {debtQr ? (
                      <QrMatrixView
                        value={debtQr.payload}
                        size={176}
                        caption={t('lessorPortal.debtQrCaption', { amount: formatVnd(debtQr.amount), ref: debtQr.reference })}
                      />
                    ) : null}
                  </View>
                ) : null}

                <TextInput
                  value={payoutAmount}
                  onChangeText={setPayoutAmount}
                  placeholder={t('lessorPortal.payoutAmountPlaceholder')}
                  keyboardType="numeric"
                  style={styles.input}
                />
                <TextInput
                  value={payoutNote}
                  onChangeText={setPayoutNote}
                  placeholder={t('lessorPortal.payoutNotePlaceholder')}
                  style={styles.input}
                />
                <PrimaryButton
                  label={t('lessorPortal.submitPayoutBtn')}
                  onPress={() => void handleSubmitPayout()}
                  variant="forest"
                />
              </View>
            </FadeSlideIn>

            {wallet.settlementHistory.map((s) => (
              <View key={s.settlementId} style={[styles.accentCard, { borderLeftColor: COLORS.sky }]}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    {s.settlementCode} • {formatVnd(s.disbursedAmount)}
                  </Text>
                  <Ionicons name="checkmark-done-circle" size={18} color={COLORS.forest} />
                </View>
                <Text style={styles.muted}>
                  {t('lessorPortal.settlementLine', { ref: s.bankTransferRef, time: formatDateTimeVi(s.disbursedAt) })}
                </Text>
              </View>
            ))}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('lessorPortal.bankKycCardTitle')}</Text>
              <View style={styles.row2}>
                <TextInput
                  value={kycBankCode}
                  onChangeText={setKycBankCode}
                  placeholder={t('lessorPortal.bankCodePlaceholder')}
                  autoCapitalize="characters"
                  style={[styles.input, { flex: 0.7 }]}
                />
                <TextInput
                  value={kycBankAcc}
                  onChangeText={setKycBankAcc}
                  placeholder={t('lessorPortal.bankAccPlaceholder')}
                  keyboardType="numeric"
                  style={[styles.input, { flex: 1.3 }]}
                />
              </View>
              <TextInput
                value={kycBankHolder}
                onChangeText={setKycBankHolder}
                placeholder={t('lessorPortal.bankHolderPlaceholder')}
                autoCapitalize="characters"
                style={styles.input}
              />
              <View style={styles.row2}>
                <TextInput
                  value={kycRepName}
                  onChangeText={setKycRepName}
                  placeholder={t('lessorPortal.repNamePlaceholder')}
                  style={[styles.input, { flex: 1 }]}
                />
                <TextInput
                  value={kycRepCccd}
                  onChangeText={setKycRepCccd}
                  placeholder={t('lessorPortal.repCccdPlaceholder')}
                  keyboardType="numeric"
                  style={[styles.input, { flex: 1 }]}
                />
              </View>
              <PrimaryButton
                label={t('lessorPortal.submitBankKycBtn')}
                onPress={() => void handleSubmitBankKyc()}
                variant="outline"
                compact
              />
            </View>
          </>
        ) : null}

        {subTab === 'STAFF' ? (
          <>
            <FadeSlideIn delay={40} distance={10}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{t('lessorPortal.createStaffTitle')}</Text>
                <View style={styles.row2}>
                  <TextInput
                    value={staffLastName}
                    onChangeText={setStaffLastName}
                    placeholder={t('lessorPortal.staffLastNamePlaceholder')}
                    style={[styles.input, { flex: 1 }]}
                  />
                  <TextInput
                    value={staffFirstName}
                    onChangeText={setStaffFirstName}
                    placeholder={t('lessorPortal.staffFirstNamePlaceholder')}
                    style={[styles.input, { flex: 1 }]}
                  />
                </View>
                <TextInput
                  value={staffUsername}
                  onChangeText={setStaffUsername}
                  placeholder={t('lessorPortal.staffUserPlaceholder')}
                  autoCapitalize="none"
                  style={styles.input}
                />
                <TextInput
                  value={staffEmail}
                  onChangeText={setStaffEmail}
                  placeholder={t('lessorPortal.staffEmailPlaceholder')}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.input}
                />
                <TextInput
                  value={staffPassword}
                  onChangeText={setStaffPassword}
                  placeholder={t('lessorPortal.staffPassPlaceholder')}
                  secureTextEntry
                  style={styles.input}
                />
                <PrimaryButton
                  label={t('lessorPortal.createStaffBtn')}
                  onPress={() => void handleCreateStaff()}
                  variant="forest"
                  compact
                />
              </View>
            </FadeSlideIn>

            {staffList.map((st, idx) => (
              <FadeSlideIn key={st.id} delay={Math.min(idx * 30, 160)} distance={8}>
                <View style={styles.staffCard}>
                  <View style={styles.avatarBadge}>
                    <Text style={styles.avatarText}>
                      {`${st.lastName?.[0] || ''}${st.firstName?.[0] || st.username?.[0] || 'S'}`.toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.cardTitle}>
                      {st.lastName} {st.firstName} (@{st.username})
                    </Text>
                    <Text style={styles.muted}>{st.email}</Text>
                  </View>
                  <Text style={styles.badge}>{st.status}</Text>
                </View>
              </FadeSlideIn>
            ))}
          </>
        ) : null}

        {subTab === 'REVIEWS' ? (
          reviews.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.muted}>{t('lessorPortal.emptyReviews')}</Text>
            </View>
          ) : (
            reviews.map((rev, idx) => (
              <FadeSlideIn key={rev.id} delay={Math.min(idx * 30, 180)} distance={8}>
                <View style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>
                      {rev.authorName} • {formatReviewStars(rev.rating)}
                    </Text>
                    <Text style={styles.badge}>{rev.groupName || t('lessorPortal.fallbackGroupBadge')}</Text>
                  </View>
                  <Text style={styles.reviewBody}>{rev.comment || t('lessorPortal.noWrittenComment')}</Text>
                  {rev.lessorReply ? (
                    <View style={styles.replyBanner}>
                      <Text style={styles.replyBannerText}>{t('lessorPortal.yourReply', { reply: rev.lessorReply })}</Text>
                    </View>
                  ) : (
                    <View style={{ gap: SPACING.xs + 2 }}>
                      <TextInput
                        value={replyDrafts[rev.id] || ''}
                        onChangeText={(v) => setReplyDrafts((prev) => ({ ...prev, [rev.id]: v }))}
                        placeholder={t('lessorPortal.replyPlaceholder')}
                        style={styles.input}
                      />
                      <PrimaryButton
                        label={t('lessorPortal.sendReplyBtn')}
                        onPress={() => void handleReplyReview(rev.id)}
                        variant="forest"
                        compact
                      />
                    </View>
                  )}
                </View>
              </FadeSlideIn>
            ))
          )
        ) : null}
      </ScrollView>

      <CourtModelEditorModal
        visible={editingModelListing !== null}
        tenantId={tenantId}
        listing={editingModelListing}
        onClose={() => setEditingModelListing(null)}
        onSaved={async () => {
          await loadPortal();
          await onCatalogueChanged();
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  tabBar: {
    flexGrow: 0,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tabContent: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, gap: SPACING.sm },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  commandHero: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xxl,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    ...SHADOWS.card,
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  rolePillText: { fontSize: 10.5, fontWeight: '800', color: COLORS.mint, letterSpacing: 0.5 },
  chatHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  chatHeaderBtnText: { fontSize: 11.5, fontWeight: '800', color: COLORS.forest },
  heroGridRow: { flexDirection: 'row', gap: SPACING.sm },
  heroStatCell: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: SPACING.md,
    gap: 3,
  },
  heroStatLbl: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.72)' },
  heroStatValMint: { fontSize: 16, fontWeight: '900', color: COLORS.mint },
  heroStatValWhite: { fontSize: 16, fontWeight: '900', color: COLORS.white },
  heroStatValCoral: { fontSize: 16, fontWeight: '900', color: '#FDBA74' },
  quickNavGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  quickNavTile: {
    width: '31%',
    flexGrow: 1,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    alignItems: 'center',
    gap: 3,
  },
  quickNavLbl: { fontSize: 11.5, fontWeight: '700', color: COLORS.ink },
  quickNavCnt: { fontSize: 13, fontWeight: '900', color: COLORS.forest },
  row2: { flexDirection: 'row', gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  iconTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  forestIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: COLORS.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
    ...SHADOWS.card,
  },
  accentCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderLeftWidth: 4,
    padding: SPACING.lg,
    gap: SPACING.sm,
    ...SHADOWS.soft,
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink, flex: 1 },
  muted: { fontSize: 12, color: COLORS.muted },
  boldText: { fontSize: 12.5, fontWeight: '800', color: COLORS.ink },
  pubBadge: { borderRadius: RADII.pill, paddingHorizontal: 9, paddingVertical: 3 },
  pubBadgeText: { fontSize: 10.5, fontWeight: '800' },
  groupStatsStrip: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 8,
  },
  groupStatBox: { flex: 1, gap: 2 },
  orderMoneyStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  walletHeroBox: {
    backgroundColor: '#F3F8F5',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: '#D1E7DA',
    padding: SPACING.md,
    gap: 6,
  },
  walletSubLbl: { fontSize: 11, fontWeight: '700', color: COLORS.forest },
  walletMetaRow: { flexDirection: 'row', gap: 8, paddingTop: 4 },
  walletMetaCell: { flex: 1, gap: 2 },
  kycPill: { borderRadius: RADII.pill, paddingHorizontal: 9, paddingVertical: 3 },
  kycPillText: { fontSize: 10.5, fontWeight: '800' },
  staffCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    ...SHADOWS.soft,
  },
  avatarBadge: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: COLORS.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 13.5, fontWeight: '900', color: COLORS.mint },
  reviewBody: { fontSize: 13, color: COLORS.bodyInk, lineHeight: 19 },
  replyBanner: {
    backgroundColor: '#F0FDF4',
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  replyBannerText: { fontSize: 12.5, color: COLORS.forest, fontWeight: '700' },
  badge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.mintInk,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.ink,
  },
  unitsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  hoursPanel: {
    backgroundColor: '#F6FAF7',
    borderWidth: 1,
    borderColor: '#C7DDD0',
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 8,
  },
  hoursDayBox: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 6,
  },
  hoursShiftBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.sm,
    padding: SPACING.sm,
    gap: 6,
  },
  unsavedPill: {
    backgroundColor: '#FEF3C7',
    borderRadius: RADII.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  unsavedPillText: { fontSize: 10.5, fontWeight: '800', color: '#92400E' },
  readOnlyBanner: {
    backgroundColor: '#FEF3C7',
    borderRadius: RADII.md,
    padding: SPACING.sm,
  },
  balanceVal: { fontSize: 25, fontWeight: '900', color: COLORS.forest },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  noticeText: { flex: 1, fontSize: 12.5, color: COLORS.forest, fontWeight: '700' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  errorText: { flex: 1, fontSize: 12.5, color: COLORS.danger, fontWeight: '700' },
});
