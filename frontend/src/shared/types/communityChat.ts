export interface ChatContact {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  city: string | null;
  followedAt: string | null;
}

export type CommunityConversationType = 'DIRECT' | 'GROUP';

export interface CommunityConversationSummary {
  id: string;
  type: CommunityConversationType;
  name: string | null;
  createdAt: string;
  lastMessageAt: string | null;
  lastMessageBody: string | null;
  unreadCount: number;
  members: ChatContact[];
}

export interface CommunityChatMessageId {
  id: string;
  createdAt: string;
}

export interface CommunityChatMessage {
  id: CommunityChatMessageId;
  conversationId: string;
  senderUserId: string;
  senderName: string;
  senderAvatarUrl: string | null;
  senderRole: 'USER';
  body: string;
}

export interface FollowToggleResponse {
  following: boolean;
}

export interface CreateDirectChatPayload {
  recipientUserId: string;
}

export interface CreateGroupChatPayload {
  name: string;
  memberUserIds: string[];
}

export interface SendCommunityMessagePayload {
  body: string;
}
