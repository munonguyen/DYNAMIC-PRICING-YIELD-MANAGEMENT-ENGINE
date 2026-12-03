export type ProfileMediaKind = 'AVATAR' | 'COVER';
export type ProfileGender = 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';
export interface PublicUserProfile { id: string; username: string; fullName: string; avatarUrl: string | null; coverUrl: string | null; bio: string | null; city: string | null; hometown: string | null; website: string | null; favoriteSports: string[]; joinedAt: string | null; publishedPostCount: number; }
export interface PersonalUserProfile extends PublicUserProfile { firstName: string; lastName: string; dateOfBirth: string | null; gender: ProfileGender | null; }
export interface UpdateSocialProfile { firstName: string; lastName: string; bio: string | null; city: string | null; hometown: string | null; website: string | null; favoriteSports: string[]; dateOfBirth: string | null; gender: ProfileGender | null; }
export interface ProfilePost { id: string; authorId: string; authorName: string; authorAvatarUrl?: string | null; title: string | null; body: string; mediaUrls: string[]; status: string; postType: string; sportCode: string; createdAt: string; publishedAt: string | null; likeCount: number; loveCount: number; fireCount: number; hahaCount: number; wowCount: number; sadCount: number; angryCount: number; commentCount: number; }
export interface ProfilePostsPage { items: ProfilePost[]; nextCursor: string | null; total: number; }
