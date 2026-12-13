import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, LoaderCircle, RefreshCw } from 'lucide-react';
import '@shared/i18n/socialProfile';
import { communityChatApi } from '@shared/api/communityChatApi';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { useSocialProfile } from '@shared/hooks/useSocialProfile';
import type { PersonalUserProfile } from '@shared/types/socialProfile';
import { UserSocialProfileView, type AccountSummaryInfo } from './UserSocialProfileView';

export interface UserSocialProfilePanelProps {
  userId: string;
  currentUserId: string | null;
  accountSummary?: AccountSummaryInfo | null;
  isEditing?: boolean;
  onToggleEdit?: () => void;
  syncedPersonal?: PersonalUserProfile | null;
  onPersonalLoaded?: (value: PersonalUserProfile | null) => void;
  onChanged?: (value: PersonalUserProfile) => void;
  onOpenCommunity: () => void;
}

export function UserSocialProfilePanel({
  userId,
  currentUserId,
  accountSummary,
  isEditing,
  onToggleEdit,
  syncedPersonal,
  onPersonalLoaded,
  onChanged,
  onOpenCommunity,
}: UserSocialProfilePanelProps) {
  const { t } = useTranslation('socialProfile');
  const { t: tMain } = useTranslation();
  const controller = useSocialProfile(userId, currentUserId, onChanged);
  const isOwner = currentUserId === userId;
  const canFollow = Boolean(currentUserId && !isOwner);

  const [followingOverride, setFollowingOverride] = useState<boolean | null>(null);
  const [followBusy, setFollowBusy] = useState(false);
  const [followError, setFollowError] = useState<string | null>(null);

  useEffect(() => {
    setFollowingOverride(null);
    setFollowBusy(false);
    setFollowError(null);
  }, [userId, currentUserId, controller.profile?.isFollowing]);

  const isFollowing =
    followingOverride !== null ? followingOverride : Boolean(controller.profile?.isFollowing);

  const handleToggleFollow = useCallback(async () => {
    if (!canFollow || followBusy) return;
    const currentlyFollowing =
      followingOverride !== null ? followingOverride : Boolean(controller.profile?.isFollowing);
    setFollowBusy(true);
    setFollowError(null);
    try {
      const response = currentlyFollowing
        ? await communityChatApi.unfollowProfile(userId)
        : await communityChatApi.followProfile(userId);
      setFollowingOverride(Boolean(response.following));
    } catch (err) {
      setFollowError(
        err instanceof Error && err.message
          ? err.message
          : tMain('communityMessenger.profile.followError')
      );
    } finally {
      setFollowBusy(false);
    }
  }, [canFollow, controller.profile?.isFollowing, followBusy, followingOverride, tMain, userId]);

  useEffect(() => {
    if (!isOwner) return;
    if (controller.personal && controller.personal.id === userId) {
      onPersonalLoaded?.(controller.personal);
    }
  }, [controller.personal, isOwner, onPersonalLoaded, userId]);

  if (controller.loading || (controller.profile && controller.profile.id !== userId)) return (
    <div role="status" className="flex items-center justify-center gap-2 rounded-[26px] border border-neutral-200 bg-white p-10 text-sm text-neutral-500">
      <LoaderCircle className="h-5 w-5 animate-spin" /> {t('loading')}
    </div>
  );
  if (!controller.profile) return (
    <div role="alert" className="rounded-[26px] border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
      <p className="flex items-center gap-2"><AlertCircle className="h-5 w-5 shrink-0" /> {controller.error || t('loadFailed')}</p>
      <button type="button" onClick={controller.retry} className="mt-4 inline-flex items-center gap-2 rounded-full border border-rose-200 bg-white px-4 py-2 font-semibold"><RefreshCw className="h-4 w-4" /> {t('retry')}</button>
    </div>
  );

  const effectivePersonal =
    isOwner && syncedPersonal && syncedPersonal.id === userId ? syncedPersonal : isOwner ? controller.personal : null;
  const effectiveProfile =
    effectivePersonal && effectivePersonal.id === controller.profile.id ? effectivePersonal : controller.profile;

  return <UserSocialProfileView
    profile={effectiveProfile}
    personal={effectivePersonal}
    posts={isOwner ? controller.posts : controller.posts.filter(post => post.status === 'APPROVED')}
    nextCursor={controller.nextCursor}
    totalPosts={controller.totalPosts}
    loadingPosts={controller.loadingPosts}
    postsError={controller.postsError}
    saving={controller.saving}
    busyMedia={controller.busyMedia}
    error={controller.error}
    accountSummary={accountSummary}
    isEditing={isEditing}
    onToggleEdit={onToggleEdit}
    canFollow={canFollow}
    isFollowing={isFollowing}
    followBusy={followBusy}
    followError={followError}
    onToggleFollow={canFollow ? handleToggleFollow : undefined}
    onSave={controller.save}
    onUploadMedia={(kind, file) => controller.media(kind, () => marketplaceApi.uploadUserProfilePhoto(kind, file))}
    onRemoveMedia={(kind) => controller.media(kind, () => marketplaceApi.removeUserProfilePhoto(kind))}
    onLoadMore={controller.loadMore}
    onRetryPosts={controller.retryPosts}
    onOpenCommunity={onOpenCommunity}
  />;
}
