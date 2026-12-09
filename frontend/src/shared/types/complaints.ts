export type ComplaintStatus = 'SUBMITTED' | 'UNDER_REVIEW' | 'NEEDS_INFORMATION' | 'REFUND_APPROVED' | 'REFUNDED' | 'REJECTED' | 'RESOLVED';
export type ComplaintCategory = 'VENUE_UNAVAILABLE' | 'SERVICE_QUALITY' | 'PAYMENT' | 'REFUND_DELAY' | 'OTHER';
export interface ComplaintCase {
  id: string; reservationId: string; tenantId: string; venueName: string; groupName: string;
  slotStart: string; status: ComplaintStatus; category: ComplaintCategory; subject: string; description: string;
  requestedAmount: number; approvedAmount: number; paidAmount: number; refundedAmount: number; minimumRefundAmount: number;
  refundObligationId: string | null; bankCode: string; recipientAccount: string; recipientName: string;
  createdAt: string; updatedAt: string; version: number;
}
export interface ComplaintEvent { id: string; actorRole: string; action: string; message: string; createdAt: string }
export interface ComplaintEvidence { id: string; filename: string; contentType: string; size: number; sha256: string; createdAt: string }
export interface ComplaintDetail { complaint: ComplaintCase; events: ComplaintEvent[]; evidence: ComplaintEvidence[] }
export interface CreateComplaint {
  reservationId: string; category: ComplaintCategory; subject: string; description: string;
  requestedAmount: number; bankCode: string; recipientAccount: string; recipientName: string;
}
export interface ComplaintDecision {
  action: 'START_REVIEW' | 'REQUEST_INFORMATION' | 'APPROVE_REFUND' | 'REJECT' | 'RESOLVE';
  note: string; approvedAmount?: number; version: number;
}
