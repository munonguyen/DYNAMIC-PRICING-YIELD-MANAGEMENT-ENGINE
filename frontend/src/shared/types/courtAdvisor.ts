export interface AdvisorCourt {
  groupId: string;
  groupName: string;
  tenantId: string;
  venueName: string;
  venueAddress: string;
  sportCode: string;
  sportName: string;
  basePrice: number;
  minPrice: number;
  maxPrice: number;
  slotMinutes: number;
  rentalMode: string;
  playerCounts: number[];
}

export interface AdvisorReply {
  conversationId: string;
  answer: string;
  followUpQuestions: string[];
  courts: AdvisorCourt[];
  availabilityChecked: false;
  generatedAt: string;
}

export interface AdvisorMessage {
  message: string;
  conversationId?: string | null;
  language: 'vi' | 'en';
  contextGroupId?: string | null;
}
