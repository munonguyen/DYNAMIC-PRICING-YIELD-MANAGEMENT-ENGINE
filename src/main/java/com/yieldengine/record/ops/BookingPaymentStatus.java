package com.yieldengine.record.ops;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record BookingPaymentStatus(
        UUID reservationId,
        String reservationStatus,
        State paymentStatus,
        long paidAmount,
        long remainingAtVenue,
        Long requestedAmount,
        String provider,
        String providerReference,
        Instant verifiedAt,
        PaymentQr paymentQr,
        BalancePayment balancePayment,
        String paymentUrl,
        Long lockedPrice,
        long paidAtVenue
) {
    public BookingPaymentStatus(UUID reservationId, String reservationStatus, State paymentStatus,
                                long paidAmount, long remainingAtVenue, Long requestedAmount, String provider,
                                String providerReference, Instant verifiedAt, PaymentQr paymentQr,
                                BalancePayment balancePayment, String paymentUrl) {
        this(reservationId, reservationStatus, paymentStatus, paidAmount, remainingAtVenue, requestedAmount,
                provider, providerReference, verifiedAt, paymentQr, balancePayment, paymentUrl, null, 0);
    }

    public BookingPaymentStatus withSettlement(long price, long counterCollected) {
        return new BookingPaymentStatus(reservationId, reservationStatus, paymentStatus, paidAmount,
                remainingAtVenue, requestedAmount, provider, providerReference, verifiedAt, paymentQr,
                balancePayment, paymentUrl, price, counterCollected);
    }

    public BookingPaymentStatus(UUID reservationId, String reservationStatus, State paymentStatus,
                                long paidAmount, long remainingAtVenue, Long requestedAmount, String provider,
                                String providerReference, Instant verifiedAt, PaymentQr paymentQr) {
        this(reservationId, reservationStatus, paymentStatus, paidAmount, remainingAtVenue, requestedAmount,
                provider, providerReference, verifiedAt, paymentQr, null, null);
    }

    public BookingPaymentStatus(UUID reservationId, String reservationStatus, State paymentStatus,
                                long paidAmount, long remainingAtVenue, Long requestedAmount, String provider,
                                String providerReference, Instant verifiedAt, PaymentQr paymentQr,
                                BalancePayment balancePayment) {
        this(reservationId, reservationStatus, paymentStatus, paidAmount, remainingAtVenue, requestedAmount,
                provider, providerReference, verifiedAt, paymentQr, balancePayment, null);
    }

    public record BalancePayment(
            BalanceState state,
            long amount,
            String reference,
            PaymentQr qr,
            String provider,
            List<String> availableProviders,
            String paymentUrl
    ) {
        public BalancePayment(BalanceState state, long amount, String reference, PaymentQr qr) {
            this(state, amount, reference, qr, null, List.of(), null);
        }
    }

    public enum BalanceState { AVAILABLE, PENDING, REVIEW_REQUIRED }

    public record PaymentQr(String payload, Instant holdUntil, boolean sandbox, BankTransfer transfer) {}

    public record BankTransfer(
            String bankCode,
            String bankName,
            String bankAccount,
            String virtualAccount,
            String accountName,
            String content,
            boolean lessorBankVerified,
            String transferMode,
            String lessorBankCode,
            String lessorBankName,
            String lessorBankAccount,
            String lessorBankHolder
    ) {
        public BankTransfer(String bankCode, String bankName, String bankAccount, String virtualAccount,
                            String accountName, String content) {
            this(bankCode, bankName, bankAccount, virtualAccount, accountName, content,
                    false, "PLATFORM_ESCROW", "", "", "", "");
        }
    }

    public enum State {
        NOT_STARTED, PENDING, FAILED, VERIFIED, NO_DEPOSIT, EXPIRED, CANCELLED, UNVERIFIED, REVIEW_REQUIRED,
        REFUND_PENDING, REFUNDED
    }
}
