import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { COLORS, RADII, SPACING } from '@/theme';

export const SafetyWarningBanner: React.FC = () => {
  const { t } = useTranslation();
  return (
    <View style={styles.box}>
      <Text style={styles.text}>
        <Text style={styles.lead}>{t('safetyBanner.lead')}</Text>
        {t('safetyBanner.part1')}
        <Text style={styles.bold}>{t('safetyBanner.notKeyword')}</Text>
        {t('safetyBanner.part2')}
        <Text style={styles.bold}>{t('safetyBanner.gateway')}</Text>
        {t('safetyBanner.part3')}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  text: { fontSize: 11.5, lineHeight: 17, color: '#6B4F08' },
  lead: { fontWeight: '800', color: '#B45309' },
  bold: { fontWeight: '700' },
});

