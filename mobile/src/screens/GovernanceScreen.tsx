import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { AuthSession, RoleCode } from '@/types/domain';
import { ROLE_MATRIX } from '@/constants/rbac';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { MetricCard } from '@/components/common/MetricCard';

interface GovernanceScreenProps {
  session: AuthSession | null;
  activeRole: RoleCode;
  onSwitchRole: (role: RoleCode) => void;
  onOpenPricingStudio: () => void;
  onOpenLogin: () => void;
  onSignOut: () => void;
}

export const GovernanceScreen: React.FC<GovernanceScreenProps> = ({
  session,
  activeRole,
  onOpenPricingStudio,
  onOpenLogin,
  onSignOut,
}) => {
  const { t } = useTranslation();
  const [kycPendingCount, setKycPendingCount] = useState(2);
  const canOpenPricing = Boolean(
    session && (activeRole === 'MANAGER' || activeRole === 'ADMIN')
  );
  const isAdmin = Boolean(session && activeRole === 'ADMIN');

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Account Summary Card */}
      <View style={styles.accountCard}>
        <Text style={styles.accountTag}>{t('governance.eyebrow')}</Text>
        <Text style={styles.accountName}>
          {session ? `${session.fullName} (${activeRole})` : t('governance.guestMode')}
        </Text>
        <Text style={styles.accountSub}>
          {t('governance.roleSubtitle', { role: t(ROLE_MATRIX[activeRole].displayNameKey) })}
        </Text>

        <View style={styles.accountBtns}>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label={session ? t('governance.switchAccount') : t('governance.internalLogin')}
              onPress={onOpenLogin}
              variant="forest"
              compact
            />
          </View>
          {session ? (
            <View style={{ flex: 1 }}>
              <PrimaryButton label={t('governance.signOut')} onPress={onSignOut} variant="outline" compact />
            </View>
          ) : null}
        </View>
      </View>

      {/* Shortcut to Lessor/Admin Pricing */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('governance.pricingCardTitle')}</Text>
        <Text style={styles.cardSub}>
          {canOpenPricing
            ? t('governance.pricingAllowedBody')
            : t('governance.pricingDeniedBody')}
        </Text>
        <PrimaryButton
          label={canOpenPricing ? t('governance.openPricingBtn') : t('governance.lockedPricingBtn')}
          onPress={onOpenPricingStudio}
          variant={canOpenPricing ? 'ink' : 'outline'}
        />
      </View>

      {/* Finance & Admin KYC Counters */}
      <View style={styles.metricsRow}>
        <MetricCard
          label={t('governance.escrowMetricLabel')}
          value={t('governance.escrowMetricVal')}
          accentColor={COLORS.forest}
        />
        <MetricCard
          label={t('governance.kycPendingLabel')}
          value={t('governance.kycPendingVal', { count: kycPendingCount })}
          accentColor={COLORS.coral}
        />
      </View>

      {isAdmin && kycPendingCount > 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('governance.adminKycTitle')}</Text>
          <Text style={styles.cardSub}>
            {t('governance.adminKycBody')}
          </Text>
          <PrimaryButton
            label={t('governance.approveKycBtn')}
            onPress={() => setKycPendingCount((c) => Math.max(0, c - 1))}
            variant="forest"
            compact
          />
        </View>
      ) : null}

      {/* RBAC Matrix */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('governance.rbacTitle')}</Text>
        {(Object.keys(ROLE_MATRIX) as RoleCode[]).map((roleKey) => {
          const rule = ROLE_MATRIX[roleKey];
          const isCurrent = roleKey === activeRole;
          return (
            <Pressable
              key={roleKey}
              style={[styles.matrixRow, isCurrent && styles.matrixRowActive]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.matrixRole}>
                  {rule.role} — {t(rule.displayNameKey)}
                </Text>
                <Text style={styles.matrixPerms}>
                  {t('governance.rbacMeta', {
                    pricing: rule.canAccessPricingStudio ? t('governance.yes') : t('governance.no'),
                    notices: rule.canPublishSystemAnnouncements
                      ? t('governance.adminLabel')
                      : t('governance.readOnly'),
                    kyc: rule.canManageVenueKycAndLedger ? t('governance.yes') : t('governance.no'),
                  })}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  accountCard: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xxl,
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  accountTag: { fontSize: 10.5, fontWeight: '800', color: COLORS.mint },
  accountName: { ...TYPOGRAPHY.screenTitle, color: COLORS.white },
  accountSub: { fontSize: 12, color: 'rgba(255,255,255,0.78)', lineHeight: 18 },
  accountBtns: { flexDirection: 'row', gap: SPACING.sm, marginTop: 6 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  cardSub: { fontSize: 12.5, color: COLORS.muted, lineHeight: 18 },
  metricsRow: { flexDirection: 'row', gap: SPACING.sm },
  matrixRow: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceSoft,
    padding: SPACING.md,
  },
  matrixRowActive: { borderColor: COLORS.forest, backgroundColor: COLORS.forestSoft },
  matrixRole: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  matrixPerms: { fontSize: 11.5, color: COLORS.muted, marginTop: 2 },
});

