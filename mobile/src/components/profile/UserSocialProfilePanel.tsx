import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import '@/i18n/socialProfile';
import { useSocialProfile } from '@/hooks/useSocialProfile';
import { mobileApiClient, resolveMediaUrl } from '@/services/apiClient';
import type { PersonalUserProfile, ProfileMediaKind } from '@/types/socialProfile';
import { UserSocialProfileView } from './UserSocialProfileView';

interface Props {
  userId: string;
  currentUserId: string | null;
  onChanged?: (value: PersonalUserProfile) => void;
  onOpenCommunity: () => void;
}

export function UserSocialProfilePanel({ userId, currentUserId, onChanged, onOpenCommunity }: Props) {
  const { t } = useTranslation('socialProfile');
  const model = useSocialProfile(userId, currentUserId, onChanged);
  const [pickerKind, setPickerKind] = useState<ProfileMediaKind | null>(null);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const pickerBusy = useRef(false);
  const identity = `${userId}|${currentUserId ?? ''}`;
  const activeIdentity = useRef(identity);
  activeIdentity.current = identity;
  useEffect(() => {
    activeIdentity.current = identity;
    setPickerError(null);
    setPickerKind(null);
    return () => { activeIdentity.current = ''; };
  }, [identity]);

  const pickMedia = async (kind: ProfileMediaKind) => {
    if (pickerBusy.current || model.busyMedia || !model.personal || currentUserId !== userId) return;
    pickerBusy.current = true;
    setPickerKind(kind);
    setPickerError(null);
    const expected = identity;
    try {
      let picker: typeof import('expo-image-picker');
      try { picker = await import('expo-image-picker'); }
      catch { throw new Error(t('photoPickerUnavailable')); }
      if (activeIdentity.current !== expected) return;
      const selected = await picker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: kind === 'AVATAR' ? [1, 1] : [16, 6],
        quality: 0.85,
        exif: false,
      });
      if (selected.canceled || activeIdentity.current !== expected) return;
      const asset = selected.assets?.[0];
      if (!asset?.uri) return;
      const extension = /\.([a-z0-9]+)(?:[?#]|$)/i.exec(asset.uri)?.[1]?.toLowerCase();
      const mime = asset.mimeType?.toLowerCase() || (extension === 'png' ? 'image/png' : ['jpg', 'jpeg'].includes(extension ?? '') ? 'image/jpeg' : null);
      if (mime !== 'image/jpeg' && mime !== 'image/png') throw new Error(t('errors.invalidFileType'));
      if (asset.fileSize !== undefined && asset.fileSize > 8 * 1024 * 1024) throw new Error(t('errors.fileTooLarge'));
      const file = { uri: asset.uri, name: `${kind.toLowerCase()}.${mime === 'image/png' ? 'png' : 'jpg'}`, type: mime };
      await model.media(kind, () => mobileApiClient.uploadUserProfilePhoto(kind, file));
    } catch (err) {
      if (activeIdentity.current === expected) setPickerError(err instanceof Error ? err.message : t('errors.mediaFailed'));
    } finally {
      pickerBusy.current = false;
      if (activeIdentity.current === expected) setPickerKind(null);
    }
  };

  if (model.loading || (model.profile && model.profile.id !== userId)) return <View style={s.message}><ActivityIndicator color="#16422C" /><Text style={s.muted}>{t('loading')}</Text></View>;
  if (!model.profile) return <View style={s.message}><Text accessibilityRole="alert" style={s.error}>{model.error || t('loadFailed')}</Text><Pressable accessibilityRole="button" onPress={model.retry} style={s.retry}><Text style={s.retryText}>{t('retry')}</Text></Pressable></View>;
  const resolve = (url: string | null) => url ? resolveMediaUrl(url) : null;
  const profile = { ...model.profile, avatarUrl: resolve(model.profile.avatarUrl), coverUrl: resolve(model.profile.coverUrl) };
  const personal = currentUserId === userId && model.personal?.id === userId ? { ...model.personal, avatarUrl: resolve(model.personal.avatarUrl), coverUrl: resolve(model.personal.coverUrl) } : null;
  const posts = model.posts.filter(post => personal || post.status === 'APPROVED').map(post => ({ ...post, mediaUrls: post.mediaUrls.filter(Boolean).map(url => resolveMediaUrl(url)) }));
  return <UserSocialProfileView
    profile={profile} personal={personal} posts={posts}
    nextCursor={model.nextCursor} totalPosts={model.totalPosts} loadingPosts={model.loadingPosts}
    postsError={model.postsError} saving={model.saving} busyMedia={model.busyMedia ?? pickerKind}
    error={pickerError ?? model.error}
    onSave={model.save} onPickMedia={kind => void pickMedia(kind)}
    onRemoveMedia={kind => { setPickerError(null); return model.media(kind, () => mobileApiClient.removeUserProfilePhoto(kind)); }}
    onLoadMore={model.loadMore} onRetryPosts={model.retryPosts} onOpenCommunity={onOpenCommunity}
  />;
}

const s = StyleSheet.create({
  message: { padding: 24, gap: 12, alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 20 },
  muted: { color: '#64748B', fontSize: 14 }, error: { color: '#B91C1C', fontSize: 14 },
  retry: { borderRadius: 20, paddingHorizontal: 18, paddingVertical: 10, borderWidth: 1, borderColor: '#16422C' },
  retryText: { color: '#16422C', fontWeight: '600' },
});
