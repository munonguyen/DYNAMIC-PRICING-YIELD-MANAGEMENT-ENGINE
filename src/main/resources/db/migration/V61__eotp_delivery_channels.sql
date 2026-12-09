-- Old eOTP proofs were all SMS; retain their actual channel when adding customer choice.
ALTER TABLE eotp_phone_challenges
    ADD COLUMN delivery_channel varchar(8) NOT NULL DEFAULT 'sms'
        CHECK (delivery_channel IN ('sms','zalo'));
