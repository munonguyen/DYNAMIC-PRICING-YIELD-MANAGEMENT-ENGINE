import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { BookingCourtAvailability, CourtFloorUnit, VenueMasterFloor } from '@/types/domain';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';

interface CourtFloorPlanViewProps {
  availability: BookingCourtAvailability | null;
  loading?: boolean;
  selectedUnitId: string | null;
  onSelectUnit: (unit: CourtFloorUnit | null) => void;
}

const ENV_LABEL_KEYS: Record<string, string> = {
  INDOOR: 'floorPlan.env.INDOOR',
  COVERED_DOME: 'floorPlan.env.COVERED_DOME',
  OUTDOOR: 'floorPlan.env.OUTDOOR',
};

export const CourtFloorPlanView: React.FC<CourtFloorPlanViewProps> = ({
  availability,
  loading = false,
  selectedUnitId,
  onSelectUnit,
}) => {
  const { t } = useTranslation();
  const [boardWidth, setBoardWidth] = useState(300);
  const [showGroupOnly, setShowGroupOnly] = useState(false);

  if (loading) {
    return (
      <View style={styles.box}>
        <Text style={styles.hint}>{t('floorPlan.loading')}</Text>
      </View>
    );
  }

  if (!availability || availability.courts.length === 0) {
    return (
      <View style={styles.box}>
        <Text style={styles.hint}>{t('floorPlan.autoAssign')}</Text>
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
              {ENV_LABEL_KEYS[venueModel.environmentType]
                ? t(ENV_LABEL_KEYS[venueModel.environmentType])
                : venueModel.environmentType}
            </Text>
          </View>
        ) : null}
        {venueModel?.surfaceType ? (
          <View style={styles.specPill}>
            <Text style={styles.specPillText}>
              {t('floorPlan.surfacePrefix', { surface: venueModel.surfaceType })}
            </Text>
          </View>
        ) : null}
        {venueModel?.lightingType ? (
          <View style={styles.specPill}>
            <Text style={styles.specPillText}>{venueModel.lightingType}</Text>
          </View>
        ) : null}
        {venueModel?.ceilingHeightM ? (
          <View style={styles.specPill}>
            <Text style={styles.specPillText}>
              {t('floorPlan.ceilingHeight', { height: venueModel.ceilingHeightM })}
            </Text>
          </View>
        ) : null}
      </View>

      {venueModel?.amenities && venueModel.amenities.length > 0 ? (
        <Text style={styles.amenitiesLine}>
          {t('floorPlan.amenitiesPrefix', { list: venueModel.amenities.join(' • ') })}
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
        {t('floorPlan.selectedTitle', { unit: selectedCourt.unitNumber })}
        {selectedPlacement ? ` · ${selectedPlacement.label}` : ''}
      </Text>
      <Text style={styles.insightLine}>
        {t('floorPlan.zonePrefix', { zone: selectedPlacement?.zoneName || t('floorPlan.mainZone') })}
        {selectedPlacement?.surfaceSpec
          ? ` • ${t('floorPlan.surfacePrefix', { surface: selectedPlacement.surfaceSpec })}`
          : ''}
      </Text>
      {selectedPlacement ? (
        <Text style={styles.insightLine}>
          {t('floorPlan.dimensions', {
            w: (selectedPlacement.widthCm / 100).toFixed(1),
            l: (selectedPlacement.lengthCm / 100).toFixed(1),
            y: (selectedPlacement.yCm / 100).toFixed(1),
          })}
        </Text>
      ) : null}
      {selectedPlacement?.features && selectedPlacement.features.length > 0 ? (
        <Text style={styles.insightFeatures}>
          {t('floorPlan.featuresPrefix', { list: selectedPlacement.features.join(' • ') })}
        </Text>
      ) : null}
      {selectedPlacement?.positionNote ? (
        <Text style={styles.insightNote}>{selectedPlacement.positionNote}</Text>
      ) : null}
    </View>
  ) : null;

  const master = availability.masterFloor;
  const quickPick = (
    <View style={styles.chipsWrap}>
      {availability.courts.map((court) => {
        const disabled = court.status !== 'AVAILABLE';
        const selected = selectedUnitId === court.id;
        return (
          <Pressable key={court.id} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled, selected }}
            onPress={() => onSelectUnit(selected ? null : court)}
            style={[styles.unitChip, disabled && styles.unitChipDisabled, selected && styles.unitChipSelected]}>
            <Text style={[styles.unitChipText, disabled && styles.unitChipTextDisabled, selected && styles.unitChipTextSelected]}>
              {court.unitNumber}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
  const mapToggle = (groupOnly: boolean) => master ? (
    <Pressable accessibilityRole="button" style={styles.unitChip} onPress={() => setShowGroupOnly(groupOnly)}>
      <Text style={styles.unitChipText}>
        {groupOnly ? t('floorPlan.showGroupMap') : t('floorPlan.showMasterMap')}
      </Text>
    </Pressable>
  ) : null;

  if (master && !showGroupOnly) {
    const selected = master.courts.find(({ unit }) => unit.id === selectedUnitId);
    return (
      <View style={styles.box}>
        <Text style={styles.legendTitle}>{master.title}</Text>
        <Text style={styles.hint}>
          {t('floorPlan.masterHint', { w: master.widthCm / 100, l: master.lengthCm / 100 })}
        </Text>
        {mapToggle(true)}
        <MasterVenueBoard master={master} courts={courtById} selectedId={selectedUnitId} onSelect={onSelectUnit} />
        <View style={styles.legendTags}>
          <Text style={styles.tagOk}>{t('floorPlan.legendOk')}</Text>
          <Text style={styles.tagTaken}>{t('floorPlan.legendTaken')}</Text>
          <Text style={styles.tagMaint}>{t('floorPlan.legendLocked')}</Text>
        </View>
        {quickPick}
        {selected && selectedCourt && (
          <View style={styles.insightBox}>
            <Text style={styles.insightTitle}>{selected.unit.unitNumber} · {selected.placement.label}</Text>
            <Text style={styles.insightLine}>
              {selected.placement.modelCode && MODEL_TAG_KEYS[selected.placement.modelCode]
                ? `${t(MODEL_TAG_KEYS[selected.placement.modelCode])} · `
                : ''}
              {t('floorPlan.masterCourtMeta', {
                w: selected.placement.widthCm / 100,
                l: selected.placement.lengthCm / 100,
                deg: selected.placement.rotationDeg,
              })}
            </Text>
          </View>
        )}
        {selectedUnitId && !selected && <Text style={styles.hint}>{t('floorPlan.notOnMaster')}</Text>}
        {selectedUnitId && <Pressable onPress={() => onSelectUnit(null)}><Text style={styles.clearText}>{t('floorPlan.clearSelection')}</Text></Pressable>}
      </View>
    );
  }

  if (layout && layout.placements.length > 0 && layout.widthCm > 0 && layout.lengthCm > 0) {
    const scale = Math.min(boardWidth / layout.widthCm, 280 / layout.lengthCm);
    const canvasW = Math.round(layout.widthCm * scale);
    const canvasH = Math.round(layout.lengthCm * scale);

    return (
      <View style={styles.box}>
        <View style={styles.legendRow}>
          <Text style={styles.legendTitle}>
            {t('floorPlan.floorTitle', { count: availability.courts.length })}
          </Text>
          {selectedUnitId ? (
            <Pressable onPress={() => onSelectUnit(null)}>
              <Text style={styles.clearText}>{t('floorPlan.clearSelection')}</Text>
            </Pressable>
          ) : null}
        </View>

        {mapToggle(false)}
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
          <Text style={styles.tagOk}>{t('floorPlan.legendOk')}</Text>
          <Text style={styles.tagTaken}>{t('floorPlan.legendTaken')}</Text>
          <Text style={styles.tagMaint}>{t('floorPlan.legendMaint')}</Text>
          {landmarks.length > 0 ? <Text style={styles.tagLm}>{t('floorPlan.legendUtility')}</Text> : null}
        </View>

        {quickPick}
        {selectedInsight}
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <Text style={styles.legendTitle}>
        {t('floorPlan.pickPhysicalTitle', { count: availability.courts.length })}
      </Text>
      {mapToggle(false)}
      {modelHeader}
      {quickPick}
      {selectedInsight}
    </View>
  );
};

const MODEL_TAG_KEYS: Record<string, string> = {
  PICKLEBALL_STD: 'floorPlan.modelTags.PICKLEBALL_STD',
  PICKLEBALL_VIP: 'floorPlan.modelTags.PICKLEBALL_VIP',
  PICKLEBALL_COMPACT: 'floorPlan.modelTags.PICKLEBALL_COMPACT',
  BADMINTON_BWF: 'floorPlan.modelTags.BADMINTON_BWF',
  BADMINTON_VIP: 'floorPlan.modelTags.BADMINTON_VIP',
  TENNIS_ITF: 'floorPlan.modelTags.TENNIS_ITF',
  TENNIS_COMPACT: 'floorPlan.modelTags.TENNIS_COMPACT',
  FOOTBALL_5V5: 'floorPlan.modelTags.FOOTBALL_5V5',
  FOOTBALL_7V7: 'floorPlan.modelTags.FOOTBALL_7V7',
  FOOTBALL_FUTSAL: 'floorPlan.modelTags.FOOTBALL_FUTSAL',
  FOOTBALL_11V11: 'floorPlan.modelTags.FOOTBALL_11V11',
  BASKETBALL_5V5: 'floorPlan.modelTags.BASKETBALL_5V5',
  BASKETBALL_3X3: 'floorPlan.modelTags.BASKETBALL_3X3',
  CUSTOM_STD: 'floorPlan.modelTags.CUSTOM_STD',
  CUSTOM_VIP: 'floorPlan.modelTags.CUSTOM_VIP',
  CUSTOM_MINI: 'floorPlan.modelTags.CUSTOM_MINI',
};

type SurfaceMark = readonly [number, number, number, number, ('line' | 'area' | 'round')?];
const centerLine: SurfaceMark = [0, 50, 100, 0, 'line'];
const fullCourt: SurfaceMark[] = [centerLine, [37, 43, 26, 14, 'round']];
const modelMarks: Record<string, SurfaceMark[]> = {
  PICKLEBALL: [centerLine, [0, 34, 100, 32, 'area'], [50, 0, 0, 34, 'line'], [50, 66, 0, 34, 'line']],
  BADMINTON: [centerLine, [8, 0, 84, 100], [0, 7, 100, 86], [0, 35, 100, 30]],
  TENNIS: [centerLine, [12, 0, 76, 100], [12, 23, 76, 54], [50, 23, 0, 54, 'line']],
  FOOTBALL: [...fullCourt, [20, 0, 60, 16], [20, 84, 60, 16], [36, 0, 28, 6], [36, 94, 28, 6]],
  FOOTBALL_5V5: [...fullCourt, [26, 0, 48, 15], [26, 85, 48, 15]],
  FOOTBALL_FUTSAL: [...fullCourt, [21, 0, 58, 23, 'round'], [21, 77, 58, 23, 'round']],
  BASKETBALL: [...fullCourt, [32, 0, 36, 21], [32, 79, 36, 21], [38, 14, 24, 13, 'round'], [38, 73, 24, 13, 'round']],
  BASKETBALL_3X3: [[31, 0, 38, 36], [20, 0, 60, 55, 'round'], [42, 4, 16, 12, 'round']],
};

function VenueSportLines({ sport, model, landscape }: { sport: string; model?: string | null; landscape: boolean }) {
  const marks = (model && modelMarks[model]) || modelMarks[sport] || [];
  const pct = (value: number): `${number}%` => `${value}%`;
  return (
    <View pointerEvents="none" style={styles.masterCourtLine}>
      {marks.map(([x, y, w, h, kind], index) => {
        const [left, top, width, height] = landscape ? [y, x, h, w] : [x, y, w, h];
        return <View key={index} style={{
          position: 'absolute', left: pct(left), top: pct(top), width: pct(width), height: pct(height),
          borderColor: '#759487', borderWidth: kind === 'line' ? 0 : 1,
          borderLeftWidth: width === 0 ? 1 : undefined, borderTopWidth: height === 0 ? 1 : undefined,
          borderRadius: kind === 'round' ? 40 : 0, backgroundColor: kind === 'area' ? '#71948225' : undefined,
        }} />;
      })}
    </View>
  );
}

function MasterVenueBoard({ master, courts, selectedId, onSelect }: {
  master: VenueMasterFloor;
  courts: Map<string, BookingCourtAvailability['courts'][number]>;
  selectedId: string | null;
  onSelect: (unit: CourtFloorUnit | null) => void;
}) {
  const { t } = useTranslation();
  const [availableWidth, setAvailableWidth] = useState(300);
  const scale = Math.min(availableWidth / master.widthCm, 380 / master.lengthCm);
  const courtColors: Record<string, string> = {
    PICKLEBALL: '#BFE3C9', BADMINTON: '#C8E0EF', FOOTBALL: '#E7DCF0', TENNIS: '#F0DCC0', BASKETBALL: '#F3DCC8',
  };
  const position = (rect: { xCm: number; yCm: number; widthCm: number; lengthCm: number }) => ({
    left: rect.xCm * scale, top: rect.yCm * scale, width: rect.widthCm * scale, height: rect.lengthCm * scale,
  });

  return (
    <View style={styles.boardMeasure} onLayout={event => {
      const width = event.nativeEvent.layout.width;
      if (width > 0) setAvailableWidth(width);
    }}>
      <View style={[styles.canvas, {
        width: master.widthCm * scale, height: master.lengthCm * scale,
        backgroundColor: '#F6FAF6', borderColor: '#A9BEB3',
      }]}>
        {master.landmarks.map(landmark => (
          <View key={landmark.id} style={[styles.landmarkRect, position(landmark), {
            backgroundColor: '#DCEFE4', borderColor: '#749284',
          }]}>
            <Text numberOfLines={1} style={[styles.landmarkText, { color: '#244D3D' }]}>{landmark.label}</Text>
          </View>
        ))}
        {master.courts.map(({ placement, unit }) => {
          const court = courts.get(unit.id);
          const disabled = court?.status !== 'AVAILABLE';
          const selected = selectedId === unit.id;
          const tagKey = placement.modelCode ? MODEL_TAG_KEYS[placement.modelCode] : undefined;
          const tag = tagKey ? t(tagKey) : undefined;
          const status = court?.status === 'AVAILABLE'
            ? t('floorPlan.statusAvailable')
            : court?.status === 'TAKEN'
              ? t('floorPlan.statusTaken')
              : court
                ? t('floorPlan.statusUnavailable')
                : t('floorPlan.statusOtherGroup');
          const backgroundColor = !court ? '#E5EBE8' : court.status === 'TAKEN' ? '#F4DFB5'
            : court.status === 'UNAVAILABLE' ? '#E5EBE8' : courtColors[unit.sportCode] ?? '#CFE6DB';
          return (
            <Pressable key={unit.id} accessibilityRole="button"
              accessibilityLabel={`${unit.unitNumber} · ${placement.label} · ${unit.sportName}${tag ? ` · ${tag}` : ''} · ${status}`}
              accessibilityState={{ disabled, selected }} disabled={disabled}
              onPress={() => onSelect(selected ? null : unit)}
              style={[styles.masterCourt, position(placement), { backgroundColor,
                borderColor: selected ? '#195740' : '#759487',
                borderWidth: selected ? 2 : 1, transform: [{ rotate: `${placement.rotationDeg}deg` }],
              }]}>
              <VenueSportLines sport={unit.sportCode} model={placement.modelCode} landscape={placement.widthCm > placement.lengthCm} />
              <Text numberOfLines={1} style={[styles.masterCourtLabel, { transform: [{ rotate: `${-placement.rotationDeg}deg` }] }]}>
                {unit.unitNumber}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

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
  masterCourt: { position: 'absolute', borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  masterCourtLine: { position: 'absolute', top: '10%', bottom: '10%', left: '9%', right: '9%', borderWidth: 1, borderColor: '#719482' },
  masterCourtLabel: { fontSize: 9, fontWeight: '700', color: '#173D31', backgroundColor: '#FFFFFF', paddingHorizontal: 2, borderRadius: 3 },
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
