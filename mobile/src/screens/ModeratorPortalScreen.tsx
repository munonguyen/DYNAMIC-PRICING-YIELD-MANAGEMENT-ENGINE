import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type {
  AuthSession,
  ModerationDashboardOverview,
  ModerationKycOverview,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi } from '@/utils/formatters';
import { PillChip } from '@/components/common/PillChip';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { FadeSlideIn, PulseDot } from '@/components/common/MotionPrimitives';

interface ModeratorPortalScreenProps {
  session: AuthSession;
}

type ModSubTab = 'POSTS' | 'REPORTS' | 'BANK_KYC' | 'ID_KYC';

export const ModeratorPortalScreen: React.FC<ModeratorPortalScreenProps> = () => {
  const { t } = useTranslation();
  const modNotePresets = (t('moderatorPortal.presets', { returnObjects: true }) as string[]) || [];
  const [subTab, setSubTab] = useState<ModSubTab>('POSTS');
  const [overview, setOverview] = useState<ModerationDashboardOverview | null>(null);
  const [kycOverview, setKycOverview] = useState<ModerationKycOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [modNote, setModNote] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadModeration = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, kyc] = await Promise.all([
        mobileApiClient.getModerationOverview(),
        mobileApiClient.getModerationKycOverview(),
      ]);
      setOverview(ov);
      setKycOverview(kyc);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('moderatorPortal.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadModeration();
  }, [loadModeration]);

  const handlePostDecision = async (postId: string, action: 'APPROVE' | 'REJECT' | 'HIDE') => {
    setError(null);
    try {
      await mobileApiClient.decideModerationPost(
        postId,
        action,
        modNote.trim() || undefined,
      );
      setModNote('');
      setNotice(t('moderatorPortal.postUpdated', { action }));
      await loadModeration();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('moderatorPortal.postFailed'));
    }
  };

  const handleReportResolve = async (reportId: string, action: 'ACTION' | 'DISMISS') => {
    setError(null);
    try {
      await mobileApiClient.resolveModerationReport(
        reportId,
        action,
        modNote.trim() || undefined,
      );
      setModNote('');
      setNotice(t('moderatorPortal.reportResolved', { action }));
      await loadModeration();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('moderatorPortal.reportFailed'));
    }
  };

  const handleBankKycDecision = async (requestId: string, action: 'APPROVE' | 'REJECT') => {
    setError(null);
    try {
      await mobileApiClient.decideModerationBankKyc(
        requestId,
        action,
        modNote.trim() ||
          (action === 'APPROVE'
            ? t('moderatorPortal.defaultApproveBank')
            : t('moderatorPortal.defaultRejectBank')),
      );
      setModNote('');
      setNotice(
        action === 'APPROVE'
          ? t('moderatorPortal.bankApproved')
          : t('moderatorPortal.bankRejected'),
      );
      await loadModeration();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('moderatorPortal.bankFailed'));
    }
  };

  const handleIdentityKycDecision = async (
    submissionId: string,
    action: 'VERIFIED' | 'REJECTED',
  ) => {
    setError(null);
    try {
      await mobileApiClient.decideModerationIdentityKyc(
        submissionId,
        action,
        modNote.trim() || undefined,
      );
      setModNote('');
      setNotice(t('moderatorPortal.identityUpdated', { action }));
      await loadModeration();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('moderatorPortal.identityFailed'));
    }
  };

  const totalPending =
    (overview?.pendingPostCount ?? 0) +
    (overview?.openReportCount ?? 0) +
    (kycOverview?.pendingBankKycCount ?? 0) +
    (kycOverview?.pendingIdentityKycCount ?? 0);

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabContent}
      >
        <PillChip
          label={t('moderatorPortal.tabPosts', { count: overview?.pendingPostCount ?? 0 })}
          icon="document-text-outline"
          active={subTab === 'POSTS'}
          onPress={() => setSubTab('POSTS')}
        />
        <PillChip
          label={t('moderatorPortal.tabReports', { count: overview?.openReportCount ?? 0 })}
          icon="flag-outline"
          active={subTab === 'REPORTS'}
          onPress={() => setSubTab('REPORTS')}
        />
        <PillChip
          label={t('moderatorPortal.tabBankKyc', { count: kycOverview?.pendingBankKycCount ?? 0 })}
          icon="card-outline"
          active={subTab === 'BANK_KYC'}
          onPress={() => setSubTab('BANK_KYC')}
        />
        <PillChip
          label={t('moderatorPortal.tabIdKyc', { count: kycOverview?.pendingIdentityKycCount ?? 0 })}
          icon="person-circle-outline"
          active={subTab === 'ID_KYC'}
          onPress={() => setSubTab('ID_KYC')}
        />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void loadModeration()}
            tintColor={COLORS.forest}
          />
        }
      >
        {/* Trust & Safety Command Banner */}
        <FadeSlideIn delay={0} distance={10}>
          <View style={styles.commandHero}>
            <View style={styles.rowBetween}>
              <View style={styles.rolePill}>
                <PulseDot color={totalPending > 0 ? '#FDBA74' : COLORS.mint} size={7} />
                <Text style={styles.rolePillText}>{t('moderatorPortal.heroRole')}</Text>
              </View>
              <View style={styles.backlogPill}>
                <Text style={styles.backlogPillText}>{t('moderatorPortal.pendingBacklog', { count: totalPending })}</Text>
              </View>
            </View>

            <View style={styles.kpiGrid}>
              <Pressable onPress={() => setSubTab('POSTS')} style={styles.kpiTile}>
                <Text style={styles.kpiNum}>{overview?.pendingPostCount ?? 0}</Text>
                <Text style={styles.kpiLbl}>{t('moderatorPortal.kpiPosts')}</Text>
              </Pressable>
              <Pressable onPress={() => setSubTab('REPORTS')} style={styles.kpiTile}>
                <Text style={[styles.kpiNum, { color: '#FDBA74' }]}>
                  {overview?.openReportCount ?? 0}
                </Text>
                <Text style={styles.kpiLbl}>{t('moderatorPortal.kpiReports')}</Text>
              </Pressable>
              <Pressable onPress={() => setSubTab('BANK_KYC')} style={styles.kpiTile}>
                <Text style={[styles.kpiNum, { color: '#7DD3FC' }]}>
                  {kycOverview?.pendingBankKycCount ?? 0}
                </Text>
                <Text style={styles.kpiLbl}>{t('moderatorPortal.kpiBank')}</Text>
              </Pressable>
              <Pressable onPress={() => setSubTab('ID_KYC')} style={styles.kpiTile}>
                <Text style={styles.kpiNum}>{kycOverview?.pendingIdentityKycCount ?? 0}</Text>
                <Text style={styles.kpiLbl}>{t('moderatorPortal.kpiIdentity')}</Text>
              </Pressable>
            </View>
          </View>
        </FadeSlideIn>

        {/* Quick Decision Note + Preset Reason Chips */}
        <FadeSlideIn delay={50} distance={10}>
          <View style={styles.card}>
            <View style={styles.iconTitleRow}>
              <View style={styles.forestIconBadge}>
                <Ionicons name="create-outline" size={16} color={COLORS.forest} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{t('moderatorPortal.noteTitle')}</Text>
                <Text style={styles.muted}>{t('moderatorPortal.noteSubtitle')}</Text>
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.presetsRow}
            >
              {modNotePresets.map((preset) => {
                const selected = modNote === preset;
                return (
                  <Pressable
                    key={preset}
                    onPress={() => setModNote(selected ? '' : preset)}
                    style={[styles.presetChip, selected && styles.presetChipActive]}
                  >
                    <Text style={[styles.presetChipText, selected && { color: COLORS.white }]}>
                      {preset}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <TextInput
              value={modNote}
              onChangeText={setModNote}
              placeholder={t('moderatorPortal.notePlaceholder')}
              placeholderTextColor={COLORS.subtleText}
              style={styles.input}
            />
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

        {subTab === 'POSTS' ? (
          (overview?.pendingPosts ?? []).length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="checkmark-done-circle-outline" size={32} color={COLORS.forest} />
              <Text style={styles.muted}>{t('moderatorPortal.emptyPosts')}</Text>
            </View>
          ) : (
            (overview?.pendingPosts ?? []).map((p, idx) => (
              <FadeSlideIn key={p.id} delay={Math.min(idx * 40, 200)} distance={8}>
                <View style={[styles.triageCard, { borderLeftColor: COLORS.forest }]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{p.title || p.postType}</Text>
                    <Text style={styles.badge}>{p.sportCode || 'COMMUNITY'}</Text>
                  </View>
                  <Text style={styles.muted}>{t('moderatorPortal.authorLabel', { name: p.authorName })}</Text>
                  <View style={styles.excerptBox}>
                    <Text style={styles.bodyText}>{p.body}</Text>
                  </View>
                  <View style={styles.row2}>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('moderatorPortal.approveBtn')}
                        onPress={() => void handlePostDecision(p.id, 'APPROVE')}
                        variant="forest"
                        compact
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('moderatorPortal.rejectBtn')}
                        onPress={() => void handlePostDecision(p.id, 'REJECT')}
                        variant="danger"
                        compact
                      />
                    </View>
                  </View>
                </View>
              </FadeSlideIn>
            ))
          )
        ) : null}

        {subTab === 'REPORTS' ? (
          (overview?.openReports ?? []).length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="shield-checkmark-outline" size={32} color={COLORS.forest} />
              <Text style={styles.muted}>{t('moderatorPortal.emptyReports')}</Text>
            </View>
          ) : (
            (overview?.openReports ?? []).map((rep, idx) => (
              <FadeSlideIn key={rep.id} delay={Math.min(idx * 40, 200)} distance={8}>
                <View style={[styles.triageCard, { borderLeftColor: COLORS.coral }]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>
                      {rep.targetType} • {rep.reasonCode}
                    </Text>
                    <Text style={[styles.badge, { backgroundColor: '#FFEDD5', color: COLORS.coral }]}>
                      {rep.status}
                    </Text>
                  </View>
                  <Text style={styles.muted}>
                    {t('moderatorPortal.reporterLine', { name: rep.reporterName, time: formatDateTimeVi(rep.createdAt) })}
                  </Text>
                  {rep.targetExcerpt ? (
                    <View style={[styles.excerptBox, { borderColor: '#FED7AA', backgroundColor: '#FFFBF5' }]}>
                      <Text style={styles.bodyText}>“{rep.targetExcerpt}”</Text>
                    </View>
                  ) : null}
                  <View style={styles.row2}>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('moderatorPortal.actionHideBtn')}
                        onPress={() => void handleReportResolve(rep.id, 'ACTION')}
                        variant="coral"
                        compact
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('moderatorPortal.dismissBtn')}
                        onPress={() => void handleReportResolve(rep.id, 'DISMISS')}
                        variant="outline"
                        compact
                      />
                    </View>
                  </View>
                </View>
              </FadeSlideIn>
            ))
          )
        ) : null}

        {subTab === 'BANK_KYC' ? (
          (kycOverview?.bankKycRequests ?? []).length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="card-outline" size={32} color={COLORS.sky} />
              <Text style={styles.muted}>{t('moderatorPortal.emptyBankKyc')}</Text>
            </View>
          ) : (
            (kycOverview?.bankKycRequests ?? []).map((req, idx) => (
              <FadeSlideIn key={req.id} delay={Math.min(idx * 40, 200)} distance={8}>
                <View style={[styles.triageCard, { borderLeftColor: COLORS.sky }]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>
                      {req.requestCode} • {req.tenantName}
                    </Text>
                    <Text style={[styles.badge, { backgroundColor: COLORS.skySoft, color: COLORS.sky }]}>
                      {req.status}
                    </Text>
                  </View>
                  <View style={styles.excerptBox}>
                    <Text style={styles.detailLine}>
                      {t('moderatorPortal.bankLine')} <Text style={styles.boldText}>{req.bankCode}</Text> •{' '}
                      {req.maskedBankAccountNumber}
                    </Text>
                    <Text style={styles.detailLine}>
                      {t('moderatorPortal.accountHolderLine')} <Text style={styles.boldText}>{req.bankAccountHolder}</Text>
                    </Text>
                    <Text style={styles.muted}>
                      {t('moderatorPortal.repLine', { name: req.representativeName, cccd: req.maskedRepresentativeCccd || 'CCCD' })}
                    </Text>
                  </View>
                  {req.status === 'PENDING_KYC_VERIFY' ? (
                    <View style={styles.row2}>
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          label={t('moderatorPortal.verifyAccountBtn')}
                          onPress={() => void handleBankKycDecision(req.id, 'APPROVE')}
                          variant="forest"
                          compact
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          label={t('moderatorPortal.rejectBtn')}
                          onPress={() => void handleBankKycDecision(req.id, 'REJECT')}
                          variant="danger"
                          compact
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              </FadeSlideIn>
            ))
          )
        ) : null}

        {subTab === 'ID_KYC' ? (
          (kycOverview?.identityKycSubmissions ?? []).length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="id-card-outline" size={32} color={COLORS.forest} />
              <Text style={styles.muted}>{t('moderatorPortal.emptyIdentityKyc')}</Text>
            </View>
          ) : (
            (kycOverview?.identityKycSubmissions ?? []).map((sub, idx) => (
              <FadeSlideIn key={sub.id} delay={Math.min(idx * 40, 200)} distance={8}>
                <View style={[styles.triageCard, { borderLeftColor: COLORS.forest }]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>
                      {sub.fullName} (@{sub.username})
                    </Text>
                    <Text style={styles.badge}>{sub.status}</Text>
                  </View>
                  <View style={styles.excerptBox}>
                    <Text style={styles.detailLine}>
                      {t('moderatorPortal.submissionCodeLabel')} <Text style={styles.boldText}>{sub.submissionCode}</Text>
                    </Text>
                    <Text style={styles.detailLine}>
                      {t('moderatorPortal.cccdNumberLabel')} <Text style={styles.boldText}>{sub.maskedCccdNumber}</Text>
                    </Text>
                  </View>
                  {sub.status === 'PENDING_KYC_VERIFY' ? (
                    <View style={styles.row2}>
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          label={t('moderatorPortal.verifyCccdBtn')}
                          onPress={() => void handleIdentityKycDecision(sub.id, 'VERIFIED')}
                          variant="forest"
                          compact
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          label={t('moderatorPortal.rejectBtn')}
                          onPress={() => void handleIdentityKycDecision(sub.id, 'REJECTED')}
                          variant="danger"
                          compact
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              </FadeSlideIn>
            ))
          )
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  tabBar: {
    flexGrow: 0,
    backgroundColor: COLORS.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  tabContent: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm + 2, gap: SPACING.sm },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  commandHero: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xxl,
    padding: SPACING.lg,
    gap: SPACING.md,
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
  backlogPill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  backlogPillText: { fontSize: 11, fontWeight: '800', color: COLORS.white },
  kpiGrid: { flexDirection: 'row', gap: 8 },
  kpiTile: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 2,
  },
  kpiNum: { fontSize: 18, fontWeight: '900', color: COLORS.mint },
  kpiLbl: { fontSize: 10, fontWeight: '700', color: 'rgba(255,255,255,0.72)', textAlign: 'center' },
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
  presetsRow: { gap: 6, paddingVertical: 2 },
  presetChip: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  presetChipActive: { backgroundColor: COLORS.forest, borderColor: COLORS.forest },
  presetChipText: { fontSize: 11.5, fontWeight: '700', color: COLORS.ink },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
    ...SHADOWS.card,
  },
  triageCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderLeftWidth: 4,
    padding: SPACING.lg,
    gap: SPACING.sm,
    ...SHADOWS.soft,
  },
  excerptBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: SPACING.md,
    gap: 3,
  },
  detailLine: { fontSize: 12.5, color: COLORS.bodyInk },
  boldText: { fontWeight: '800', color: COLORS.ink },
  emptyCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: { ...TYPOGRAPHY.cardTitle, color: COLORS.ink, flex: 1 },
  bodyText: { fontSize: 13, color: COLORS.bodyInk, lineHeight: 19 },
  muted: { fontSize: 12, color: COLORS.muted },
  badge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.forest,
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
