import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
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
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { MetricCard } from '@/components/common/MetricCard';

interface AdminPortalScreenProps {
  session: AuthSession;
  sports: SportTypeItem[];
  onOpenPricingStudio: () => void;
  onCatalogueChanged: () => Promise<void> | void;
}

type AdminSubTab = 'OVERVIEW' | 'KYC' | 'TENANTS' | 'USERS' | 'AUDIT';

export const AdminPortalScreen: React.FC<AdminPortalScreenProps> = ({
  sports,
  onOpenPricingStudio,
  onCatalogueChanged,
}) => {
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
      setError(err instanceof Error ? err.message : 'Chưa tải được dữ liệu quản trị.');
    } finally {
      setLoading(false);
    }
  }, [userSearch]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const handleReindex = async () => {
    setError(null);
    try {
      const res = await mobileApiClient.triggerReindex();
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reindex thất bại.');
    }
  };

  const handleCreateSport = async () => {
    if (!newSportCode.trim() || !newSportName.trim()) return;
    setError(null);
    try {
      const created = await mobileApiClient.createSportType(
        newSportCode.trim().toUpperCase(),
        newSportName.trim()
      );
      setNewSportCode('');
      setNewSportName('');
      setNotice(`Đã thêm bộ môn ${created.name} (${created.code}).`);
      await onCatalogueChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thêm được bộ môn.');
    }
  };

  const handleReviewKyc = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setError(null);
    try {
      await mobileApiClient.reviewLessorApplication(
        id,
        decision,
        reviewNote.trim() || (decision === 'APPROVED' ? 'Phê duyệt trên mobile' : 'Hồ sơ chưa đạt')
      );
      setReviewNote('');
      setNotice(`Đã ${decision === 'APPROVED' ? 'duyệt' : 'từ chối'} hồ sơ KYC.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xử lý KYC thất bại.');
    }
  };

  const handleToggleTenant = async (t: AdminTenantOverview) => {
    const next = t.status === 'ACTIVE' ? 'SUSPEND' : 'ACTIVE';
    try {
      await mobileApiClient.updateAdminTenantStatus(t.id, next);
      setNotice(`Đã chuyển trạng thái ${t.name} → ${next}.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đổi được trạng thái cơ sở.');
    }
  };

  const handleToggleUser = async (u: AdminUserAccount) => {
    const next = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await mobileApiClient.updateAdminUserStatus(u.id, next);
      setNotice(`Đã cập nhật ${u.username} → ${next}.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đổi được trạng thái tài khoản.');
    }
  };

  const handleAssignRole = async (u: AdminUserAccount, roleCode: RoleCode) => {
    try {
      await mobileApiClient.assignAdminUserRole(u.id, roleCode, null);
      setNotice(`Đã gán quyền ${roleCode} cho ${u.username}.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không gán được vai trò.');
    }
  };

  const pendingKycCount = kycQueue.filter((k) => k.status === 'PENDING_REVIEW').length;

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabContent}
      >
        <PillChip label="Tổng quan" active={subTab === 'OVERVIEW'} onPress={() => setSubTab('OVERVIEW')} />
        <PillChip
          label={`Duyệt KYC (${pendingKycCount})`}
          active={subTab === 'KYC'}
          onPress={() => setSubTab('KYC')}
        />
        <PillChip
          label={`Đối tác (${tenants.length})`}
          active={subTab === 'TENANTS'}
          onPress={() => setSubTab('TENANTS')}
        />
        <PillChip
          label={`Tài khoản (${users.length})`}
          active={subTab === 'USERS'}
          onPress={() => setSubTab('USERS')}
        />
        <PillChip label="Audit Logs" active={subTab === 'AUDIT'} onPress={() => setSubTab('AUDIT')} />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadAdminData()} />}
      >
        {notice ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {subTab === 'OVERVIEW' ? (
          <>
            <View style={styles.metricsRow}>
              <MetricCard
                label="GMV toàn sàn 14N"
                value={formatVnd(analytics?.grossRevenue ?? 0)}
                accentColor={COLORS.forest}
              />
              <MetricCard
                label="Hồ sơ KYC chờ"
                value={String(pendingKycCount)}
                accentColor={COLORS.coral}
              />
            </View>
            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <PrimaryButton label="Cấu hình Giá" onPress={onOpenPricingStudio} variant="forest" compact />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton label="Reindex Search" onPress={() => void handleReindex()} variant="outline" compact />
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Danh mục Bộ môn ({sports.length})</Text>
              <View style={styles.chipsWrap}>
                {sports.map((s) => (
                  <PillChip key={s.code} label={`${s.name} (${s.code})`} active={false} onPress={() => {}} />
                ))}
              </View>
              <TextInput
                value={newSportCode}
                onChangeText={setNewSportCode}
                placeholder="Mã bộ môn (VD: FUTSAL)"
                autoCapitalize="characters"
                style={styles.input}
              />
              <TextInput
                value={newSportName}
                onChangeText={setNewSportName}
                placeholder="Tên bộ môn"
                style={styles.input}
              />
              <PrimaryButton label="+ Thêm bộ môn mới" onPress={() => void handleCreateSport()} variant="ink" compact />
            </View>
          </>
        ) : null}

        {subTab === 'KYC' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Ghi chú thẩm định</Text>
              <TextInput
                value={reviewNote}
                onChangeText={setReviewNote}
                placeholder="Nhập ghi chú duyệt / từ chối KYC..."
                style={styles.input}
              />
            </View>
            {kycQueue.map((k) => (
              <View key={k.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    {k.referenceCode} • {k.venueName}
                  </Text>
                  <Text style={styles.badge}>{k.status}</Text>
                </View>
                <Text style={styles.muted}>
                  {k.legalEntityName} • MST {k.taxCode} • {k.district}, {k.city}
                </Text>
                <Text style={styles.muted}>
                  Rủi ro: {k.riskScore} • {k.validationSummary}
                </Text>
                {k.status === 'PENDING_REVIEW' ? (
                  <View style={styles.row2}>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label="Duyệt cấp Tenant"
                        onPress={() => void handleReviewKyc(k.id, 'APPROVED')}
                        variant="forest"
                        compact
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label="Từ chối"
                        onPress={() => void handleReviewKyc(k.id, 'REJECTED')}
                        variant="danger"
                        compact
                      />
                    </View>
                  </View>
                ) : null}
              </View>
            ))}
          </>
        ) : null}

        {subTab === 'TENANTS' ? (
          tenants.map((t) => (
            <View key={t.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{t.name}</Text>
                <Text style={styles.badge}>{t.status}</Text>
              </View>
              <Text style={styles.muted}>
                {t.groupCount} cụm sân ({t.publishedGroupCount} công bố) • {t.unitCount} sân • GMV{' '}
                {formatVnd(t.grossRevenueVnd)}
              </Text>
              <PrimaryButton
                label={t.status === 'ACTIVE' ? 'Đình chỉ cơ sở' : 'Kích hoạt cơ sở'}
                onPress={() => void handleToggleTenant(t)}
                variant={t.status === 'ACTIVE' ? 'danger' : 'forest'}
                compact
              />
            </View>
          ))
        ) : null}

        {subTab === 'USERS' ? (
          <>
            <View style={styles.card}>
              <TextInput
                value={userSearch}
                onChangeText={setUserSearch}
                placeholder="Tìm username, email, họ tên..."
                style={styles.input}
              />
              {rbacMatrix ? (
                <Text style={styles.muted}>
                  RBAC Matrix: {rbacMatrix.roles.length} vai trò • {rbacMatrix.permissions.length} quyền
                </Text>
              ) : null}
            </View>
            {users.map((u) => (
              <View key={u.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    {u.fullName} (@{u.username})
                  </Text>
                  <Text style={styles.badge}>{u.status}</Text>
                </View>
                <Text style={styles.muted}>
                  {u.email} • Quyền: {u.roles.map((r) => r.roleCode).join(', ')}
                </Text>
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      label={u.status === 'ACTIVE' ? 'Khóa TK' : 'Mở TK'}
                      onPress={() => void handleToggleUser(u)}
                      variant={u.status === 'ACTIVE' ? 'danger' : 'forest'}
                      compact
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      label="+ Quyền ACCOUNTANT"
                      onPress={() => void handleAssignRole(u, 'ACCOUNTANT')}
                      variant="outline"
                      compact
                    />
                  </View>
                </View>
              </View>
            ))}
          </>
        ) : null}

        {subTab === 'AUDIT' ? (
          audits.map((log) => (
            <View key={log.auditId} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{log.action}</Text>
                <Text style={styles.badge}>{log.actorRole}</Text>
              </View>
              <Text style={styles.muted}>
                @{log.actorUsername} • {log.tenantName} • {log.entityType}
              </Text>
              <Text style={styles.muted}>{formatDateTimeVi(log.createdAt)}</Text>
            </View>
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
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 36 },
  metricsRow: { flexDirection: 'row', gap: SPACING.sm },
  row2: { flexDirection: 'row', gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink, flex: 1 },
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
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.ink,
  },
  noticeBox: { backgroundColor: COLORS.successBg, borderRadius: RADII.md, padding: SPACING.md },
  noticeText: { fontSize: 12.5, color: COLORS.forest, fontWeight: '600' },
  errorBox: { backgroundColor: COLORS.dangerBg, borderRadius: RADII.md, padding: SPACING.md },
  errorText: { fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
});

