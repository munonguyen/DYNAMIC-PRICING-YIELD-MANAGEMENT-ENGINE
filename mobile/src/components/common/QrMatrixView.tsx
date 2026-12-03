import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { COLORS, RADII, SPACING } from '@/theme';

interface QrMatrixViewProps {
  value: string;
  size?: number;
  caption?: string;
}

export const QrMatrixView: React.FC<QrMatrixViewProps> = ({
  value,
  size = 196,
  caption,
}) => {
  const { t } = useTranslation();
  const modules = useMemo(() => {
    try {
      const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
      const count = qr.modules.size;
      const rows: boolean[][] = [];
      for (let r = 0; r < count; r++) {
        const row: boolean[] = [];
        for (let c = 0; c < count; c++) {
          row.push(Boolean(qr.modules.get(r, c)));
        }
        rows.push(row);
      }
      return { count, rows };
    } catch {
      return null;
    }
  }, [value]);

  if (!modules) {
    return (
      <View style={[styles.fallback, { width: size, height: size }]}>
        <Text style={styles.fallbackText}>{t('qrMatrix.createFailed')}</Text>
      </View>
    );
  }

  const quietZone = 8;
  const cellSize = Math.floor((size - quietZone * 2) / modules.count);
  const actualBoardSize = cellSize * modules.count;

  return (
    <View style={styles.wrap}>
      <View style={[styles.card, { padding: quietZone }]}>
        <View style={{ width: actualBoardSize, height: actualBoardSize }}>
          {modules.rows.map((row, rIdx) => (
            <View key={`qr-r-${rIdx}`} style={{ flexDirection: 'row', height: cellSize }}>
              {row.map((dark, cIdx) => (
                <View
                  key={`qr-c-${cIdx}`}
                  style={{
                    width: cellSize,
                    height: cellSize,
                    backgroundColor: dark ? COLORS.ink : COLORS.white,
                  }}
                />
              ))}
            </View>
          ))}
        </View>
      </View>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: SPACING.xs },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallback: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.md,
  },
  fallbackText: { fontSize: 12, color: COLORS.muted, textAlign: 'center' },
  caption: { fontSize: 11, color: COLORS.muted, textAlign: 'center' },
});

