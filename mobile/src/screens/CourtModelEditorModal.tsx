import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  CourtFloorDraft,
  CourtFloorPlacement,
  CourtFloorUnit,
  FloorLandmark,
  PublishedListing,
  VenueModelSpec,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { PillChip } from '@/components/common/PillChip';
import { PrimaryButton } from '@/components/common/PrimaryButton';

interface CourtModelEditorModalProps {
  visible: boolean;
  tenantId: string;
  listing: PublishedListing | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

const ARCHETYPES = [
  { id: 'PARALLEL_FACING', label: 'Dãy mặt tiền' },
  { id: 'TWIN_AISLE', label: '2 dãy hành lang giữa' },
  { id: 'SHOWCASE_CENTER', label: 'Sân VIP trung tâm' },
  { id: 'AUTO_GRID', label: 'Lưới đều' },
] as const;

const ENV_OPTIONS = [
  { id: 'INDOOR', label: 'Trong nhà' },
  { id: 'COVERED_DOME', label: 'Mái che' },
  { id: 'OUTDOOR', label: 'Ngoài trời' },
] as const;

const VENUE_AMENITIES = [
  'Mái che toàn khu',
  'Đèn LED chống chói',
  'Phòng thay đồ & Tắm',
  'Căng-tin & Nước',
  'Bãi đỗ ô tô',
  'Tủ giữ đồ cá nhân',
];

const COURT_FEATURES = [
  'Sân VIP',
  'Có mái che',
  'Điều hòa mát',
  'Đèn thi đấu',
  'Gần lễ tân',
];

const LANDMARK_PRESETS = [
  { type: 'RECEPTION', label: 'Quầy Lễ Tân & QR', w: 480, l: 180 },
  { type: 'ENTRANCE', label: 'Lối vào chính', w: 420, l: 160 },
  { type: 'CANTEEN', label: 'Căng-tin & Nước', w: 440, l: 220 },
  { type: 'LOCKER', label: 'Phòng thay đồ & WC', w: 440, l: 220 },
  { type: 'PARKING', label: 'Bãi đỗ xe', w: 560, l: 240 },
];

function buildPresetPlacements(
  units: CourtFloorUnit[],
  archetype: string,
  prevPlacements: CourtFloorPlacement[]
): { widthCm: number; lengthCm: number; placements: CourtFloorPlacement[] } {
  const prevMap = new Map(prevPlacements.map((p) => [p.unitId, p]));
  const n = Math.max(1, units.length);
  const cols =
    archetype === 'TWIN_AISLE' ? 2 : Math.max(1, Math.min(4, Math.ceil(Math.sqrt(n * 1.4))));
  const rows = Math.ceil(n / cols);
  const widthCm = Math.max(1800, cols * 900);
  const frontOffset = 260;
  const rowStep = 1400;
  const lengthCm = frontOffset + rows * rowStep;
  const cellW = Math.floor(widthCm / cols);
  const padX = Math.min(100, Math.floor(cellW / 8));

  const placements: CourtFloorPlacement[] = units.map((u, idx) => {
    const prev = prevMap.get(u.id);
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return {
      unitId: u.id,
      label: prev?.label || u.unitNumber.replace(/^SAN[_ -]?(\d+)$/i, 'Sân $1'),
      xCm: col * cellW + padX,
      yCm: frontOffset + row * rowStep + 60,
      widthCm: cellW - 2 * padX,
      lengthCm: rowStep - 180,
      zoneName: prev?.zoneName,
      surfaceSpec: prev?.surfaceSpec,
      features: prev?.features,
      positionNote: prev?.positionNote,
    };
  });

  return { widthCm, lengthCm, placements };
}

export const CourtModelEditorModal: React.FC<CourtModelEditorModalProps> = ({
  visible,
  tenantId,
  listing,
  onClose,
  onSaved,
}) => {
  const [subTab, setSubTab] = useState<'MODEL' | 'COURTS' | 'LANDMARKS'>('MODEL');
  const [units, setUnits] = useState<CourtFloorUnit[]>([]);
  const [draft, setDraft] = useState<CourtFloorDraft | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadFloor = useCallback(async () => {
    if (!visible || !listing) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiClient.getFloorPlan(tenantId, listing.groupId);
      setUnits(res.units);
      setSelectedUnitId(res.units[0]?.id ?? '');
      if (res.layout) {
        const activeIds = new Set(res.units.map((u) => u.id));
        const retained = res.layout.placements.filter((p) => activeIds.has(p.unitId));
        const placed = new Set(retained.map((p) => p.unitId));
        const missing = res.units.filter((u) => !placed.has(u.id));
        if (missing.length === 0) {
          setDraft({
            ...res.layout,
            placements: retained,
            venueModel: res.layout.venueModel ?? { environmentType: 'COVERED_DOME', amenities: [] },
            landmarks: res.layout.landmarks ?? [],
          });
        } else {
          const rebuilt = buildPresetPlacements(
            res.units,
            res.layout.archetype || 'PARALLEL_FACING',
            retained
          );
          setDraft({
            ...rebuilt,
            version: res.layout.version,
            archetype: res.layout.archetype || 'PARALLEL_FACING',
            venueModel: res.layout.venueModel ?? { environmentType: 'COVERED_DOME', amenities: [] },
            landmarks: res.layout.landmarks ?? [],
          });
        }
      } else {
        const preset = buildPresetPlacements(res.units, 'PARALLEL_FACING', []);
        setDraft({
          ...preset,
          version: 0,
          archetype: 'PARALLEL_FACING',
          venueModel: {
            environmentType: 'COVERED_DOME',
            surfaceType: '',
            lightingType: 'LED chống chói tiêu chuẩn',
            ceilingHeightM: '9.5',
            amenities: ['Mái che toàn khu', 'Đèn LED chống chói'],
            overviewNote: '',
          },
          landmarks: [
            {
              id: 'lm-reception',
              type: 'RECEPTION',
              label: 'Lối vào · Quầy Lễ Tân',
              xCm: 60,
              yCm: 20,
              widthCm: 500,
              lengthCm: 140,
            },
          ],
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa tải được cấu hình model sân.');
    } finally {
      setLoading(false);
    }
  }, [visible, tenantId, listing]);

  useEffect(() => {
    void loadFloor();
  }, [loadFloor]);

  const updateModel = (patch: Partial<VenueModelSpec>) => {
    setDraft((cur) =>
      cur ? { ...cur, venueModel: { ...(cur.venueModel ?? {}), ...patch } } : cur
    );
  };

  const toggleVenueAmenity = (item: string) => {
    const existing = draft?.venueModel?.amenities ?? [];
    const next = existing.includes(item)
      ? existing.filter((x) => x !== item)
      : [...existing, item];
    updateModel({ amenities: next });
  };

  const editCourt = (unitId: string, patch: Partial<CourtFloorPlacement>) => {
    setDraft((cur) =>
      cur
        ? {
            ...cur,
            placements: cur.placements.map((p) =>
              p.unitId === unitId ? { ...p, ...patch } : p
            ),
          }
        : cur
    );
  };

  const toggleCourtFeature = (unitId: string, feat: string) => {
    const p = draft?.placements.find((item) => item.unitId === unitId);
    if (!p) return;
    const existing = p.features ?? [];
    const next = existing.includes(feat)
      ? existing.filter((x) => x !== feat)
      : [...existing, feat];
    editCourt(unitId, { features: next });
  };

  const addLandmark = (preset: { type: string; label: string; w: number; l: number }) => {
    if (!draft) return;
    const lm: FloorLandmark = {
      id: `lm-${Date.now().toString(36)}`,
      type: preset.type,
      label: preset.label,
      xCm: 40,
      yCm: 20,
      widthCm: Math.min(preset.w, draft.widthCm),
      lengthCm: Math.min(preset.l, draft.lengthCm),
    };
    setDraft({ ...draft, landmarks: [...(draft.landmarks ?? []), lm] });
  };

  const removeLandmark = (id: string) => {
    setDraft((cur) =>
      cur ? { ...cur, landmarks: (cur.landmarks ?? []).filter((lm) => lm.id !== id) } : cur
    );
  };

  const handleSave = async () => {
    if (!draft || !listing) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await mobileApiClient.saveFloorPlan(tenantId, listing.groupId, draft);
      setDraft(saved);
      setNotice(`Đã lưu Model & Sơ đồ sân (Phiên bản #${saved.version}).`);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lưu cấu hình model sân thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const selectedCourt = draft?.placements.find((p) => p.unitId === selectedUnitId);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable onPress={onClose}>
            <Text style={styles.backText}>← Đóng</Text>
          </Pressable>
          <Text style={styles.topTitle} numberOfLines={1}>
            Model Sân: {listing?.groupName ?? ''}
          </Text>
          <View style={{ width: 52 }} />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tabBar}
          contentContainerStyle={styles.tabContent}
        >
          <PillChip label="Model tổng thể" active={subTab === 'MODEL'} onPress={() => setSubTab('MODEL')} />
          <PillChip
            label={`Từng sân (${units.length})`}
            active={subTab === 'COURTS'}
            onPress={() => setSubTab('COURTS')}
          />
          <PillChip
            label={`Khu vực (${draft?.landmarks?.length ?? 0})`}
            active={subTab === 'LANDMARKS'}
            onPress={() => setSubTab('LANDMARKS')}
          />
        </ScrollView>

        <ScrollView contentContainerStyle={styles.content}>
          {loading ? <ActivityIndicator color={COLORS.forest} /> : null}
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

          {draft && subTab === 'MODEL' ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Kiến trúc &amp; Hạ tầng cụm sân</Text>
              <Text style={styles.label}>Mẫu bố cục sơ đồ</Text>
              <View style={styles.chipsWrap}>
                {ARCHETYPES.map((arch) => (
                  <PillChip
                    key={arch.id}
                    label={arch.label}
                    active={draft.archetype === arch.id}
                    onPress={() => {
                      const rebuilt = buildPresetPlacements(units, arch.id, draft.placements);
                      setDraft({ ...draft, ...rebuilt, archetype: arch.id });
                    }}
                  />
                ))}
              </View>

              <Text style={styles.label}>Không gian thi đấu</Text>
              <View style={styles.chipsWrap}>
                {ENV_OPTIONS.map((env) => (
                  <PillChip
                    key={env.id}
                    label={env.label}
                    active={(draft.venueModel?.environmentType ?? 'COVERED_DOME') === env.id}
                    onPress={() => updateModel({ environmentType: env.id })}
                  />
                ))}
              </View>

              <Text style={styles.label}>Chất liệu mặt sân chuẩn</Text>
              <TextInput
                value={draft.venueModel?.surfaceType ?? ''}
                onChangeText={(v) => updateModel({ surfaceType: v })}
                placeholder="VD: Acrylic 7 lớp USAPA / Thảm BWF"
                style={styles.input}
              />

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Hệ thống đèn</Text>
                  <TextInput
                    value={draft.venueModel?.lightingType ?? ''}
                    onChangeText={(v) => updateModel({ lightingType: v })}
                    placeholder="LED chống lóa"
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Chiều cao trần (m)</Text>
                  <TextInput
                    value={draft.venueModel?.ceilingHeightM ?? ''}
                    onChangeText={(v) => updateModel({ ceilingHeightM: v })}
                    placeholder="10.5"
                    style={styles.input}
                  />
                </View>
              </View>

              <Text style={styles.label}>Tiện ích cơ sở</Text>
              <View style={styles.chipsWrap}>
                {VENUE_AMENITIES.map((am) => (
                  <PillChip
                    key={am}
                    label={am}
                    active={(draft.venueModel?.amenities ?? []).includes(am)}
                    onPress={() => toggleVenueAmenity(am)}
                  />
                ))}
              </View>

              <Text style={styles.label}>Mô tả cho khách trước khi chọn chỗ</Text>
              <TextInput
                value={draft.venueModel?.overviewNote ?? ''}
                onChangeText={(v) => updateModel({ overviewNote: v })}
                placeholder="Mô tả lối vào, dãy sân, khoảng thoáng..."
                multiline
                style={[styles.input, { minHeight: 68 }]}
              />
            </View>
          ) : null}

          {draft && subTab === 'COURTS' ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Chi tiết từng sân vật lý</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {units.map((u) => (
                  <PillChip
                    key={u.id}
                    label={u.unitNumber}
                    active={selectedUnitId === u.id}
                    onPress={() => setSelectedUnitId(u.id)}
                  />
                ))}
              </ScrollView>

              {selectedCourt ? (
                <>
                  <Text style={styles.label}>Tên hiển thị trên sơ đồ</Text>
                  <TextInput
                    value={selectedCourt.label}
                    onChangeText={(v) => editCourt(selectedCourt.unitId, { label: v })}
                    style={styles.input}
                  />
                  <Text style={styles.label}>Khu vực / Dãy</Text>
                  <TextInput
                    value={selectedCourt.zoneName ?? ''}
                    onChangeText={(v) => editCourt(selectedCourt.unitId, { zoneName: v })}
                    placeholder="VD: Khu VIP Mặt tiền"
                    style={styles.input}
                  />
                  <Text style={styles.label}>Mặt sân riêng</Text>
                  <TextInput
                    value={selectedCourt.surfaceSpec ?? ''}
                    onChangeText={(v) => editCourt(selectedCourt.unitId, { surfaceSpec: v })}
                    placeholder="VD: Thảm Yonex 5mm"
                    style={styles.input}
                  />
                  <Text style={styles.label}>Trang bị nổi bật</Text>
                  <View style={styles.chipsWrap}>
                    {COURT_FEATURES.map((f) => (
                      <PillChip
                        key={f}
                        label={f}
                        active={(selectedCourt.features ?? []).includes(f)}
                        onPress={() => toggleCourtFeature(selectedCourt.unitId, f)}
                      />
                    ))}
                  </View>
                  <Text style={styles.label}>Ghi chú vị trí cho người mua</Text>
                  <TextInput
                    value={selectedCourt.positionNote ?? ''}
                    onChangeText={(v) => editCourt(selectedCourt.unitId, { positionNote: v })}
                    placeholder="VD: Ngay cạnh quầy nước, thoáng gió"
                    style={styles.input}
                  />
                </>
              ) : null}
            </View>
          ) : null}

          {draft && subTab === 'LANDMARKS' ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Khu vực tiện ích trên bản đồ</Text>
              <View style={styles.chipsWrap}>
                {LANDMARK_PRESETS.map((p) => (
                  <PillChip
                    key={p.type}
                    label={`+ ${p.label}`}
                    active={false}
                    onPress={() => addLandmark(p)}
                  />
                ))}
              </View>
              {(draft.landmarks ?? []).map((lm) => (
                <View key={lm.id} style={styles.lmRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.lmTitle}>{lm.label}</Text>
                    <Text style={styles.muted}>
                      {lm.type} • ({(lm.xCm / 100).toFixed(1)}m, {(lm.yCm / 100).toFixed(1)}m)
                    </Text>
                  </View>
                  <Pressable onPress={() => removeLandmark(lm.id)} style={styles.removeBtn}>
                    <Text style={styles.removeText}>Xóa</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>

        <SafeAreaView edges={['bottom']} style={styles.footer}>
          <PrimaryButton
            label={saving ? 'Đang lưu…' : 'Lưu cấu hình Model & Sơ đồ'}
            onPress={() => void handleSave()}
            variant="forest"
            disabled={saving || !draft}
          />
        </SafeAreaView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  backText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  topTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink, flex: 1, textAlign: 'center' },
  tabBar: {
    flexGrow: 0,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tabContent: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, gap: SPACING.sm },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.ink, marginTop: 4 },
  muted: { fontSize: 11.5, color: COLORS.muted },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  row2: { flexDirection: 'row', gap: SPACING.sm },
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
  lmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  lmTitle: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  removeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.dangerBg,
  },
  removeText: { fontSize: 11.5, fontWeight: '700', color: COLORS.danger },
  noticeBox: { backgroundColor: COLORS.successBg, borderRadius: RADII.md, padding: SPACING.md },
  noticeText: { fontSize: 12.5, color: COLORS.forest, fontWeight: '600' },
  errorBox: { backgroundColor: COLORS.dangerBg, borderRadius: RADII.md, padding: SPACING.md },
  errorText: { fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
  footer: {
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
});

