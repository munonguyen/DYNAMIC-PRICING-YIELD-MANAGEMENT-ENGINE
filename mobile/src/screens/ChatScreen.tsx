import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  AuthSession,
  PublishedListing,
  RoleCode,
  VenueConversationSummary,
  VenueMessage,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { useMobileChatSocket } from '@/services/chatSocket';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, formatVnd, getInitials } from '@/utils/formatters';
import { SafetyWarningBanner } from '@/components/chat/SafetyWarningBanner';

interface ChatScreenProps {
  session: AuthSession | null;
  activeRole: RoleCode;
  activeTenantId: string | null;
  listings: PublishedListing[];
  activeProviderId: string;
  onSelectProviderId: (providerId: string) => void;
  onOpenLessorShop: (providerId: string) => void;
  onSelectCourtFromChat: (listing: PublishedListing) => void;
  onOpenLogin: () => void;
  onClose: () => void;
}

const QUICK_CHIPS = [
  'Còn sân tối nay không?',
  'Mưa bão hoàn cọc 100% chứ?',
  'Có cho thuê vợt & bóng?',
];

export const ChatScreen: React.FC<ChatScreenProps> = ({
  session,
  activeRole,
  activeTenantId,
  listings,
  activeProviderId,
  onSelectProviderId,
  onOpenLessorShop,
  onSelectCourtFromChat,
  onOpenLogin,
  onClose,
}) => {
  const isStaffOrManager = activeRole === 'STAFF' || activeRole === 'MANAGER';
  const [viewMode, setViewMode] = useState<'LIST' | 'THREAD'>(
    isStaffOrManager ? 'LIST' : 'THREAD'
  );
  const [summaries, setSummaries] = useState<VenueConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<VenueMessage[]>([]);
  const activeConversationRef = useRef(activeConversationId);
  activeConversationRef.current = activeConversationId;
  const openRequest = useRef(0);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [showCourtPicker, setShowCourtPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const providers = useMemo(() => {
    const map = new Map<string, { providerId: string; providerName: string }>();
    listings.forEach((l) => {
      if (l.provider && !map.has(l.provider.providerId)) {
        map.set(l.provider.providerId, {
          providerId: l.provider.providerId,
          providerName: l.provider.providerName,
        });
      }
    });
    return Array.from(map.values());
  }, [listings]);

  const handleSocketMessage = useCallback(
    (msg: VenueMessage) => {
      if (!msg?.id?.id || !activeConversationId) return;
      if (msg.conversationId !== activeConversationId) {
        return;
      }
      setMessages((prev) =>
        prev.some((m) => m.id.id === msg.id.id) ? prev : [...prev, msg]
      );
    },
    [activeConversationId]
  );

  const { connected: socketConnected, typingUser, emitTyping } = useMobileChatSocket(
    session?.accessToken ?? null,
    activeConversationId,
    handleSocketMessage
  );

  const loadSummaries = useCallback(async () => {
    if (!session) return;
    try {
      const list = await mobileApiClient.listConversationSummaries(
        isStaffOrManager && activeTenantId ? activeTenantId : undefined
      );
      setSummaries(list);
      if (isStaffOrManager && !activeConversationId && list.length > 0) {
        setActiveConversationId(list[0].id);
      }
    } catch {
      // ignore if endpoint returns empty
    }
  }, [session, isStaffOrManager, activeTenantId, activeConversationId]);

  const openOrLoadThread = useCallback(
    async (convId?: string, tenantId?: string) => {
      if (!session) return;
      const request = ++openRequest.current;
      setLoading(true);
      setError(null);
      try {
        let targetId = convId;
        if (!targetId && tenantId) {
          const conv = await mobileApiClient.openConversation(tenantId);
          targetId = conv.id;
        }
        if (request !== openRequest.current) return;
        if (!targetId) {
          setMessages([]);
          return;
        }
        if (activeConversationRef.current !== targetId) setMessages([]);
        activeConversationRef.current = targetId;
        setActiveConversationId(targetId);
        const rows = await mobileApiClient.listMessages(targetId);
        if (request === openRequest.current && activeConversationRef.current === targetId) {
          const ids = new Set(rows.map((row) => row.id.id));
          setMessages((previous) => [
            ...rows,
            ...previous.filter((row) => row.conversationId === targetId && !ids.has(row.id.id)),
          ]);
        }
      } catch (err) {
        if (request === openRequest.current) {
          setError(err instanceof Error ? err.message : 'Chưa tải được tin nhắn.');
        }
      } finally {
        if (request === openRequest.current) setLoading(false);
      }
    },
    [session]
  );

  useEffect(() => {
    void loadSummaries();
  }, [loadSummaries]);

  useEffect(() => {
    if (!session) return;
    if (!isStaffOrManager && activeProviderId) {
      void openOrLoadThread(undefined, activeProviderId);
    }
  }, [session, isStaffOrManager, activeProviderId, openOrLoadThread]);

  useEffect(() => {
    if (!session) return;
    const visibleConversationId = viewMode === 'THREAD' ? activeConversationId : null;
    let pending = false;
    let disposed = false;
    async function synchronize() {
      if (AppState.currentState !== 'active' || pending) return;
      pending = true;
      try {
        await Promise.all([
          loadSummaries(),
          visibleConversationId
            ? mobileApiClient.listMessages(visibleConversationId).then((rows) => {
                if (disposed || activeConversationRef.current !== visibleConversationId) return;
                const ids = new Set(rows.map((row) => row.id.id));
                setMessages((previous) =>
                  [
                    ...rows,
                    ...previous.filter(
                      (row) => row.conversationId === visibleConversationId && !ids.has(row.id.id)
                    ),
                  ].slice(-100)
                );
              })
            : undefined,
        ]);
      } catch {
        // The next poll or reconnect can recover missed messages.
      } finally {
        pending = false;
      }
    }
    if (socketConnected) void synchronize();
    const timer = setInterval(() => void synchronize(), visibleConversationId ? 5000 : 15000);
    const appStateListener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void synchronize();
    });
    return () => {
      disposed = true;
      clearInterval(timer);
      appStateListener.remove();
    };
  }, [activeConversationId, loadSummaries, session, socketConnected, viewMode]);

  const sendText = async (text: string) => {
    const clean = text.trim();
    if (!clean || !activeConversationId || sending) return;
    setSending(true);
    setError(null);
    emitTyping(false);
    try {
      const sent = await mobileApiClient.sendMessage(activeConversationId, clean);
      setMessages((prev) =>
        prev.some((m) => m.id.id === sent.id.id) ? prev : [...prev, sent]
      );
      setDraftText('');
      void loadSummaries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gửi tin nhắn thất bại.');
    } finally {
      setSending(false);
    }
  };

  const activeSummary = summaries.find((s) => s.id === activeConversationId);
  const activeProviderName =
    activeSummary?.venueName ||
    providers.find((p) => p.providerId === activeProviderId)?.providerName ||
    'Hỗ trợ ArenaPulse';
  const activeProviderCourts = listings.filter((l) => l.tenantId === activeProviderId);

  if (!session) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerBtn}>
            <Text style={styles.headerBtnText}>← Đóng</Text>
          </Pressable>
          <Text style={styles.headerTitle}>Tin nhắn trực tuyến</Text>
          <View style={{ width: 64 }} />
        </View>
        <View style={styles.centerCardWrap}>
          <View style={styles.loginPromptCard}>
            <Text style={styles.loginTitle}>Đăng nhập để nhắn tin trực tiếp với chủ sân</Text>
            <Text style={styles.loginSub}>
              Tin nhắn được đồng bộ qua Socket.IO và lưu lịch sử tại cơ sở.
            </Text>
            <Pressable onPress={onOpenLogin} style={styles.loginBtn}>
              <Text style={styles.loginBtnText}>Đăng nhập ngay</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable
            onPress={() => (viewMode === 'THREAD' ? setViewMode('LIST') : onClose())}
            style={styles.headerBtn}
          >
            <Text style={styles.headerBtnText}>
              {viewMode === 'THREAD' ? '☰ Hội thoại' : '← Đóng'}
            </Text>
          </Pressable>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {viewMode === 'LIST'
                ? `Hội thoại (${summaries.length})`
                : isStaffOrManager
                  ? activeSummary?.customerName || 'Khách đặt sân'
                  : activeProviderName}
            </Text>
            <Text style={styles.headerSub}>
              {socketConnected ? '● Realtime đang kết nối' : '○ Đồng bộ REST'}
              {typingUser ? ` • ${typingUser} đang nhập…` : ''}
            </Text>
          </View>

          {viewMode === 'THREAD' && !isStaffOrManager && activeProviderId ? (
            <Pressable
              onPress={() => onOpenLessorShop(activeProviderId)}
              style={styles.shopBtn}
            >
              <Text style={styles.shopBtnText}>Gian hàng</Text>
            </Pressable>
          ) : (
            <Pressable onPress={onClose} style={styles.headerBtn}>
              <Text style={styles.headerBtnText}>Đóng</Text>
            </Pressable>
          )}
        </View>

        {viewMode === 'LIST' ? (
          <ScrollView contentContainerStyle={styles.listContent}>
            {summaries.length === 0 && !isStaffOrManager ? (
              providers.map((p) => (
                <Pressable
                  key={p.providerId}
                  onPress={() => {
                    onSelectProviderId(p.providerId);
                    setViewMode('THREAD');
                    void openOrLoadThread(undefined, p.providerId);
                  }}
                  style={styles.threadRow}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{getInitials(p.providerName)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.threadName}>{p.providerName}</Text>
                    <Text style={styles.threadPreview}>Chạm để mở hội thoại với cơ sở</Text>
                  </View>
                </Pressable>
              ))
            ) : summaries.length === 0 ? (
              <Text style={styles.emptyText}>Chưa có hội thoại nào.</Text>
            ) : (
              summaries.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    onSelectProviderId(item.tenantId);
                    setViewMode('THREAD');
                    void openOrLoadThread(item.id);
                  }}
                  style={styles.threadRow}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {getInitials(isStaffOrManager ? item.customerName : item.venueName)}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.threadName}>
                      {isStaffOrManager ? item.customerName : item.venueName}
                    </Text>
                    <Text style={styles.threadPreview} numberOfLines={1}>
                      {item.lastMessageBody || 'Chưa có tin nhắn'}
                    </Text>
                  </View>
                  {item.unreadCount > 0 ? (
                    <View style={styles.unreadPill}>
                      <Text style={styles.unreadText}>{item.unreadCount}</Text>
                    </View>
                  ) : null}
                </Pressable>
              ))
            )}
          </ScrollView>
        ) : (
          <View style={styles.flex}>
            <SafetyWarningBanner />
            {error ? <Text style={styles.errorBanner}>{error}</Text> : null}

            <ScrollView contentContainerStyle={styles.messagesContent}>
              {loading ? (
                <ActivityIndicator color={COLORS.forest} />
              ) : messages.length === 0 ? (
                <Text style={styles.emptyText}>
                  Chưa có tin nhắn. Hãy gửi câu hỏi cho cơ sở ngay bên dưới.
                </Text>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderUserId === session.userId;
                  return (
                    <View
                      key={msg.id.id}
                      style={[
                        styles.bubble,
                        isMine ? styles.bubbleMine : styles.bubbleOther,
                      ]}
                    >
                      <Text style={[styles.bubbleRole, isMine && styles.bubbleRoleMine]}>
                        {msg.senderRole} • {formatDateTimeVi(msg.id.createdAt)}
                      </Text>
                      <Text style={[styles.bubbleText, isMine && styles.bubbleTextMine]}>
                        {msg.body}
                      </Text>
                    </View>
                  );
                })
              )}
            </ScrollView>

            {showCourtPicker && activeProviderCourts.length > 0 ? (
              <View style={styles.pickerBox}>
                {activeProviderCourts.map((c) => (
                  <Pressable
                    key={c.groupId}
                    onPress={() => {
                      setShowCourtPicker(false);
                      onSelectCourtFromChat(c);
                    }}
                    style={styles.pickerItem}
                  >
                    <Text style={styles.pickerName}>{c.groupName}</Text>
                    <Text style={styles.pickerPrice}>Từ {formatVnd(c.minPrice)}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickRow}
            >
              {QUICK_CHIPS.map((q) => (
                <Pressable key={q} onPress={() => void sendText(q)} style={styles.quickChip}>
                  <Text style={styles.quickText}>{q}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.composer}>
              {activeProviderCourts.length > 0 ? (
                <Pressable
                  onPress={() => setShowCourtPicker((v) => !v)}
                  style={styles.attachBtn}
                >
                  <Text style={styles.attachText}>Sân</Text>
                </Pressable>
              ) : null}
              <TextInput
                value={draftText}
                onChangeText={(txt) => {
                  setDraftText(txt);
                  emitTyping(txt.trim().length > 0);
                }}
                placeholder="Nhập tin nhắn…"
                style={styles.input}
                onSubmitEditing={() => void sendText(draftText)}
              />
              <Pressable
                onPress={() => void sendText(draftText)}
                disabled={sending}
                style={styles.sendBtn}
              >
                <Text style={styles.sendText}>{sending ? '…' : 'Gửi'}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.canvas },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    gap: SPACING.sm,
  },
  headerBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  headerBtnText: { fontSize: 12.5, fontWeight: '700', color: COLORS.ink },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { ...TYPOGRAPHY.cardTitle, color: COLORS.ink },
  headerSub: { fontSize: 10.5, color: COLORS.muted },
  shopBtn: {
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  shopBtnText: { fontSize: 11.5, fontWeight: '700', color: COLORS.forest },
  centerCardWrap: { flex: 1, padding: SPACING.xl, justifyContent: 'center' },
  loginPromptCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    gap: SPACING.md,
    alignItems: 'center',
  },
  loginTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink, textAlign: 'center' },
  loginSub: { fontSize: 12.5, color: COLORS.muted, textAlign: 'center' },
  loginBtn: {
    backgroundColor: COLORS.forest,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
  },
  loginBtnText: { color: COLORS.mint, fontWeight: '700', fontSize: 13 },
  listContent: { padding: SPACING.md, gap: SPACING.sm },
  threadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: COLORS.mint, fontWeight: '800', fontSize: 13 },
  threadName: { ...TYPOGRAPHY.cardTitle, color: COLORS.ink },
  threadPreview: { fontSize: 12, color: COLORS.muted },
  unreadPill: {
    backgroundColor: COLORS.coral,
    borderRadius: RADII.pill,
    minWidth: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  unreadText: { color: COLORS.white, fontSize: 11, fontWeight: '800' },
  messagesContent: { padding: SPACING.md, gap: SPACING.sm },
  emptyText: { fontSize: 12.5, color: COLORS.muted, textAlign: 'center', padding: SPACING.xl },
  errorBanner: {
    backgroundColor: COLORS.dangerBg,
    color: COLORS.danger,
    padding: SPACING.sm,
    fontSize: 12,
    textAlign: 'center',
  },
  bubble: {
    maxWidth: '82%',
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 4,
  },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: COLORS.forest },
  bubbleOther: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  bubbleRole: { fontSize: 10, color: COLORS.muted, fontWeight: '600' },
  bubbleRoleMine: { color: 'rgba(255,255,255,0.72)' },
  bubbleText: { fontSize: 13.5, color: COLORS.ink, lineHeight: 19 },
  bubbleTextMine: { color: COLORS.white },
  pickerBox: {
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  pickerItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  pickerName: { fontSize: 12.5, fontWeight: '600', color: COLORS.ink },
  pickerPrice: { fontSize: 12, fontWeight: '700', color: COLORS.forest },
  quickRow: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, gap: SPACING.sm, maxHeight: 42 },
  quickChip: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  quickText: { fontSize: 11.5, fontWeight: '600', color: COLORS.ink },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  attachBtn: {
    backgroundColor: COLORS.forestSoft,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  attachText: { fontSize: 12, fontWeight: '700', color: COLORS.forest },
  input: {
    flex: 1,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    fontSize: 13.5,
  },
  sendBtn: {
    backgroundColor: COLORS.forest,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 9,
  },
  sendText: { color: COLORS.mint, fontWeight: '700', fontSize: 13 },
});
