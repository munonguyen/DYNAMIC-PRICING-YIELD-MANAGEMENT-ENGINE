import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BookingCourtAvailability, CourtFloorUnit } from '@/types/domain';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';

interface CourtFloorPlanViewProps {
  availability: BookingCourtAvailability | null;
  loading?: boolean;
  selectedUnitId: string | null;
  onSelectUnit: (unit: CourtFloorUnit | null) => void;
}

const ENV_LABELS: Record<string, string> = {
  INDOOR: 'Trong nhà',
  COVERED_DOME: 'Có mái che',
  OUTDOOR: 'Ngoài trời',
};

export const CourtFloorPlanView: React.FC<CourtFloorPlanViewProps> = ({
  availability,
  loading = false,
  selectedUnitId,
  onSelectUnit,
}) => {
  const [boardWidth, setBoardWidth] = useState(300);

  if (loading) {
    return (
      <View style={styles.box}>
        <Text style={styles.hint}>Đang tải mô hình sân &amp; tình trạng từng sân…</Text>
      </View>
    );
  }

  if (!availability || availability.courts.length === 0) {
    return (
      <View style={styles.box}>
        <Text style={styles.hint}>Hệ thống sẽ tự động xếp sân trống tốt nhất khi giữ chỗ.</Text>
      </View>
    );
  }

  const layout = availability.layout;
  const venueModel = layout?.venueModel;
  const landmarks = layout?.landmarks ?? [];
  const courtById = new Map(availability.courts.map((c) => [c.id, c]));
  const selectedPlacement = layout?.placements.find((p) => p.unitId === selectedUnitId);
  const selectedCourt = selectedUnitId ? courtById.get(selectedUnitId) : undefined;

  const modelHeader = (
    <View style={styles.modelSummary}>
      <View style={styles.modelBadgesRow}>
        {venueModel?.environmentType ? (
          <View style={styles.envPill}>
            <Text style={styles.envPillText}>
              {ENV_LABELS[venueModel.environmentType] ?? venueModel.environmentType}
            </Text>
          </View>
        ) : null}
        {venueModel?.surfaceType ? (
          <View style={styles.specPill}>
            <Text style={styles.specPillText}>Mặt sân: {venueModel.surfaceType}</Text>
          </View>
        ) : null}
        {venueModel?.lightingType ? (
          <View style={styles.specPill}>
            <Text style={styles.specPillText}>{venueModel.lightingType}</Text>
          </View>
        ) : null}
        {venueModel?.ceilingHeightM ? (
          <View style={styles.specPill}>
            <Text style={styles.specPillText}>Trần {venueModel.ceilingHeightM}m</Text>
          </View>
        ) : null}
      </View>

      {venueModel?.amenities && venueModel.amenities.length > 0 ? (
        <Text style={styles.amenitiesLine}>
          Tiện ích: {venueModel.amenities.join(' • ')}
        </Text>
      ) : null}
      {venueModel?.overviewNote ? (
        <Text style={styles.overviewLine}>{venueModel.overviewNote}</Text>
      ) : null}
    </View>
  );

  const selectedInsight = selectedCourt ? (
    <View style={styles.insightBox}>
      <Text style={styles.insightTitle}>
        Đã chọn: {selectedCourt.unitNumber}
        {selectedPlacement ? ` · ${selectedPlacement.label}` : ''}
      </Text>
      <Text style={styles.insightLine}>
        Khu vực: {selectedPlacement?.zoneName || 'Khu vực chính'}
        {selectedPlacement?.surfaceSpec ? ` • Mặt sân: ${selectedPlacement.surfaceSpec}` : ''}
      </Text>
      {selectedPlacement ? (
        <Text style={styles.insightLine}>
          Kích thước: {(selectedPlacement.widthCm / 100).toFixed(1)} ×{' '}
          {(selectedPlacement.lengthCm / 100).toFixed(1)}m • Cách cửa vào ~
          {(selectedPlacement.yCm / 100).toFixed(1)}m
        </Text>
      ) : null}
      {selectedPlacement?.features && selectedPlacement.features.length > 0 ? (
        <Text style={styles.insightFeatures}>
          Trang bị: {selectedPlacement.features.join(' • ')}
        </Text>
      ) : null}
      {selectedPlacement?.positionNote ? (
        <Text style={styles.insightNote}>{selectedPlacement.positionNote}</Text>
      ) : null}
    </View>
  ) : null;

  if (layout && layout.placements.length > 0 && layout.widthCm > 0 && layout.lengthCm > 0) {
    const scale = Math.min(boardWidth / layout.widthCm, 280 / layout.lengthCm);
    const canvasW = Math.round(layout.widthCm * scale);
    const canvasH = Math.round(layout.lengthCm * scale);

    return (
      <View style={styles.box}>
        <View style={styles.legendRow}>
          <Text style={styles.legendTitle}>Mô hình mặt bằng ({availability.courts.length} sân)</Text>
          {selectedUnitId ? (
            <Pressable onPress={() => onSelectUnit(null)}>
              <Text style={styles.clearText}>Bỏ chọn</Text>
            </Pressable>
          ) : null}
        </View>

        {modelHeader}

        <View
          style={styles.boardMeasure}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (w > 120) setBoardWidth(w);
          }}
        >
          <View style={[styles.canvas, { width: canvasW, height: canvasH }]}>
            {landmarks.map((lm) => (
              <View
                key={lm.id}
                style={[
                  styles.landmarkRect,
                  {
                    left: lm.xCm * scale,
                    top: lm.yCm * scale,
                    width: Math.max(28, lm.widthCm * scale),
                    height: Math.max(18, lm.lengthCm * scale),
                  },
                ]}
              >
                <Text numberOfLines={1} style={styles.landmarkText}>
                  {lm.label}
                </Text>
              </View>
            ))}

            {layout.placements.map((pl) => {
              const court = courtById.get(pl.unitId);
              const status = court?.status ?? 'AVAILABLE';
              const isSelected = selectedUnitId === pl.unitId;
              const disabled = status !== 'AVAILABLE';
              return (
                <Pressable
                  key={pl.unitId}
                  disabled={disabled}
                  onPress={() =>
                    onSelectUnit(
                      isSelected ? null : { id: pl.unitId, unitNumber: court?.unitNumber || pl.label }
                    )
                  }
                  style={[
                    styles.courtRect,
                    {
                      left: pl.xCm * scale,
                      top: pl.yCm * scale,
                      width: Math.max(26, pl.widthCm * scale),
                      height: Math.max(26, pl.lengthCm * scale),
                    },
                    status === 'TAKEN' && styles.rectTaken,
                    status === 'UNAVAILABLE' && styles.rectUnavailable,
                    isSelected && styles.rectSelected,
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.rectLabel,
                      disabled && styles.rectLabelDisabled,
                      isSelected && styles.rectLabelSelected,
                    ]}
                  >
                    {pl.label}
                  </Text>
                  {pl.features && pl.features.length > 0 ? (
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.rectFeature,
                        isSelected && styles.rectFeatureSelected,
                      ]}
                    >
                      {pl.features[0]}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.legendTags}>
          <Text style={styles.tagOk}>■ Trống</Text>
          <Text style={styles.tagTaken}>■ Đã giữ/đặt</Text>
          <Text style={styles.tagMaint}>■ Bảo trì</Text>
          {landmarks.length > 0 ? <Text style={styles.tagLm}>□ Khu vực tiện ích</Text> : null}
        </View>

        {selectedInsight}
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <Text style={styles.legendTitle}>Chọn sân vật lý còn trống ({availability.courts.length} sân)</Text>
      {modelHeader}
      <View style={styles.chipsWrap}>
        {availability.courts.map((c) => {
          const disabled = c.status !== 'AVAILABLE';
          const selected = selectedUnitId === c.id;
          return (
            <Pressable
              key={c.id}
              disabled={disabled}
              onPress={() => onSelectUnit(selected ? null : { id: c.id, unitNumber: c.unitNumber })}
              style={[
                styles.unitChip,
                disabled && styles.unitChipDisabled,
                selected && styles.unitChipSelected,
              ]}
            >
              <Text
                style={[
                  styles.unitChipText,
                  disabled && styles.unitChipTextDisabled,
                  selected && styles.unitChipTextSelected,
                ]}
              >
                {c.unitNumber}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {selectedInsight}
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  hint: { ...TYPOGRAPHY.caption, color: COLORS.muted },
  legendRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  legendTitle: { ...TYPOGRAPHY.cardTitle, color: COLORS.ink },
  clearText: { fontSize: 12, fontWeight: '700', color: COLORS.coral },
  modelSummary: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 5,
  },
  modelBadgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  envPill: {
    backgroundColor: COLORS.forest,
    borderRadius: RADII.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  envPillText: { fontSize: 10.5, fontWeight: '700', color: COLORS.mint },
  specPill: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  specPillText: { fontSize: 10.5, fontWeight: '600', color: COLORS.ink },
  amenitiesLine: { fontSize: 11, color: COLORS.forest, fontWeight: '600' },
  overviewLine: { fontSize: 11, color: COLORS.muted, lineHeight: 16 },
  boardMeasure: { width: '100%', alignItems: 'center' },
  canvas: {
    backgroundColor: '#13322A',
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#2B5347',
    position: 'relative',
    overflow: 'hidden',
  },
  landmarkRect: {
    position: 'absolute',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(231, 247, 212, 0.55)',
    backgroundColor: 'rgba(14, 48, 39, 0.85)',
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  landmarkText: { fontSize: 8.5, fontWeight: '700', color: COLORS.mint },
  courtRect: {
    position: 'absolute',
    backgroundColor: '#E5F4E8',
    borderWidth: 1.5,
    borderColor: '#67A582',
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  rectTaken: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    opacity: 0.78,
  },
  rectUnavailable: {
    backgroundColor: COLORS.borderLight,
    borderColor: COLORS.border,
    opacity: 0.65,
  },
  rectSelected: {
    backgroundColor: COLORS.forest,
    borderColor: COLORS.mint,
  },
  rectLabel: { fontSize: 10, fontWeight: '800', color: COLORS.forestDark },
  rectLabelDisabled: { color: COLORS.muted },
  rectLabelSelected: { color: COLORS.mint },
  rectFeature: { fontSize: 8, fontWeight: '600', color: COLORS.forest },
  rectFeatureSelected: { color: 'rgba(231, 247, 212, 0.85)' },
  legendTags: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  tagOk: { fontSize: 11, color: COLORS.forest, fontWeight: '600' },
  tagTaken: { fontSize: 11, color: COLORS.amberText, fontWeight: '600' },
  tagMaint: { fontSize: 11, color: COLORS.muted, fontWeight: '600' },
  tagLm: { fontSize: 11, color: COLORS.sky, fontWeight: '600' },
  insightBox: {
    backgroundColor: COLORS.forestSoft,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#CBE3D3',
    padding: SPACING.md,
    gap: 3,
  },
  insightTitle: { fontSize: 12.5, fontWeight: '800', color: COLORS.forestDark },
  insightLine: { fontSize: 11.5, color: COLORS.ink },
  insightFeatures: { fontSize: 11, fontWeight: '700', color: COLORS.forest },
  insightNote: { fontSize: 11, color: COLORS.muted, fontStyle: 'italic' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  unitChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.forest,
    backgroundColor: COLORS.forestSoft,
  },
  unitChipDisabled: {
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
    opacity: 0.5,
  },
  unitChipSelected: { backgroundColor: COLORS.forest },
  unitChipText: { fontSize: 12, fontWeight: '700', color: COLORS.forest },
  unitChipTextDisabled: { color: COLORS.muted },
  unitChipTextSelected: { color: COLORS.mint },
});
