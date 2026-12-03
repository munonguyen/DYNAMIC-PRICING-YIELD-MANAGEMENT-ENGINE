import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

interface ArenaPulseLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  showTagline?: boolean;
  showDomain?: boolean;
}

const sizes = {
  sm: { icon: 30, text: 17 },
  md: { icon: 36, text: 20 },
  lg: { icon: 44, text: 24 },
};

/** Same approved vector geometry as the Web logo and downloadable brand assets. */
export const ArenaPulseLogo: React.FC<ArenaPulseLogoProps> = ({
  variant = 'dark',
  size = 'sm',
  showWordmark = true,
  showTagline = false,
  showDomain = false,
}) => {
  const isLight = variant === 'light';
  const mainColor = isLight ? '#FFFFFF' : '#16422C';
  const mutedColor = isLight ? 'rgba(255,255,255,0.72)' : '#64748B';
  const dimensions = sizes[size];

  return (
    <View accessible accessibilityRole="image" accessibilityLabel="ArenaPulse" style={styles.row}>
      <Svg width={dimensions.icon} height={dimensions.icon} viewBox="48 48 416 416" fill="none" accessible={false}>
        <Path
          d="M72 436L240 76H312L440 436H344L313 348H201L164 436H72ZM226 284H291L264 196L226 284Z"
          fill={mainColor}
          fillRule="evenodd"
          clipRule="evenodd"
        />
        <Path d="M219 302H284L320 274H400L412 306H331L295 334H204L219 302Z" fill="#B8F36B" />
      </Svg>
      {showWordmark && (
        <View style={styles.textCol}>
          <View style={styles.wordRow}>
            <Text style={[styles.wordMain, { fontSize: dimensions.text, color: mainColor }]} numberOfLines={1}>
              ArenaPulse
            </Text>
            {showDomain && <Text style={[styles.domainText, { color: mutedColor }]}>.online</Text>}
          </View>
          {showTagline && (
            <Text style={[styles.taglineText, { color: mutedColor }]} numberOfLines={1}>
              SPORTS YIELD PLATFORM
            </Text>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  textCol: { justifyContent: 'center' },
  wordRow: { flexDirection: 'row', alignItems: 'baseline', gap: 2 },
  wordMain: { fontWeight: '700', letterSpacing: -0.6 },
  domainText: { fontSize: 10, fontWeight: '500' },
  taglineText: { fontSize: 9, fontWeight: '600', letterSpacing: 1.2, marginTop: 3 },
});
