import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getCurrentMobileLanguage, setMobileLanguage, type MobileLanguage } from '@/i18n';
import { COLORS, RADII } from '@/theme';

export const LanguageSwitcher: React.FC = () => {
  const { i18n } = useTranslation();
  const active: MobileLanguage = (i18n.resolvedLanguage || getCurrentMobileLanguage()).startsWith('en')
    ? 'en'
    : 'vi';

  return (
    <View style={styles.wrap} accessibilityRole="tablist">
      {(['vi', 'en'] as const).map((lang) => {
        const selected = active === lang;
        return (
          <Pressable
            key={lang}
            onPress={() => void setMobileLanguage(lang)}
            style={[styles.btn, selected && styles.btnActive]}
            hitSlop={4}
          >
            <Text style={[styles.text, selected && styles.textActive]}>
              {lang.toUpperCase()}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
    padding: 2,
  },
  btn: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  btnActive: {
    backgroundColor: COLORS.forest,
  },
  text: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.muted,
  },
  textActive: {
    color: COLORS.mint,
  },
});

