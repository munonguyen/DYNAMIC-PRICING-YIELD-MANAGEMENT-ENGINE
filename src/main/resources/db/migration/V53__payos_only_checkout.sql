-- Provider cutover only. Never relabel, delete or mark paid any historical payment/ledger/bank record.
ALTER TABLE tenants ALTER COLUMN accepted_payment_providers SET DEFAULT '["PAYOS"]'::jsonb;
UPDATE tenants SET accepted_payment_providers='["PAYOS"]'::jsonb;
