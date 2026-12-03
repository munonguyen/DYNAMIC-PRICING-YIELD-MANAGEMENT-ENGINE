import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type {
  AdminAuditLogEntry,
  AdminRbacMatrix,
  AdminTenantOverview,
  AdminUserAccount,
  AnalyticsDashboardData,
  AuthSession,
  LessorApplicationRecord,
  RoleCode,
  SportTypeItem,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { FadeSlideIn, PulseDot } from '@/components/common/MotionPrimitives';

interface AdminPortalScreenProps {
  session: AuthSession;
  sports: SportTypeItem[];
  onOpenPricingStudio: () => void;
  onCatalogueChanged: () => Promise<void> | void;
}

type AdminSubTab = 'OVERVIEW' | 'KYC' | 'TENANTS' | 'USERS' | 'AUDIT';

function getRiskPalette(score: number, t: TFunction) {
  if (score >= 70) return { bg: COLORS.dangerBg, ink: COLORS.danger, label: t('adminPortal.riskHigh', { score }) };
  if (score >= 35) return { bg: '#FEF3C7', ink: '#92400E', label: t('adminPortal.riskReview', { score }) };
  return { bg: COLORS.mint, ink: COLORS.forest, label: t('adminPortal.riskSafe', { score }) };
}

export const AdminPortalScreen: React.FC<AdminPortalScreenProps> = ({
  sports,
  onOpenPricingStudio,
  onCatalogueChanged,
}) => {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<AdminSubTab>('OVERVIEW');
  const [analytics, setAnalytics] = useState<AnalyticsDashboardData | null>(null);
  const [tenants, setTenants] = useState<AdminTenantOverview[]>([]);
  const [users, setUsers] = useState<AdminUserAccount[]>([]);
  const [kycQueue, setKycQueue] = useState<LessorApplicationRecord[]>([]);
  const [rbacMatrix, setRbacMatrix] = useState<AdminRbacMatrix | null>(null);
  const [audits, setAudits] = useState<AdminAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const [newSportCode, setNewSportCode] = useState('');
  const [newSportName, setNewSportName] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ana, tns, usrs, kyc, rbac, logs] = await Promise.all([
        mobileApiClient.fetchPlatformAnalytics(14),
        mobileApiClient.fetchAdminTenants(),
        mobileApiClient.fetchAdminUsers(userSearch),
        mobileApiClient.listLessorApplications(),
        mobileApiClient.fetchAdminRbacMatrix(),
        mobileApiClient.fetchAdminAuditLogs(undefined, undefined, 40),
      ]);
      setAnalytics(ana);
      setTenants(tns);
      setUsers(usrs);
      setKycQueue(kyc);
      setRbacMatrix(rbac);
      setAudits(logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminPortal.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [userSearch, t]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const handleReindex = async () => {
    setError(null);
    try {
      const res = await mobileApiClient.triggerReindex();
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminPortal.reindexFailed'));
    }
  };

  const handleCreateSport = async () => {
    if (!newSportCode.trim() || !newSportName.trim()) return;
    setError(null);
    try {
      const created = await mobileApiClient.createSportType(
        newSportCode.trim().toUpperCase(),
        newSportName.trim(),
      );
      setNewSportCode('');
      setNewSportName('');
      setNotice(t('adminPortal.sportAdded', { name: created.name, code: created.code }));
      await onCatalogueChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminPortal.sportAddFailed'));
    }
  };

  const handleReviewKyc = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setError(null);
    try {
      await mobileApiClient.reviewLessorApplication(
        id,
        decision,
        reviewNote.trim() ||
          (decision === 'APPROVED'
            ? t('adminPortal.defaultApproveNote')
            : t('adminPortal.defaultRejectNote')),
      );
      setReviewNote('');
      setNotice(decision === 'APPROVED' ? t('adminPortal.kycApproved') : t('adminPortal.kycRejected'));
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminPortal.kycFailed'));
    }
  };

  const handleToggleTenant = async (tItem: AdminTenantOverview) => {
    const next = tItem.status === 'ACTIVE' ? 'SUSPEND' : 'ACTIVE';
    try {
      await mobileApiClient.updateAdminTenantStatus(tItem.id, next);
      setNotice(t('adminPortal.tenantStatusUpdated', { name: tItem.name, status: next }));
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminPortal.tenantStatusFailed'));
    }
  };

  const handleToggleUser = async (u: AdminUserAccount) => {
    const next = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await mobileApiClient.updateAdminUserStatus(u.id, next);
      setNotice(t('adminPortal.userStatusUpdated', { username: u.username, status: next }));
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminPortal.userStatusFailed'));
    }
  };

  const handleAssignRole = async (u: AdminUserAccount, roleCode: RoleCode) => {
    try {
      await mobileApiClient.assignAdminUserRole(u.id, roleCode, null);
      setNotice(t('adminPortal.roleAssigned', { role: roleCode, username: u.username }));
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminPortal.roleAssignFailed'));
    }
  };

  const pendingKycCount = useMemo(
    () => kycQueue.filter((k) => k.status === 'PENDING_REVIEW').length,
    [kycQueue],
  );
  const activeTenantCount = useMemo(
    () => tenants.filter((tItem) => tItem.status === 'ACTIVE').length,
    [tenants],
  );

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabContent}
      >
        <PillChip label={t('adminPortal.tabOverview')} active={subTab === 'OVERVIEW'} onPress={() => setSubTab('OVERVIEW')} />
        <PillChip
          label={t('adminPortal.tabKyc', { count: pendingKycCount })}
          active={subTab === 'KYC'}
          onPress={() => setSubTab('KYC')}
        />
        <PillChip
          label={t('adminPortal.tabTenants', { count: tenants.length })}
          active={subTab === 'TENANTS'}
          onPress={() => setSubTab('TENANTS')}
        />
        <PillChip
          label={t('adminPortal.tabUsers', { count: users.length })}
          active={subTab === 'USERS'}
          onPress={() => setSubTab('USERS')}
        />
        <PillChip label={t('adminPortal.tabAudit')} active={subTab === 'AUDIT'} onPress={() => setSubTab('AUDIT')} />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadAdminData()} />}
      >
        {/* Platform Executive Governance Banner */}
        <FadeSlideIn delay={0} distance={10}>
          <View style={styles.commandHero}>
            <View style={styles.rowBetween}>
              <View style={styles.rolePill}>
                <PulseDot color={COLORS.mint} size={7} />
                <Text style={styles.rolePillText}>{t('adminPortal.heroRole')}</Text>
              </View>
              <View style={styles.rbacChip}>
                <Text style={styles.rbacChipText}>{t('adminPortal.tenantCountBadge', { count: tenants.length })}</Text>
              </View>
            </View>

            <View style={styles.heroStatsRow}>
              <View style={styles.heroStatCell}>
                <Text style={styles.heroStatLbl}>{t('adminPortal.kpiGmv14d')}</Text>
                <Text style={styles.heroStatValMint}>{formatVnd(analytics?.grossRevenue ?? 0)}</Text>
              </View>
              <View style={styles.heroStatCell}>
                <Text style={styles.heroStatLbl}>{t('adminPortal.kpiActiveTenants')}</Text>
                <Text style={styles.heroStatValWhite}>
                  {activeTenantCount}/{tenants.length}
                </Text>
              </View>
              <View style={styles.heroStatCell}>
                <Text style={styles.heroStatLbl}>{t('adminPortal.kpiPendingKyc')}</Text>
                <Text style={styles.heroStatValCoral}>{pendingKycCount}</Text>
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
                <View style={styles.iconTitleRow}>
                  <View style={styles.forestIconBadge}>
                    <Ionicons name="construct-outline" size={16} color={COLORS.forest} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{t('adminPortal.quickOpsTitle')}</Text>
                    <Text style={styles.muted}>{t('adminPortal.quickOpsSub')}</Text>
                  </View>
                </View>
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton label={t('adminPortal.pricingBtn')} onPress={onOpenPricingStudio} variant="forest" compact />
                  </View>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton label="Reindex Search" onPress={() => void handleReindex()} variant="outline" compact />
                  </View>
                </View>
              </View>
            </FadeSlideIn>

            <FadeSlideIn delay={90} distance={10}>
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{t('adminPortal.sportsTitle', { count: sports.length })}</Text>
                  <Ionicons name="tennisball-outline" size={18} color={COLORS.forest} />
                </View>
                <View style={styles.chipsWrap}>
                  {sports.map((s) => (
                    <View key={s.code} style={styles.sportBadge}>
                      <Text style={styles.sportBadgeText}>
                        {s.name} · {s.code}
                      </Text>
                    </View>
                  ))}
                </View>
                <View style={styles.row2}>
                  <View style={{ flex: 0.9 }}>
                    <TextInput
                      value={newSportCode}
                      onChangeText={setNewSportCode}
                      placeholder={t('adminPortal.sportCodePlaceholder')}
                      autoCapitalize="characters"
                      style={styles.input}
                    />
                  </View>
                  <View style={{ flex: 1.3 }}>
                    <TextInput
                      value={newSportName}
                      onChangeText={setNewSportName}
                      placeholder={t('adminPortal.sportNamePlaceholder')}
                      style={styles.input}
                    />
                  </View>
                </View>
                <PrimaryButton label={t('adminPortal.addSportBtn')} onPress={() => void handleCreateSport()} variant="ink" compact />
              </View>
            </FadeSlideIn>
          </>
        ) : null}

        {subTab === 'KYC' ? (
          <>
            <FadeSlideIn delay={40} distance={10}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{t('adminPortal.kycNoteTitle')}</Text>
                <TextInput
                  value={reviewNote}
                  onChangeText={setReviewNote}
                  placeholder={t('adminPortal.kycNotePlaceholder')}
                  style={styles.input}
                />
              </View>
            </FadeSlideIn>
            {kycQueue.map((k, idx) => {
              const risk = getRiskPalette(k.riskScore ?? 0, t);
              return (
                <FadeSlideIn key={k.id} delay={Math.min(idx * 35, 180)} distance={8}>
                  <View
                    style={[
                      styles.accentCard,
                      {
                        borderLeftColor:
                          k.status === 'PENDING_REVIEW'
                            ? COLORS.coral
                            : k.status === 'APPROVED'
                              ? COLORS.forest
                              : COLORS.danger,
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardTitle}>
                        {k.referenceCode} • {k.venueName}
                      </Text>
                      <Text style={styles.badge}>{k.status}</Text>
                    </View>
                    <View style={styles.detailBox}>
                      <Text style={styles.detailLine}>
                        {t('adminPortal.legalEntityLine')} <Text style={styles.boldText}>{k.legalEntityName}</Text>
                        {t('adminPortal.taxCodeTag', { code: k.taxCode })}
                      </Text>
                      <Text style={styles.muted}>
                        {t('adminPortal.areaLine', { district: k.district, city: k.city })}
                      </Text>
                    </View>
                    <View style={styles.rowBetween}>
                      <View style={[styles.riskBadge, { backgroundColor: risk.bg }]}>
                        <Text style={[styles.riskBadgeText, { color: risk.ink }]}>{risk.label}</Text>
                      </View>
                      <Text style={[styles.muted, { flex: 1, textAlign: 'right' }]} numberOfLines={1}>
                        {k.validationSummary}
                      </Text>
                    </View>
                    {k.status === 'PENDING_REVIEW' ? (
                      <View style={styles.row2}>
                        <View style={{ flex: 1 }}>
                          <PrimaryButton
                            label={t('adminPortal.approveTenantBtn')}
                            onPress={() => void handleReviewKyc(k.id, 'APPROVED')}
                            variant="forest"
                            compact
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <PrimaryButton
                            label={t('adminPortal.rejectBtn')}
                            onPress={() => void handleReviewKyc(k.id, 'REJECTED')}
                            variant="danger"
                            compact
                          />
                        </View>
                      </View>
                    ) : null}
                  </View>
                </FadeSlideIn>
              );
            })}
          </>
        ) : null}

        {subTab === 'TENANTS' ? (
          tenants.map((tItem, idx) => {
            const active = tItem.status === 'ACTIVE';
            return (
              <FadeSlideIn key={tItem.id} delay={Math.min(idx * 30, 180)} distance={8}>
                <View
                  style={[
                    styles.accentCard,
                    { borderLeftColor: active ? COLORS.forest : COLORS.danger },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{tItem.name}</Text>
                    <View
                      style={[
                        styles.statusPill,
                        { backgroundColor: active ? COLORS.mint : COLORS.dangerBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          { color: active ? COLORS.forest : COLORS.danger },
                        ]}
                      >
                        {tItem.status}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.tenantMetaGrid}>
                    <View style={styles.tenantMetaCell}>
                      <Text style={styles.muted}>{t('adminPortal.groupsLabel')}</Text>
                      <Text style={styles.boldText}>
                        {t('adminPortal.groupsOpenCount', { total: tItem.groupCount, open: tItem.publishedGroupCount })}
                      </Text>
                    </View>
                    <View style={styles.tenantMetaCell}>
                      <Text style={styles.muted}>{t('adminPortal.courtsLabel')}</Text>
                      <Text style={styles.boldText}>{t('adminPortal.courtsCountVal', { count: tItem.unitCount })}</Text>
                    </View>
                    <View style={styles.tenantMetaCell}>
                      <Text style={styles.muted}>GMV</Text>
                      <Text style={[styles.boldText, { color: COLORS.forest }]}>
                        {formatVnd(tItem.grossRevenueVnd)}
                      </Text>
                    </View>
                  </View>

                  <PrimaryButton
                    label={active ? t('adminPortal.suspendTenantBtn') : t('adminPortal.activateTenantBtn')}
                    onPress={() => void handleToggleTenant(tItem)}
                    variant={active ? 'danger' : 'forest'}
                    compact
                  />
                </View>
              </FadeSlideIn>
            );
          })
        ) : null}

        {subTab === 'USERS' ? (
          <>
            <FadeSlideIn delay={40} distance={10}>
              <View style={styles.card}>
                <TextInput
                  value={userSearch}
                  onChangeText={setUserSearch}
                  placeholder={t('adminPortal.searchUserPlaceholder')}
                  style={styles.input}
                />
                {rbacMatrix ? (
                  <View style={styles.rbacBar}>
                    <Ionicons name="key-outline" size={14} color={COLORS.sky} />
                    <Text style={styles.rbacBarText}>
                      {t('adminPortal.rbacSummary', { roles: rbacMatrix.roles.length, perms: rbacMatrix.permissions.length })}
                    </Text>
                  </View>
                ) : null}
              </View>
            </FadeSlideIn>
            {users.map((u, idx) => (
              <FadeSlideIn key={u.id} delay={Math.min(idx * 25, 160)} distance={8}>
                <View style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>
                      {u.fullName} (@{u.username})
                    </Text>
                    <Text style={styles.badge}>{u.status}</Text>
                  </View>
                  <Text style={styles.muted}>{u.email}</Text>
                  <View style={styles.chipsWrap}>
                    {u.roles.map((r) => (
                      <View key={`${u.id}-${r.roleCode}`} style={styles.roleTagChip}>
                        <Text style={styles.roleTagText}>{r.roleCode}</Text>
                      </View>
                    ))}
                  </View>
                  <View style={styles.row2}>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={u.status === 'ACTIVE' ? t('adminPortal.lockUserBtn') : t('adminPortal.unlockUserBtn')}
                        onPress={() => void handleToggleUser(u)}
                        variant={u.status === 'ACTIVE' ? 'danger' : 'forest'}
                        compact
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label="+ ACCOUNTANT"
                        onPress={() => void handleAssignRole(u, 'ACCOUNTANT')}
                        variant="outline"
                        compact
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label="+ MODERATOR"
                        onPress={() => void handleAssignRole(u, 'MODERATOR')}
                        variant="outline"
                        compact
                      />
                    </View>
                  </View>
                </View>
              </FadeSlideIn>
            ))}
          </>
        ) : null}

        {subTab === 'AUDIT' ? (
          audits.map((log, idx) => (
            <FadeSlideIn key={log.auditId} delay={Math.min(idx * 20, 150)} distance={6}>
              <View style={[styles.accentCard, { borderLeftColor: COLORS.sky }]}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{log.action}</Text>
                  <Text style={[styles.badge, { backgroundColor: COLORS.skySoft, color: COLORS.sky }]}>
                    {log.actorRole}
                  </Text>
                </View>
                <Text style={styles.muted}>
                  @{log.actorUsername} • {log.tenantName} • {log.entityType}
                </Text>
                <Text style={styles.auditTime}>{formatDateTimeVi(log.createdAt)}</Text>
              </View>
            </FadeSlideIn>
          ))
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
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tabContent: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, gap: SPACING.sm },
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
  rbacChip: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  rbacChipText: { fontSize: 11, fontWeight: '800', color: COLORS.white },
  heroStatsRow: { flexDirection: 'row', gap: 8 },
  heroStatCell: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: SPACING.sm + 2,
    gap: 3,
  },
  heroStatLbl: { fontSize: 10.5, fontWeight: '700', color: 'rgba(255,255,255,0.72)' },
  heroStatValMint: { fontSize: 14, fontWeight: '900', color: COLORS.mint },
  heroStatValWhite: { fontSize: 15, fontWeight: '900', color: COLORS.white },
  heroStatValCoral: { fontSize: 15, fontWeight: '900', color: '#FDBA74' },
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
  boldText: { fontWeight: '800', color: COLORS.ink, fontSize: 12.5 },
  detailBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 3,
  },
  detailLine: { fontSize: 12.5, color: COLORS.bodyInk },
  riskBadge: { borderRadius: RADII.pill, paddingHorizontal: 9, paddingVertical: 4 },
  riskBadgeText: { fontSize: 11, fontWeight: '800' },
  statusPill: { borderRadius: RADII.pill, paddingHorizontal: 9, paddingVertical: 3 },
  statusPillText: { fontSize: 11, fontWeight: '800' },
  tenantMetaGrid: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 8,
  },
  tenantMetaCell: { flex: 1, gap: 2 },
  rbacBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.skySoft,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignSelf: 'flex-start',
  },
  rbacBarText: { fontSize: 11.5, fontWeight: '800', color: COLORS.sky },
  sportBadge: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  sportBadgeText: { fontSize: 11.5, fontWeight: '700', color: COLORS.ink },
  roleTagChip: {
    backgroundColor: COLORS.mint,
    borderRadius: RADII.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  roleTagText: { fontSize: 10.5, fontWeight: '800', color: COLORS.forest },
  badge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.forest,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  auditTime: { fontSize: 11, fontWeight: '700', color: COLORS.sky },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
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
