import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  LayoutAnimation,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type {
  AccountNotificationItem,
  CommunityCommentItem,
  CommunityPostItem,
  EditorialArticle,
  PublicRankingsResponse,
  RoleCode,
  VenueAnnouncement,
} from '@/types/domain';
import { mobileApiClient, resolveMediaUrl } from '@/services/apiClient';
import { AmbientVideoBox } from '@/components/common/AmbientVideoBox';
import {
  FadeSlideIn,
  PulseDot,
  SpringPressable,
  triggerHaptic,
} from '@/components/common/MotionPrimitives';
import { formatDateTimeVi, getInitials } from '@/utils/formatters';
import {
  computeMaskedPlayerHandle,
  getRankingAvatarTone,
  getRankingInitials,
} from '@/utils/rankingUtils';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { PillChip } from '@/components/common/PillChip';
import { PrimaryButton } from '@/components/common/PrimaryButton';

interface CommunityScreenProps {
  announcements: VenueAnnouncement[];
  activeRole: RoleCode;
  isAuthenticated: boolean;
  currentUser?: { userId: string; username: string; fullName?: string | null } | null;
  onPublishAnnouncement: (draft: Omit<VenueAnnouncement, 'id' | 'publishedAt'>) => void;
  onOpenLessorShop: (providerId: string) => void;
  onOpenLogin?: () => void;
  onBrowseCourts?: () => void;
  onOpenUserProfile?: (userId: string) => void;
}

type HubTab = 'COMMUNITY' | 'ANNOUNCEMENTS' | 'NEWS' | 'RANKINGS';

function CommunityAuthorAvatar({ name, uri }: { name: string; uri?: string | null }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [uri]);
  return <View style={styles.authorAvatar}>
    <Text style={styles.authorAvatarText}>{getInitials(name)}</Text>
    {uri && !broken ? <Image source={{ uri: resolveMediaUrl(uri) }} style={styles.authorPhoto} resizeMode="cover" onError={() => setBroken(true)} /> : null}
  </View>;
}


export const CommunityScreen: React.FC<CommunityScreenProps> = ({
  announcements,
  activeRole,
  isAuthenticated,
  currentUser,
  onPublishAnnouncement,
  onOpenLessorShop,
  onOpenLogin,
  onBrowseCourts,
  onOpenUserProfile,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = (i18n.resolvedLanguage || i18n.language || 'vi').toLowerCase().startsWith('en');

  const [subTab, setSubTab] = useState<HubTab>('COMMUNITY');
  const [loading, setLoading] = useState(false);

  // Community Hub state
  const [posts, setPosts] = useState<CommunityPostItem[]>([]);
  const [feedSportFilter, setFeedSportFilter] = useState<string>('ALL');
  const [showComposer, setShowComposer] = useState(false);
  const [postType, setPostType] = useState<
    'EXPERIENCE_SHARE' | 'RECRUIT_PLAYERS' | 'FIND_OPPONENT' | 'FIND_COURT'
  >('EXPERIENCE_SHARE');
  const [postSport, setPostSport] = useState('PICKLEBALL');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postArea, setPostArea] = useState('');
  const [postTime, setPostTime] = useState('');
  const [posting, setPosting] = useState(false);
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommunityCommentItem[]>>({});
  const [commentDraft, setCommentDraft] = useState('');
  const [hubNotice, setHubNotice] = useState<string | null>(null);

  // Announcements & Personal Inbox (strictly authenticated-only for personal inbox!)
  const [liveInbox, setLiveInbox] = useState<AccountNotificationItem[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [newSummary, setNewSummary] = useState('');

  // Editorial News state
  const [articles, setArticles] = useState<EditorialArticle[]>([]);
  const [expandedArticleSlug, setExpandedArticleSlug] = useState<string | null>(null);

  // Rankings state
  const [rankPeriod, setRankPeriod] = useState<'WEEK' | 'MONTH' | 'ALL_TIME'>('MONTH');
  const [rankScope, setRankScope] = useState<'VENUES' | 'PLAYERS'>('PLAYERS');
  const [rankSearch, setRankSearch] = useState('');
  const [rankings, setRankings] = useState<PublicRankingsResponse | null>(null);
  const rankPeriodUserSelected = useRef(false);
  const rankFallbackApplied = useRef(false);

  const selectRankPeriod = (next: 'WEEK' | 'MONTH' | 'ALL_TIME') => {
    rankPeriodUserSelected.current = true;
    setRankPeriod(next);
  };

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const [loadedPosts, loadedNews, loadedRanks] = await Promise.all([
        mobileApiClient.listCommunityPosts(feedSportFilter).catch(() => []),
        mobileApiClient.listEditorialNews().catch(() => []),
        mobileApiClient.getPublicRankings(rankPeriod).catch(() => null),
      ]);
      setPosts(loadedPosts);
      setArticles(loadedNews);
      if (
        loadedRanks &&
        loadedRanks.players.length === 0 &&
        loadedRanks.venues.length === 0 &&
        rankPeriod === 'MONTH' &&
        !rankPeriodUserSelected.current &&
        !rankFallbackApplied.current
      ) {
        rankFallbackApplied.current = true;
        setRankPeriod('ALL_TIME');
        return;
      }
      setRankings(loadedRanks);

      if (isAuthenticated) {
        const feed = await mobileApiClient
          .getAccountNotifications(false, 0, 8)
          .catch(() => ({ items: [], unreadCount: 0 }));
        setLiveInbox(feed.items || []);
      } else {
        setLiveInbox([]);
      }
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, rankPeriod, feedSportFilter]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed, isEn]);

  const handleCreatePost = async () => {
    if (!isAuthenticated) {
      onOpenLogin?.();
      return;
    }
    if (!postTitle.trim() || !postBody.trim()) return;
    setPosting(true);
    try {
      const created = await mobileApiClient.createCommunityPost({
        postType,
        sportCode: postSport,
        title: postTitle.trim(),
        body: postBody.trim(),
        districtArea: postArea.trim() || undefined,
        playTimeText: postTime.trim() || undefined,
        slotsNeeded: postType === 'EXPERIENCE_SHARE' ? 0 : 2,
      });
      setPosts((prev) => [created, ...prev]);
      setPostTitle('');
      setPostBody('');
      setPostArea('');
      setPostTime('');
      setShowComposer(false);
    } catch {
      // keep form so user can adjust
    } finally {
      setPosting(false);
    }
  };

  const handleReact = async (postId: string, reaction: 'LIKE' | 'FIRE' | 'LOVE') => {
    if (!isAuthenticated) {
      onOpenLogin?.();
      return;
    }
    triggerHaptic('light');
    try {
      const updated = await mobileApiClient.reactCommunityPost(postId, reaction);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                likeCount: updated.likeCount,
                fireCount: updated.fireCount,
                loveCount: updated.loveCount,
                viewerReaction: updated.viewerReaction,
              }
            : p
        )
      );
    } catch {
      // ignore
    }
  };

  const handleReportPost = async (postId: string) => {
    if (!isAuthenticated) {
      onOpenLogin?.();
      return;
    }
    try {
      await mobileApiClient.submitContentReport({
        targetType: 'POST',
        targetId: postId,
        reasonCode: 'SPAM_OR_INAPPROPRIATE',
      });
      setHubNotice(t('community.reportSubmitted'));
    } catch {
      // ignore
    }
  };

  const toggleComments = async (postId: string) => {
    triggerHaptic('selection');
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    if (expandedPostId === postId) {
      setExpandedPostId(null);
      return;
    }
    setExpandedPostId(postId);
    if (!commentsByPost[postId]) {
      const rows = await mobileApiClient.listPostComments(postId).catch(() => []);
      setCommentsByPost((prev) => ({ ...prev, [postId]: rows }));
    }
  };

  const submitComment = async (postId: string) => {
    if (!isAuthenticated) {
      onOpenLogin?.();
      return;
    }
    if (!commentDraft.trim()) return;
    try {
      const added = await mobileApiClient.addPostComment(postId, commentDraft.trim());
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] || []), added],
      }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentCount: (p.commentCount || 0) + 1 } : p))
      );
      setCommentDraft('');
    } catch {
      // ignore
    }
  };

  const isAdmin = isAuthenticated && activeRole === 'ADMIN';

  const handlePublish = () => {
    if (!isAdmin || !newTitle.trim() || !newSummary.trim()) return;
    onPublishAnnouncement({
      venueName: t('community.systemVenue'),
      city: t('community.nationwide'),
      audience: 'ALL_USERS',
      category: 'SYSTEM_UPDATE',
      severity: 'IMPORTANT',
      title: newTitle.trim(),
      summary: newSummary.trim(),
      effectiveWindow: t('community.effectiveNow'),
    });
    setNewTitle('');
    setNewSummary('');
  };

  return (
    <View style={styles.root}>
      {/* Sub-navigation bar */}
      <View style={styles.subNavWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subNav}
        >
          <PillChip
            label={t('community.tabCommunity')}
            icon="people-outline"
            active={subTab === 'COMMUNITY'}
            onPress={() => setSubTab('COMMUNITY')}
          />
          <PillChip
            label={t('community.tabAnnouncements')}
            icon="notifications-outline"
            active={subTab === 'ANNOUNCEMENTS'}
            onPress={() => setSubTab('ANNOUNCEMENTS')}
          />
          <PillChip
            label={t('community.tabNews')}
            icon="newspaper-outline"
            active={subTab === 'NEWS'}
            onPress={() => setSubTab('NEWS')}
          />
          <PillChip
            label={t('community.tabRankings')}
            icon="trophy-outline"
            active={subTab === 'RANKINGS'}
            onPress={() => setSubTab('RANKINGS')}
          />
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void loadFeed()}
            tintColor={COLORS.forest}
          />
        }
      >
        {/* ==================== 1. COMMUNITY HUB ==================== */}
        {subTab === 'COMMUNITY' ? (
          <View style={styles.stack}>
            <AmbientVideoBox
              mp4Uri={resolveMediaUrl('/videos/showcase-community.mp4')}
              posterUri={resolveMediaUrl('/videos/poster-community-live.jpg')}
              showPlayToggle
              style={styles.communityVideoHero}
            >
              <LinearGradient
                colors={['rgba(6,23,16,0.28)', 'rgba(6,23,16,0.72)', 'rgba(6,23,16,0.95)']}
                locations={[0, 0.54, 1]}
                style={styles.communityVideoScrim}
              >
                <View style={styles.bannerTopPill}>
                  <PulseDot color={COLORS.mint} size={5} />
                  <Text style={styles.bannerEyebrow}>
                    {t('community.heroEyebrow')}
                  </Text>
                </View>

                <View style={styles.bannerBottomGroup}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.bannerTitle}>
                      {t('community.heroTitle')}
                    </Text>
                    <Text style={styles.bannerSub}>
                      {t('community.heroSubtitle', { count: posts.length })}
                    </Text>
                  </View>

                  <PrimaryButton
                    label={
                      showComposer
                        ? t('community.collapseBtn')
                        : t('community.createPostBtn')
                    }
                    icon={showComposer ? 'close' : 'create-outline'}
                    onPress={() => {
                      if (!isAuthenticated) {
                        onOpenLogin?.();
                        return;
                      }
                      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                      setShowComposer((v) => !v);
                    }}
                    variant="mint"
                    compact
                  />
                </View>
              </LinearGradient>
            </AmbientVideoBox>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {['ALL', 'PICKLEBALL', 'BADMINTON', 'TENNIS', 'FOOTBALL', 'BASKETBALL'].map((sp) => (
                <PillChip
                  key={sp}
                  label={sp === 'ALL' ? t('community.allSports') : sp}
                  active={feedSportFilter === sp}
                  onPress={() => setFeedSportFilter(sp)}
                />
              ))}
            </ScrollView>

            {hubNotice ? (
              <View style={styles.card}>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: COLORS.forest }}>
                  ✓ {hubNotice}
                </Text>
              </View>
            ) : null}

            {showComposer ? (
              <FadeSlideIn delay={15}>
                <View style={styles.card}>
                  <Text style={styles.cardHeading}>
                    {t('community.createPostTitle')}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {(
                      [
                        'EXPERIENCE_SHARE',
                        'RECRUIT_PLAYERS',
                        'FIND_OPPONENT',
                        'FIND_COURT',
                      ] as const
                    ).map((ptId) => (
                      <PillChip
                        key={ptId}
                        label={t(`community.postTypes.${ptId}`)}
                        active={postType === ptId}
                        onPress={() => setPostType(ptId)}
                      />
                    ))}
                  </ScrollView>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {['PICKLEBALL', 'BADMINTON', 'TENNIS', 'FOOTBALL'].map((sp) => (
                      <PillChip
                        key={sp}
                        label={sp}
                        active={postSport === sp}
                        onPress={() => setPostSport(sp)}
                      />
                    ))}
                  </ScrollView>
                  <TextInput
                    value={postTitle}
                    onChangeText={setPostTitle}
                    placeholder={t('community.postTitlePlaceholder')}
                    placeholderTextColor={COLORS.subtleText}
                    style={styles.input}
                  />
                <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                  <TextInput
                    value={postArea}
                    onChangeText={setPostArea}
                    placeholder={t('community.areaPlaceholder')}
                    placeholderTextColor={COLORS.subtleText}
                    style={[styles.input, { flex: 1 }]}
                  />
                  <TextInput
                    value={postTime}
                    onChangeText={setPostTime}
                    placeholder={t('community.playTimePlaceholder')}
                    placeholderTextColor={COLORS.subtleText}
                    style={[styles.input, { flex: 1 }]}
                  />
                </View>
                <TextInput
                  value={postBody}
                  onChangeText={setPostBody}
                  placeholder={t('community.contentPlaceholder')}
                  placeholderTextColor={COLORS.subtleText}
                  multiline
                  style={[styles.input, { minHeight: 78, textAlignVertical: 'top' }]}
                />
                <PrimaryButton
                  label={
                    posting
                      ? t('community.posting')
                      : t('community.createPostBtn')
                  }
                  icon="paper-plane-outline"
                  onPress={() => void handleCreatePost()}
                  disabled={posting || !postTitle.trim() || !postBody.trim()}
                  variant="forest"
                />
              </View>
              </FadeSlideIn>
            ) : null}

            {posts.length === 0 && !loading ? (
              <View style={styles.emptyCard}>
                <Ionicons name="people-outline" size={28} color={COLORS.muted} />
                <Text style={styles.emptyText}>
                  {t('community.noPosts')}
                </Text>
              </View>
            ) : (
              posts.map((post) => {
                const commentsOpen = expandedPostId === post.id;
                const postComments = commentsByPost[post.id] || [];
                return (
                  <View key={post.id} style={styles.card}>
                    <View style={styles.postHeader}>
                      <Pressable accessibilityRole="link" disabled={!onOpenUserProfile} onPress={() => onOpenUserProfile?.(post.authorId)} accessibilityLabel={post.authorName}>
                        <CommunityAuthorAvatar name={post.authorName} uri={post.authorAvatarUrl} />
                      </Pressable>
                      <View style={{ flex: 1 }}>
                        <Pressable accessibilityRole="link" disabled={!onOpenUserProfile} onPress={() => onOpenUserProfile?.(post.authorId)}><Text style={styles.authorName}>{post.authorName}</Text></Pressable>
                        <Text style={styles.postTime}>
                          {post.publishedAt || post.createdAt
                            ? formatDateTimeVi((post.publishedAt || post.createdAt)!)
                            : ''}
                        </Text>
                      </View>
                      {post.sportCode ? (
                        <View style={styles.sportBadge}>
                          <Text style={styles.sportBadgeText}>{post.sportCode}</Text>
                        </View>
                      ) : null}
                    </View>

                    <Text style={styles.postTitle}>{post.title}</Text>
                    <Text style={styles.postBody}>{post.body}</Text>

                    {(post.districtArea || post.playTimeText || post.skillLevel || post.slotsNeeded) ? (
                      <View style={styles.metaChipsRow}>
                        {post.districtArea ? (
                          <View style={styles.metaChip}>
                            <Ionicons name="location-outline" size={12} color={COLORS.forest} />
                            <Text style={styles.metaChipText}>{post.districtArea}</Text>
                          </View>
                        ) : null}
                        {post.playTimeText ? (
                          <View style={styles.metaChip}>
                            <Ionicons name="time-outline" size={12} color={COLORS.forest} />
                            <Text style={styles.metaChipText}>{post.playTimeText}</Text>
                          </View>
                        ) : null}
                        {post.skillLevel ? (
                          <View style={styles.metaChip}>
                            <Ionicons name="ribbon-outline" size={12} color={COLORS.sky} />
                            <Text style={styles.metaChipText}>Skill {post.skillLevel}</Text>
                          </View>
                        ) : null}
                        {post.slotsNeeded ? (
                          <View style={styles.metaChip}>
                            <Ionicons name="person-add-outline" size={12} color={COLORS.coral} />
                            <Text style={[styles.metaChipText, { color: COLORS.coral }]}>
                              {t('community.joinedCount', { filled: post.slotsFilled ?? 0, needed: post.slotsNeeded })}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    <View style={styles.reactionBar}>
                      <Pressable
                        onPress={() => void handleReact(post.id, 'LIKE')}
                        style={styles.reactionBtn}
                      >
                        <Ionicons
                          name={post.viewerReaction === 'LIKE' ? 'thumbs-up' : 'thumbs-up-outline'}
                          size={14}
                          color={post.viewerReaction === 'LIKE' ? COLORS.forest : COLORS.muted}
                        />
                        <Text style={styles.reactionCount}>{post.likeCount || 0}</Text>
                      </Pressable>

                      <Pressable
                        onPress={() => void handleReact(post.id, 'FIRE')}
                        style={styles.reactionBtn}
                      >
                        <Ionicons
                          name={post.viewerReaction === 'FIRE' ? 'flame' : 'flame-outline'}
                          size={14}
                          color={post.viewerReaction === 'FIRE' ? COLORS.coral : COLORS.muted}
                        />
                        <Text style={styles.reactionCount}>{post.fireCount || 0}</Text>
                      </Pressable>

                      <Pressable
                        onPress={() => void handleReportPost(post.id)}
                        style={styles.reactionBtn}
                        hitSlop={6}
                      >
                        <Ionicons name="flag-outline" size={13} color={COLORS.muted} />
                      </Pressable>

                      <Pressable
                        onPress={() => void toggleComments(post.id)}
                        style={[styles.reactionBtn, { marginLeft: 'auto' }]}
                      >
                        <Ionicons name="chatbubble-outline" size={14} color={COLORS.sky} />
                        <Text style={[styles.reactionCount, { color: COLORS.sky }]}>
                          {t('community.commentsCount', { count: post.commentCount || 0 })}
                        </Text>
                      </Pressable>
                    </View>

                    {commentsOpen ? (
                      <View style={styles.commentsBox}>
                        {postComments.map((c) => (
                          <View key={c.id} style={styles.commentItem}>
                            <Text style={styles.commentAuthor}>{c.authorName}</Text>
                            <Text style={styles.commentBody}>{c.body}</Text>
                          </View>
                        ))}
                        <View style={styles.commentInputRow}>
                          <TextInput
                            value={commentDraft}
                            onChangeText={setCommentDraft}
                            placeholder={t('community.commentPlaceholder')}
                            placeholderTextColor={COLORS.subtleText}
                            style={[styles.input, { flex: 1, height: 38 }]}
                          />
                          <Pressable
                            onPress={() => void submitComment(post.id)}
                            style={styles.sendCircle}
                          >
                            <Ionicons name="send" size={14} color={COLORS.mint} />
                          </Pressable>
                        </View>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        {/* ==================== 2. ANNOUNCEMENTS & AUTHENTICATED INBOX ==================== */}
        {subTab === 'ANNOUNCEMENTS' ? (
          <View style={styles.stack}>
            {/* Personal User Inbox: ONLY shown when logged in, never hardcoded fake messages */}
            {isAuthenticated ? (
              <View style={styles.inboxCard}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="notifications" size={16} color={COLORS.mint} />
                  <Text style={styles.inboxHeading}>{t('community.inboxLive')}</Text>
                </View>
                {liveInbox.length === 0 ? (
                  <Text style={styles.inboxEmptyText}>
                    {t('community.noPersonalAlerts')}
                  </Text>
                ) : (
                  liveInbox.map((item) => (
                    <View key={item.id} style={styles.inboxRow}>
                      <Text style={styles.inboxTitle}>{item.title}</Text>
                      <Text style={styles.inboxBody}>{item.body}</Text>
                      <Text style={styles.inboxTime}>{formatDateTimeVi(item.createdAt)}</Text>
                    </View>
                  ))
                )}
              </View>
            ) : (
              <View style={styles.card}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="lock-closed-outline" size={18} color={COLORS.forest} />
                  <Text style={styles.cardHeading}>
                    {t('community.personalAlertsTitle')}
                  </Text>
                </View>
                <Text style={styles.postBody}>
                  {t('community.personalAlertsBody')}
                </Text>
                {onOpenLogin ? (
                  <PrimaryButton
                    label={t('community.signInBtn')}
                    icon="log-in-outline"
                    onPress={onOpenLogin}
                    variant="forest"
                    compact
                  />
                ) : null}
              </View>
            )}

            {isAdmin ? (
              <View style={styles.card}>
                <Text style={styles.cardHeading}>{t('community.adminBoxTitle')}</Text>
                <TextInput
                  value={newTitle}
                  onChangeText={setNewTitle}
                  placeholder={t('community.titlePlaceholder')}
                  placeholderTextColor={COLORS.subtleText}
                  style={styles.input}
                />
                <TextInput
                  value={newSummary}
                  onChangeText={setNewSummary}
                  placeholder={t('community.bodyPlaceholder')}
                  placeholderTextColor={COLORS.subtleText}
                  multiline
                  style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
                />
                <PrimaryButton
                  label={t('community.publishBtn')}
                  icon="megaphone-outline"
                  onPress={handlePublish}
                  variant="forest"
                  compact
                />
              </View>
            ) : null}

            {/* Public System & Venue Announcements */}
            {announcements.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="megaphone-outline" size={26} color={COLORS.muted} />
                <Text style={styles.emptyText}>
                  {t('community.noSystemNotices')}
                </Text>
              </View>
            ) : (
              announcements.map((ann) => (
                <View key={ann.id} style={styles.card}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={styles.sportBadge}>
                      <Text style={styles.sportBadgeText}>{ann.venueName}</Text>
                    </View>
                    <Text style={styles.postTime}>{ann.publishedAt}</Text>
                  </View>
                  <Text style={styles.postTitle}>{ann.title}</Text>
                  <Text style={styles.postBody}>{ann.summary}</Text>
                  {ann.effectiveWindow ? (
                    <Text style={styles.effectiveText}>
                      {t('community.effectivePrefix')}: {ann.effectiveWindow}
                    </Text>
                  ) : null}
                </View>
              ))
            )}
          </View>
        ) : null}

        {/* ==================== 3. EDITORIAL NEWS ==================== */}
        {subTab === 'NEWS' ? (
          <View style={styles.stack}>
            {articles.length === 0 && loading ? (
              <ActivityIndicator color={COLORS.forest} style={{ marginTop: 24 }} />
            ) : (
              articles.map((art) => {
                const expanded = expandedArticleSlug === art.slug;
                return (
                  <SpringPressable
                    key={art.id}
                    haptic="selection"
                    scaleTo={0.985}
                    onPress={() => {
                      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                      setExpandedArticleSlug(expanded ? null : art.slug);
                    }}
                    style={styles.articleCard}
                  >
                    {art.coverImageUrl ? (
                      <Image
                        source={{ uri: resolveMediaUrl(art.coverImageUrl) }}
                        resizeMode="cover"
                        style={styles.articleImage}
                      />
                    ) : null}
                    <View style={styles.articleBody}>
                      <View style={styles.articleMetaRow}>
                        <Text style={styles.articleCat}>{art.categoryLabel}</Text>
                        <Text style={styles.postTime}>
                          {art.publishedDate} • {t('community.minutesRead', { min: art.readMinutes })}
                        </Text>
                      </View>
                      <Text style={styles.postTitle}>{art.title}</Text>
                      <Text style={styles.postBody}>{art.sapo}</Text>

                      {expanded ? (
                        <View style={styles.articleExpanded}>
                          {art.pullQuote ? (
                            <View style={styles.quoteBlock}>
                              <Text style={styles.quoteText}>“{art.pullQuote}”</Text>
                            </View>
                          ) : null}
                          {(art.keyTakeaways || []).map((k, idx) => (
                            <View key={idx} style={{ flexDirection: 'row', gap: 6 }}>
                              <Ionicons name="checkmark-circle" size={15} color={COLORS.forest} />
                              <Text style={[styles.postBody, { flex: 1 }]}>{k}</Text>
                            </View>
                          ))}
                          {(art.sections || []).map((sec, idx) => (
                            <View key={idx} style={{ gap: 4, marginTop: 4 }}>
                              {sec.heading ? (
                                <Text style={styles.cardHeading}>{sec.heading}</Text>
                              ) : null}
                              {(sec.paragraphs || (sec.body ? [sec.body] : [])).map((p, pIdx) => (
                                <Text key={pIdx} style={styles.postBody}>
                                  {p}
                                </Text>
                              ))}
                            </View>
                          ))}
                        </View>
                      ) : null}

                      <View style={styles.readMoreRow}>
                        <Text style={styles.readMoreText}>
                          {expanded
                            ? t('community.collapseArticle')
                            : t('community.readFullArticle')}
                        </Text>
                        <Ionicons
                          name={expanded ? 'chevron-up' : 'chevron-down'}
                          size={14}
                          color={COLORS.forest}
                        />
                      </View>
                    </View>
                  </SpringPressable>
                );
              })
            )}
          </View>
        ) : null}

        {/* ==================== 4. HALL OF FAME & LIVE RANKINGS ==================== */}
        {subTab === 'RANKINGS' ? (
          <View style={styles.stack}>
            {(() => {
              const myHandle = computeMaskedPlayerHandle(currentUser?.userId, currentUser?.username);
              const allItems =
                rankScope === 'VENUES'
                  ? (rankings?.venues || []).map((v, idx) => ({
                      key: v.venueId,
                      rank: idx + 1,
                      name: v.name,
                      bookings: v.bookings ?? 0,
                      checkIns: v.checkIns ?? 0,
                      minutes: 0,
                      isMe: false,
                      onPress: () => onOpenLessorShop(v.venueId),
                    }))
                  : (rankings?.players || []).map((u, idx) => {
                      const displayName = u.name || u.fullName || u.displayName || `Player #${idx + 1}`;
                      return {
                        key: `${u.userId || idx}-${displayName}`,
                        rank: idx + 1,
                        name: displayName,
                        bookings: u.bookings ?? 0,
                        checkIns: u.checkIns ?? 0,
                        minutes: u.minutes ?? 0,
                        isMe: Boolean(myHandle && displayName === myHandle),
                        onPress: u.userId && onOpenUserProfile ? () => onOpenUserProfile(u.userId!) : undefined,
                      };
                    });

              const searchTerm = rankSearch.trim().toLowerCase();
              const filteredItems = searchTerm
                ? allItems.filter((item) => item.name.toLowerCase().includes(searchTerm))
                : allItems;
              const totalCheckIns = allItems.reduce((sum, item) => sum + item.checkIns, 0);
              const myItem = rankScope === 'PLAYERS' ? allItems.find((item) => item.isMe) ?? null : null;
              const activePeriodTitle =
                rankPeriod === 'WEEK'
                  ? t('community.thisWeek')
                  : rankPeriod === 'MONTH'
                    ? t('community.thisMonth')
                    : t('community.allTime');

              const podiumSlots: Array<{ rank: 1 | 2 | 3; item: (typeof allItems)[number] | null; color: string; height: number }> =
                allItems.length > 0
                  ? [
                      { rank: 2, item: allItems[1] ?? null, color: '#94A3B8', height: 84 },
                      { rank: 1, item: allItems[0] ?? null, color: '#F59E0B', height: 108 },
                      { rank: 3, item: allItems[2] ?? null, color: '#D97706', height: 72 },
                    ]
                  : [];

              return (
                <>
                  {/* 1. Curved Brand Emerald Leaderboard Hero */}
                  <FadeSlideIn delay={20}>
                    <LinearGradient
                      colors={['#0E2B1D', '#16422C', '#1E563A']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.rankingsHeroCard}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.bannerTopPill}>
                          <PulseDot color={COLORS.mint} size={5} />
                          <Text style={styles.bannerEyebrow} numberOfLines={1}>
                            {t('community.leaderboardEyebrow')}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => {
                            triggerHaptic('selection');
                            void loadFeed();
                          }}
                          hitSlop={8}
                          style={styles.rankRefreshBtn}
                        >
                          <Ionicons name="refresh" size={14} color={COLORS.mint} />
                        </Pressable>
                      </View>

                      <View style={styles.rankHeroCenter}>
                        <View style={styles.rankTrophyCrest}>
                          <Ionicons name="trophy" size={26} color="#451A03" />
                        </View>
                        <Text style={styles.rankingsHeroTitle} numberOfLines={2}>
                          {t('community.leaderboardTitle')}
                        </Text>
                        <Text style={styles.rankPeriodCaption}>
                          {activePeriodTitle}
                          {rankings?.since && rankings?.until
                            ? ` · ${rankings.since.slice(0, 10)} → ${rankings.until.slice(0, 10)}`
                            : ''}
                        </Text>

                        <View style={styles.rankHeroStatsRow}>
                          <View style={[styles.rankHeroStatPill, { backgroundColor: '#FEF3C7' }]}>
                            <Ionicons name="checkmark-circle" size={13} color="#92400E" />
                            <Text style={[styles.rankHeroStatText, { color: '#92400E' }]}>
                              {t('community.totalCheckInsChip', { count: totalCheckIns })}
                            </Text>
                          </View>
                          <View style={[styles.rankHeroStatPill, { backgroundColor: COLORS.mint }]}>
                            <Ionicons
                              name={rankScope === 'PLAYERS' ? 'people' : 'business'}
                              size={13}
                              color={COLORS.forestDark}
                            />
                            <Text style={[styles.rankHeroStatText, { color: COLORS.forestDark }]}>
                              {t(
                                rankScope === 'PLAYERS'
                                  ? 'community.participantsChipPlayers'
                                  : 'community.participantsChipVenues',
                                { count: allItems.length }
                              )}
                            </Text>
                          </View>
                        </View>
                      </View>

                      {/* Scope Segmented Control */}
                      <View style={styles.rankSegmentGroup}>
                        <Pressable
                          onPress={() => {
                            triggerHaptic('selection');
                            setRankScope('PLAYERS');
                          }}
                          style={[
                            styles.rankSegmentBtn,
                            rankScope === 'PLAYERS' && styles.rankSegmentBtnActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.rankSegmentText,
                              rankScope === 'PLAYERS' && styles.rankSegmentTextActive,
                            ]}
                          >
                            {t('community.topUsers')}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            triggerHaptic('selection');
                            setRankScope('VENUES');
                          }}
                          style={[
                            styles.rankSegmentBtn,
                            rankScope === 'VENUES' && styles.rankSegmentBtnActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.rankSegmentText,
                              rankScope === 'VENUES' && styles.rankSegmentTextActive,
                            ]}
                          >
                            {t('community.topLessors')}
                          </Text>
                        </Pressable>
                      </View>
                    </LinearGradient>
                  </FadeSlideIn>

                  {/* 2. Top Ranking Podium */}
                  <FadeSlideIn delay={60}>
                    <View style={styles.rankSectionBlock}>
                      <Text style={styles.rankSectionTitle}>{t('community.topRanking')}</Text>
                      {podiumSlots.length === 0 ? (
                        <View style={styles.emptyCard}>
                          <Ionicons name="trophy-outline" size={30} color={COLORS.forest} />
                          <Text style={styles.emptyText}>{t('community.leaderboardEmpty')}</Text>
                          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                            {rankPeriod !== 'ALL_TIME' ? (
                              <Pressable
                                onPress={() => selectRankPeriod('ALL_TIME')}
                                style={styles.emptySecondaryBtn}
                              >
                                <Text style={styles.emptySecondaryBtnText}>
                                  {t('community.viewAllTimeCta')}
                                </Text>
                              </Pressable>
                            ) : null}
                            {onBrowseCourts ? (
                              <Pressable onPress={onBrowseCourts} style={styles.emptyPrimaryBtn}>
                                <Text style={styles.emptyPrimaryBtnText}>
                                  {t('community.bookNowCta')}
                                </Text>
                              </Pressable>
                            ) : null}
                          </View>
                        </View>
                      ) : (
                        <View style={styles.podiumStageCard}>
                          <View style={styles.podiumRow}>
                            {podiumSlots.map((slot) => {
                              if (!slot.item) {
                                return (
                                  <View key={`open-${slot.rank}`} style={styles.podiumCol}>
                                    <View style={styles.podiumOpenAvatar}>
                                      <Text style={styles.podiumOpenText}>#{slot.rank}</Text>
                                    </View>
                                    <Text style={styles.podiumOpenLabel} numberOfLines={2}>
                                      {t('community.openSpot', { rank: slot.rank })}
                                    </Text>
                                    <View
                                      style={[
                                        styles.podiumPedestal,
                                        styles.podiumPedestalOpen,
                                        { height: slot.height },
                                      ]}
                                    />
                                  </View>
                                );
                              }
                              const tone = getRankingAvatarTone(slot.item.name);
                              const isFirst = slot.rank === 1;
                              return (
                                <Pressable
                                  key={slot.item.key}
                                  onPress={slot.item.onPress}
                                  style={styles.podiumCol}
                                >
                                  <View
                                    style={[
                                      styles.podiumAvatar,
                                      {
                                        backgroundColor: tone.bg,
                                        borderColor: slot.color,
                                      },
                                      isFirst && styles.podiumAvatarGold,
                                    ]}
                                  >
                                    <Text style={[styles.podiumAvatarText, { color: tone.text }]}>
                                      {getRankingInitials(slot.item.name)}
                                    </Text>
                                    <View style={[styles.podiumMedalTag, { backgroundColor: slot.color }]}>
                                      <Text style={styles.podiumMedalText}>#{slot.rank}</Text>
                                    </View>
                                  </View>
                                  <Text style={styles.podiumName} numberOfLines={2}>
                                    {slot.item.name}
                                  </Text>
                                  <Text style={styles.podiumScore} numberOfLines={1}>
                                    {t('community.totalCheckInsChip', { count: slot.item.checkIns })}
                                  </Text>
                                  <View
                                    style={[
                                      styles.podiumPedestal,
                                      {
                                        height: slot.height,
                                        backgroundColor:
                                          slot.rank === 1
                                            ? '#FEF3C7'
                                            : slot.rank === 2
                                              ? '#F1F5F9'
                                              : '#FFEDD5',
                                        borderColor: slot.color,
                                      },
                                    ]}
                                  >
                                    <Ionicons
                                      name={isFirst ? 'trophy' : 'medal'}
                                      size={isFirst ? 20 : 17}
                                      color={slot.color}
                                    />
                                    <Text style={styles.podiumBookings} numberOfLines={1}>
                                      {t('community.slotsCount', { count: slot.item.bookings })}
                                    </Text>
                                  </View>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>
                      )}
                    </View>
                  </FadeSlideIn>

                  {/* 3. My Ranking / Leading Venue Highlight Bar */}
                  <FadeSlideIn delay={90}>
                    <View style={styles.rankSectionBlock}>
                      <Text style={styles.rankSectionTitle}>
                        {rankScope === 'PLAYERS'
                          ? t('community.myRanking')
                          : t('community.leadingVenue')}
                      </Text>
                      <View style={styles.myRankCard}>
                        {rankScope === 'PLAYERS' ? (
                          isAuthenticated && currentUser ? (
                            myItem ? (
                              <>
                                <View style={styles.myRankLeft}>
                                  <View style={styles.myRankPill}>
                                    <Text style={styles.myRankPillText}>#{myItem.rank}</Text>
                                  </View>
                                  <View style={styles.myRankAvatar}>
                                    <Text style={styles.myRankAvatarText}>
                                      {getRankingInitials(currentUser.fullName || myItem.name)}
                                    </Text>
                                  </View>
                                  <View style={{ flex: 1 }}>
                                    <Text style={styles.myRankName} numberOfLines={1}>
                                      {currentUser.fullName || myItem.name} · {t('community.youBadge')}
                                    </Text>
                                    <Text style={styles.myRankSub} numberOfLines={1}>
                                      {myItem.name}
                                    </Text>
                                  </View>
                                </View>
                                <View style={{ alignItems: 'flex-end' }}>
                                  <Text style={styles.myRankScore}>
                                    {t('community.totalCheckInsChip', { count: myItem.checkIns })}
                                  </Text>
                                  <Text style={styles.myRankSub}>
                                    {t('community.hoursPlayed', {
                                      value: Math.round(myItem.minutes / 6) / 10,
                                    })}
                                  </Text>
                                </View>
                              </>
                            ) : (
                              <>
                                <View style={styles.myRankLeft}>
                                  <View style={styles.myRankPill}>
                                    <Text style={styles.myRankPillText}>#—</Text>
                                  </View>
                                  <View style={{ flex: 1 }}>
                                    <Text style={styles.myRankName} numberOfLines={1}>
                                      {currentUser.fullName || currentUser.username}
                                    </Text>
                                    <Text style={styles.myRankSub} numberOfLines={2}>
                                      {t('community.myRankUnranked')}
                                    </Text>
                                  </View>
                                </View>
                                {onBrowseCourts ? (
                                  <Pressable onPress={onBrowseCourts} style={styles.myRankCta}>
                                    <Text style={styles.myRankCtaText}>{t('community.bookNowCta')}</Text>
                                  </Pressable>
                                ) : null}
                              </>
                            )
                          ) : (
                            <>
                              <View style={styles.myRankLeft}>
                                <View style={styles.myRankPill}>
                                  <Text style={styles.myRankPillText}>#?</Text>
                                </View>
                                <Text style={[styles.myRankSub, { flex: 1 }]} numberOfLines={2}>
                                  {t('community.myRankGuest')}
                                </Text>
                              </View>
                              {onOpenLogin ? (
                                <Pressable onPress={onOpenLogin} style={styles.myRankCta}>
                                  <Text style={styles.myRankCtaText}>{t('community.signInBtn')}</Text>
                                </Pressable>
                              ) : null}
                            </>
                          )
                        ) : allItems[0] ? (
                          <>
                            <View style={styles.myRankLeft}>
                              <View style={[styles.myRankPill, { backgroundColor: '#F59E0B' }]}>
                                <Text style={[styles.myRankPillText, { color: '#451A03' }]}>#1</Text>
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.myRankName} numberOfLines={1}>
                                  {allItems[0].name}
                                </Text>
                                <Text style={styles.myRankSub} numberOfLines={1}>
                                  {t('community.bookingsAndCheckins', {
                                    bookings: allItems[0].bookings,
                                    checkIns: allItems[0].checkIns,
                                  })}
                                </Text>
                              </View>
                            </View>
                            <Pressable onPress={allItems[0].onPress} style={styles.myRankCta}>
                              <Ionicons name="arrow-forward" size={14} color={COLORS.forestDark} />
                            </Pressable>
                          </>
                        ) : (
                          <Text style={styles.myRankSub}>{t('community.leaderboardEmpty')}</Text>
                        )}
                      </View>
                    </View>
                  </FadeSlideIn>

                  {/* 4. All Ranking Controls & Cards */}
                  <View style={styles.rankSectionBlock}>
                    <Text style={styles.rankSectionTitle}>{t('community.allRanking')}</Text>

                    <View style={styles.rankPeriodRow}>
                      {(['WEEK', 'MONTH', 'ALL_TIME'] as const).map((pKey) => {
                        const active = rankPeriod === pKey;
                        const label =
                          pKey === 'WEEK'
                            ? t('community.thisWeek')
                            : pKey === 'MONTH'
                              ? t('community.thisMonth')
                              : t('community.allTime');
                        return (
                          <Pressable
                            key={pKey}
                            onPress={() => selectRankPeriod(pKey)}
                            style={[styles.allPeriodChip, active && styles.allPeriodChipActive]}
                          >
                            <Text
                              style={[
                                styles.allPeriodChipText,
                                active && styles.allPeriodChipTextActive,
                              ]}
                            >
                              {label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    <View style={styles.rankSearchWrap}>
                      <Ionicons name="search" size={15} color={COLORS.muted} />
                      <TextInput
                        value={rankSearch}
                        onChangeText={setRankSearch}
                        placeholder={
                          rankScope === 'PLAYERS'
                            ? t('community.searchPlaceholderPlayers')
                            : t('community.searchPlaceholderVenues')
                        }
                        placeholderTextColor={COLORS.subtleText}
                        style={styles.rankSearchInput}
                      />
                      {rankSearch ? (
                        <Pressable onPress={() => setRankSearch('')} hitSlop={8}>
                          <Ionicons name="close-circle" size={16} color={COLORS.muted} />
                        </Pressable>
                      ) : null}
                    </View>

                    {filteredItems.length === 0 ? (
                      <View style={styles.emptyCard}>
                        <Text style={styles.emptyText}>{t('community.leaderboardEmpty')}</Text>
                      </View>
                    ) : (
                      <View style={{ gap: 8 }}>
                        {filteredItems.map((row) => {
                          const pct =
                            row.bookings > 0
                              ? Math.min(100, Math.round((row.checkIns / row.bookings) * 100))
                              : 100;
                          const tone = getRankingAvatarTone(row.name);
                          return (
                            <Pressable
                              key={row.key}
                              onPress={row.onPress}
                              style={[styles.rankCardItem, row.isMe && styles.rankCardItemMe]}
                            >
                              <View
                                style={[
                                  styles.rankNumPill,
                                  row.rank === 1 && { backgroundColor: '#FEF3C7' },
                                  row.rank === 2 && { backgroundColor: '#F1F5F9' },
                                  row.rank === 3 && { backgroundColor: '#FFEDD5' },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.rankNumText,
                                    row.rank === 1 && { color: '#B45309' },
                                    row.rank === 2 && { color: '#475569' },
                                    row.rank === 3 && { color: '#C2410C' },
                                  ]}
                                >
                                  #{row.rank}
                                </Text>
                              </View>

                              <View
                                style={[styles.rankRowAvatar, { backgroundColor: tone.bg }]}
                              >
                                <Text style={[styles.rankRowAvatarText, { color: tone.text }]}>
                                  {getRankingInitials(row.name)}
                                </Text>
                              </View>

                              <View style={{ flex: 1, gap: 4 }}>
                                <Text style={styles.authorName} numberOfLines={1}>
                                  {row.name}
                                  {row.isMe ? ` · ${t('community.youBadge')}` : ''}
                                </Text>
                                <View style={styles.rankBarTrack}>
                                  <View style={[styles.rankBarFill, { width: `${pct}%` }]} />
                                </View>
                                <Text style={styles.postTime} numberOfLines={1}>
                                  {t('community.bookingsAndCheckins', {
                                    bookings: row.bookings,
                                    checkIns: row.checkIns,
                                  })}
                                </Text>
                              </View>

                              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                                <Text style={styles.rankRatioText}>
                                  {t('community.totalCheckInsChip', { count: row.checkIns })}
                                </Text>
                                <Text style={styles.postTime}>
                                  {rankScope === 'PLAYERS'
                                    ? t('community.hoursPlayed', {
                                        value: Math.round(row.minutes / 6) / 10,
                                      })
                                    : `${pct}%`}
                                </Text>
                              </View>

                              {row.onPress ? (
                                <Ionicons name="chevron-forward" size={15} color={COLORS.forest} />
                              ) : null}
                            </Pressable>
                          );
                        })}
                      </View>
                    )}

                    {/* 5. Bottom Milestone Callout */}
                    <View style={styles.milestoneCard}>
                      <View style={styles.milestoneIconWrap}>
                        <Ionicons name="ribbon" size={16} color="#92400E" />
                      </View>
                      <Text style={styles.milestoneText}>{t('community.milestoneTip')}</Text>
                      {onBrowseCourts ? (
                        <Pressable onPress={onBrowseCourts} style={styles.milestoneBtn}>
                          <Text style={styles.milestoneBtnText}>{t('community.bookNowCta')}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                </>
              );
            })()}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  subNavWrap: {
    backgroundColor: COLORS.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    ...(SHADOWS.soft as object),
  },
  subNav: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
    gap: 8,
  },
  content: { padding: SPACING.lg, paddingBottom: 36 },
  stack: { gap: SPACING.md + 2 },
  communityVideoHero: {
    height: 204,
    borderRadius: RADII.xxl,
    overflow: 'hidden',
    backgroundColor: COLORS.forestDark,
    ...(SHADOWS.card as object),
  },
  communityVideoScrim: {
    flex: 1,
    justifyContent: 'space-between',
    padding: SPACING.lg + 2,
  },
  bannerTopPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(10, 28, 19, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(231, 247, 212, 0.28)',
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  bannerEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.mint,
    letterSpacing: 0.6,
  },
  bannerBottomGroup: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  bannerTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.white,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  bannerSub: {
    fontSize: 11.5,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.78)',
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    ...(SHADOWS.soft as object),
  },
  cardHeading: { ...TYPOGRAPHY.cardTitle, color: COLORS.ink },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.ink,
  },
  postHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm + 2 },
  authorAvatar: {
    overflow: 'hidden',
    width: 36,
    height: 36,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorPhoto: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  authorAvatarText: { color: COLORS.mint, fontSize: 12.5, fontWeight: '800' },
  authorName: { fontSize: 13.5, fontWeight: '700', color: COLORS.ink },
  postTime: { fontSize: 11, color: COLORS.muted },
  sportBadge: {
    backgroundColor: COLORS.forestSoft,
    borderRadius: RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: '#D5E5D8',
  },
  sportBadgeText: { fontSize: 10, fontWeight: '800', color: COLORS.forest },
  postTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  postBody: { ...TYPOGRAPHY.body, color: COLORS.bodyInk },
  metaChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  metaChipText: { fontSize: 11, fontWeight: '700', color: COLORS.bodyInk },
  reactionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
  },
  reactionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 2 },
  reactionCount: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  commentsBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  commentItem: { gap: 1 },
  commentAuthor: { fontSize: 11.5, fontWeight: '800', color: COLORS.ink },
  commentBody: { fontSize: 12.5, color: COLORS.bodyInk },
  commentInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  sendCircle: {
    width: 36,
    height: 36,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxCard: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xxl,
    padding: SPACING.lg + 2,
    gap: SPACING.sm + 2,
  },
  inboxHeading: { fontSize: 13, fontWeight: '800', color: COLORS.mint },
  inboxEmptyText: { fontSize: 12.5, color: 'rgba(255,255,255,0.75)', lineHeight: 18 },
  inboxRow: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 3,
  },
  inboxTitle: { fontSize: 13, fontWeight: '700', color: COLORS.white },
  inboxBody: { fontSize: 12, color: 'rgba(255,255,255,0.82)', lineHeight: 17 },
  inboxTime: { fontSize: 10.5, color: COLORS.mint },
  effectiveText: { fontSize: 11.5, fontWeight: '700', color: COLORS.forest },
  articleCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xxl,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    ...(SHADOWS.card as object),
  },
  articleImage: { width: '100%', height: 168, backgroundColor: COLORS.forestDark },
  articleBody: { padding: SPACING.lg, gap: 8 },
  articleMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  articleCat: { fontSize: 11, fontWeight: '800', color: COLORS.coral },
  articleExpanded: {
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    gap: 8,
  },
  quoteBlock: {
    borderLeftWidth: 3,
    borderLeftColor: COLORS.forest,
    backgroundColor: COLORS.forestSoft,
    padding: SPACING.md,
    borderRadius: RADII.sm,
  },
  quoteText: { fontSize: 13, fontStyle: 'italic', fontWeight: '600', color: COLORS.forestDark },
  readMoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  readMoreText: { fontSize: 12.5, fontWeight: '800', color: COLORS.forest },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
  },
  rankBadge: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankTopBadge: { backgroundColor: COLORS.mint },
  rankBadgeText: { fontSize: 12, fontWeight: '800', color: COLORS.muted },
  rankTopText: { color: COLORS.mintInk },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rankingsHeroCard: {
    borderRadius: RADII.xxl,
    padding: SPACING.lg + 2,
    gap: SPACING.sm + 2,
    ...(SHADOWS.card as object),
  },
  rankingsHeroTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.white,
    letterSpacing: -0.4,
  },
  rankControlsRow: {
    marginTop: 4,
  },
  rankSegmentGroup: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: RADII.pill,
    padding: 3,
    gap: 3,
  },
  rankSegmentBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  rankSegmentBtnActive: { backgroundColor: COLORS.mint },
  rankSegmentText: { fontSize: 12, fontWeight: '700', color: 'rgba(255,255,255,0.82)' },
  rankSegmentTextActive: { color: COLORS.forestDark, fontWeight: '800' },
  periodChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  periodChipActive: { backgroundColor: COLORS.white, borderColor: COLORS.white },
  periodChipText: { fontSize: 11.5, fontWeight: '700', color: COLORS.white },
  periodChipTextActive: { color: COLORS.forestDark, fontWeight: '800' },
  podiumStageCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xxl,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingTop: SPACING.xl,
    paddingHorizontal: SPACING.md,
    paddingBottom: 0,
    overflow: 'hidden',
    ...(SHADOWS.card as object),
  },
  podiumRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    gap: 8,
  },
  podiumCol: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  podiumAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.forest,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  podiumAvatarGold: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  podiumAvatarText: { color: COLORS.mint, fontSize: 14, fontWeight: '800' },
  podiumMedalTag: {
    position: 'absolute',
    bottom: -6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
  },
  podiumMedalText: { fontSize: 9.5, fontWeight: '900', color: COLORS.white },
  podiumName: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ink,
    textAlign: 'center',
    marginTop: 4,
    minHeight: 30,
  },
  podiumScore: { fontSize: 10.5, fontWeight: '700', color: COLORS.forest },
  podiumPedestal: {
    width: '100%',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    borderWidth: 1,
    borderBottomWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  podiumIcon: { fontSize: 20 },
  podiumBookings: { fontSize: 11, fontWeight: '800', color: COLORS.bodyInk },
  rankRowPro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
  },
  rankRatioText: { fontSize: 11, fontWeight: '800', color: COLORS.forest },
  rankBarTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.surfaceSoft,
    overflow: 'hidden',
  },
  rankBarFill: {
    height: '100%',
    backgroundColor: COLORS.forest,
    borderRadius: 3,
  },
  emptyCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: { fontSize: 13, color: COLORS.muted, textAlign: 'center' },
  emptyPrimaryBtn: {
    backgroundColor: COLORS.forest,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  emptyPrimaryBtnText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  emptySecondaryBtn: {
    backgroundColor: COLORS.forestSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  emptySecondaryBtnText: { color: COLORS.forest, fontSize: 12, fontWeight: '700' },
  rankRefreshBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankHeroCenter: {
    alignItems: 'center',
    paddingVertical: 6,
    gap: 4,
  },
  rankTrophyCrest: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#FBBF24',
    borderWidth: 3,
    borderColor: 'rgba(253, 230, 138, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  rankPeriodCaption: {
    fontSize: 11.5,
    color: 'rgba(231, 247, 212, 0.85)',
    textAlign: 'center',
  },
  rankHeroStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  rankHeroStatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  rankHeroStatText: { fontSize: 11.5, fontWeight: '800' },
  rankSectionBlock: { gap: 8 },
  rankSectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.ink,
    paddingHorizontal: 2,
  },
  podiumOpenAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  podiumOpenText: { fontSize: 12, fontWeight: '700', color: COLORS.subtleText },
  podiumOpenLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.subtleText,
    textAlign: 'center',
    marginTop: 4,
    minHeight: 30,
  },
  podiumPedestalOpen: {
    backgroundColor: COLORS.surfaceSoft,
    borderColor: COLORS.border,
    borderStyle: 'dashed',
  },
  myRankCard: {
    backgroundColor: COLORS.forest,
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    ...(SHADOWS.card as object),
  },
  myRankLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  myRankPill: {
    minWidth: 34,
    height: 28,
    borderRadius: 10,
    paddingHorizontal: 7,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  myRankPillText: { fontSize: 11.5, fontWeight: '900', color: COLORS.mint },
  myRankAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  myRankAvatarText: { fontSize: 12, fontWeight: '800', color: COLORS.forestDark },
  myRankName: { fontSize: 13.5, fontWeight: '800', color: COLORS.white },
  myRankSub: { fontSize: 11.5, color: 'rgba(231, 247, 212, 0.85)' },
  myRankScore: { fontSize: 13, fontWeight: '800', color: COLORS.mint },
  myRankCta: {
    backgroundColor: COLORS.mint,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  myRankCtaText: { fontSize: 11.5, fontWeight: '800', color: COLORS.forestDark },
  rankPeriodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  allPeriodChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  allPeriodChipActive: {
    backgroundColor: COLORS.forest,
    borderColor: COLORS.forest,
  },
  allPeriodChipText: { fontSize: 12, fontWeight: '700', color: COLORS.bodyInk },
  allPeriodChipTextActive: { color: COLORS.white },
  rankSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  rankSearchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.ink,
    paddingVertical: 0,
  },
  rankCardItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    paddingHorizontal: 12,
    paddingVertical: 11,
    ...(SHADOWS.soft as object),
  },
  rankCardItemMe: {
    borderColor: COLORS.forest,
    backgroundColor: COLORS.forestSoft,
  },
  rankNumPill: {
    minWidth: 34,
    height: 28,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankNumText: { fontSize: 11.5, fontWeight: '800', color: COLORS.bodyInk },
  rankRowAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankRowAvatarText: { fontSize: 12, fontWeight: '800' },
  milestoneCard: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFF4E5',
    borderWidth: 1,
    borderColor: '#F5D6A8',
    borderRadius: RADII.lg,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  milestoneIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  milestoneText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#7C3F10',
    lineHeight: 16,
  },
  milestoneBtn: {
    backgroundColor: '#92400E',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  milestoneBtnText: { fontSize: 11, fontWeight: '800', color: COLORS.white },
});
