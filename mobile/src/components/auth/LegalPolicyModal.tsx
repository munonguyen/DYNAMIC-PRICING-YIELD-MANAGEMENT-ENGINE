import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { COLORS, RADII, SPACING } from '@/theme';

export type LegalDocTab = 'terms' | 'privacy';

interface LegalSection {
  heading: string;
  body: string;
}

interface LegalPolicyModalProps {
  visible: boolean;
  activeDoc: LegalDocTab;
  onSelectDoc: (doc: LegalDocTab) => void;
  onClose: () => void;
  onAccept: () => void;
}

const LEGAL_BLUE = '#0284C7';

/** In-app modal displaying ArenaPulse Terms of Use and Privacy Policy from login/register consent links. */
export const LegalPolicyModal: React.FC<LegalPolicyModalProps> = ({
  visible,
  activeDoc,
  onSelectDoc,
  onClose,
  onAccept,
}) => {
  const { t } = useTranslation();

  const rawSections = t(
    activeDoc === 'terms' ? 'auth.legalConsent.termsSections' : 'auth.legalConsent.privacySections',
    { returnObjects: true }
  );
  const sections: LegalSection[] = Array.isArray(rawSections)
    ? rawSections.filter(
        (item): item is LegalSection =>
          Boolean(item && typeof item === 'object' && 'heading' in item && 'body' in item)
      )
    : [];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={styles.badge}>
                <Ionicons
                  name={activeDoc === 'terms' ? 'document-text-outline' : 'shield-checkmark-outline'}
                  size={13}
                  color={LEGAL_BLUE}
                />
                <Text style={styles.badgeText}>{t('auth.legalConsent.modalBadge')}</Text>
              </View>
              <Text style={styles.title}>
                {activeDoc === 'terms'
                  ? t('auth.legalConsent.termsTitle')
                  : t('auth.legalConsent.privacyTitle')}
              </Text>
              <Text style={styles.updatedAt}>{t('auth.legalConsent.updatedAt')}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn}>
              <Ionicons name="close" size={18} color={COLORS.muted} />
            </Pressable>
          </View>

          <View style={styles.tabs}>
            <Pressable
              onPress={() => onSelectDoc('terms')}
              style={[styles.tab, activeDoc === 'terms' && styles.tabActive]}
            >
              <Text style={[styles.tabText, activeDoc === 'terms' && styles.tabTextActive]}>
                {t('auth.legalConsent.termsLink')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => onSelectDoc('privacy')}
              style={[styles.tab, activeDoc === 'privacy' && styles.tabActive]}
            >
              <Text style={[styles.tabText, activeDoc === 'privacy' && styles.tabTextActive]}>
                {t('auth.legalConsent.privacyLink')}
              </Text>
            </Pressable>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {sections.map((section) => (
              <View key={section.heading} style={styles.section}>
                <Text style={styles.sectionHeading}>{section.heading}</Text>
                <Text style={styles.sectionBody}>{section.body}</Text>
              </View>
            ))}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable onPress={onClose} style={styles.secondaryBtn}>
              <Text style={styles.secondaryBtnText}>{t('auth.legalConsent.close')}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onAccept();
                onClose();
              }}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>{t('auth.legalConsent.acceptAndClose')}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 23, 16, 0.72)',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xxl,
  },
  sheet: {
    maxHeight: '85%',
    backgroundColor: COLORS.white,
    borderRadius: RADII.xxl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: LEGAL_BLUE,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.ink,
    marginTop: 4,
  },
  updatedAt: {
    fontSize: 11,
    color: COLORS.subtleText,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.borderLight,
  },
  tabs: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.sm + 2,
    backgroundColor: COLORS.surfaceSoft,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  tabActive: {
    backgroundColor: LEGAL_BLUE,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.muted,
  },
  tabTextActive: {
    color: COLORS.white,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.lg,
    gap: SPACING.md + 2,
  },
  section: {
    gap: 4,
  },
  sectionHeading: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  sectionBody: {
    fontSize: 12.5,
    lineHeight: 19,
    color: COLORS.bodyInk,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surfaceSoft,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  secondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  secondaryBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.bodyInk,
  },
  primaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    backgroundColor: LEGAL_BLUE,
  },
  primaryBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.white,
  },
});
