# Provider reference used for the production diagnosis

The current SpeedSMS API documentation describes `sms_type=2` as customer-care SMS and shows an empty sender in its example. It describes `sms_type=3` as registered brandname SMS, `sms_type=4` as the default Notify brandname route, `sms_type=5` as Android app SMS, and says a sender/device ID is required for types 3 and 5. The production response for the configured type-2 request was `sender not found` even though `/user/info` succeeds. The account's assigned senders are not exposed by that documented account-info response; the exact account setting needs confirmation.

Source checked: https://speedsms.vn/sms-api/

The OTP service FAQ says customers can use the shared Verify/Notify brandnames without registering a private brandname with a carrier. Both default names were tried with type 4 and explicitly rejected by this account with `sender not found`. They require provider-side clarification/activation for this account; the public documentation cannot prove account-specific permissions.

Sources checked: https://speedsms.vn/sms-api-service and https://speedsms.vn/sms-otp-service/
