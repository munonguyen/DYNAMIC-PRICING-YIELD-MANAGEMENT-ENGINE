export interface RefundObligation {
  id: string;
  reservationId: string;
  tenantId: string;
  amount: number;
  recordedAmount: number;
  remainingAmount: number;
  status: string;
  createdAt: string;
}

export interface RecordBankRefund {
  amount: number;
  bankCode: string;
  transferReference: string;
  recipientAccount: string;
  recipientName: string;
  evidenceReference: string;
  evidenceSha256: string;
  transferredAt: string;
  reconciliationNote: string;
}

export interface BankRefundReceipt extends RecordBankRefund {
  id: string;
  obligationId: string;
  paymentId: string;
  reservationId: string;
  tenantId: string;
  reconciledBy: string;
  reconciledAt: string;
  confirmationSource: 'ACCOUNTANT_BANK_RECONCILIATION';
}
