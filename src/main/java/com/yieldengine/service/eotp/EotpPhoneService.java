package com.yieldengine.service.eotp;

import com.yieldengine.id.UuidV7;

import com.yieldengine.config.EotpProperties;
import com.yieldengine.exception.*;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.account.*;
import com.yieldengine.repository.AccountVerificationChallengeRepository;
import com.yieldengine.utils.ContactDetailsValidator;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Reserve -> provider HTTP without DB locks -> revalidate and atomically finalize. */
@Service
@Transactional(propagation = Propagation.NOT_SUPPORTED)
public class EotpPhoneService {
    private final EotpProperties config;
    private final EotpClient client;
    private final JdbcTemplate jdbc;
    private final AccountVerificationChallengeRepository challenges;
    private final TransactionTemplate tx;
    public EotpPhoneService(EotpProperties config,EotpClient client,JdbcTemplate jdbc,
            AccountVerificationChallengeRepository challenges,PlatformTransactionManager manager) {
        this.config=config;this.client=client;this.jdbc=jdbc;this.challenges=challenges;this.tx=new TransactionTemplate(manager);
    }
    public boolean selected() { return config.selected(); }
    public boolean available() { return config.available(); }
    public boolean owns(UUID id) { return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM eotp_phone_challenges WHERE challenge_id=?)",Boolean.class,id)); }
    private record Pending(UUID id,String phone) { }
    private record Attempt(UUID id,String phone,String requestId,UUID operation) { }
    public AccountVerificationResponse request(UUID owner,UUID reservation,String rawPhone,String country) {
        return request(owner,reservation,rawPhone,country,null);
    }
    public AccountVerificationResponse request(UUID owner,UUID reservation,String rawPhone,String country,String requestedChannel) {
        String channel=requestedChannel==null?"sms":requestedChannel;
        if(!Set.of("sms","zalo").contains(channel))throw new IllegalArgumentException("Invalid OTP delivery channel");
        if(!available())throw new AppException(ErrorCode.OTP_CHANNEL_UNAVAILABLE,Messages.get("contact_verify.channel_unavailable.sms"));
        Pending pending=tx.execute(t->{
            Map<String,Object> user=lockOwner(owner,reservation);
            String saved=(String)user.get("phone");
            String target=ContactDetailsValidator.phone(rawPhone==null || rawPhone.isBlank()?saved:rawPhone,country);
            if("zalo".equals(channel) && !target.matches("\\+84[0-9]{9,10}"))
                throw new IllegalArgumentException("Zalo OTP is currently available for Vietnam phone numbers only");
            if(reservation==null && !target.equals(ContactDetailsValidator.phone(saved,"VN")))
                throw new IllegalArgumentException(Messages.get("contact_verify.save_profile_before_otp"));
            if(config.isTestPhone(target))throw new OtpDeliveryException();
            Instant now=Instant.now();challenges.lockDeliveryTarget("PHONE:"+target);
            if(challenges.countByUserIdAndCreatedAtAfter(owner,now.minusSeconds(900))>=5
                    || challenges.countByChannelAndTargetValueAndCreatedAtAfter("PHONE",target,now.minusSeconds(900))>=5)
                throw new BusinessConflictException(Messages.get("contact_verify.rate_limited_15m"));
            challenges.findFirstByUserIdAndChannelOrderByCreatedAtDesc(owner,"PHONE").ifPresent(last->{
                if(last.getCreatedAt().plusSeconds(60).isAfter(now))throw new BusinessConflictException(Messages.get("contact_verify.cooldown_60s"));
            });
            challenges.expireOutstanding(owner,"PHONE",now);
            UUID id=UuidV7.next();
            jdbc.update("INSERT INTO account_verification_challenges(id,user_id,purpose,reservation_id,channel,target_value,otp_sha256,expires_at,attempts,externally_delivered) VALUES(?,?,?,?,'PHONE',?,?,?,0,false)",
                    id,owner,reservation==null?"PROFILE":"CHECKOUT",reservation,target,"EOTP:"+UUID.randomUUID(),Timestamp.from(now.plusSeconds(300)));
            jdbc.update("INSERT INTO eotp_phone_challenges(challenge_id,credential_fingerprint,delivery_channel) VALUES (?,?,?)",id,config.keyFingerprint(),channel);
            return new Pending(id,target);
        });
        EotpClient.Sent sent;
        try { sent="sms".equals(channel)?client.send(pending.phone()):client.send(pending.phone(),channel);
            if(!channel.equals(sent.channel()))throw new EotpClient.Failure("invalid_response"); }
        catch(EotpClient.Failure e) {
            tx.executeWithoutResult(t->{jdbc.update("UPDATE eotp_phone_challenges SET delivery_status='failed',failure_code=? WHERE challenge_id=?",e.code(),pending.id());
                jdbc.update("UPDATE account_verification_challenges SET expires_at=clock_timestamp() WHERE id=?",pending.id());});
            throw new OtpDeliveryException();
        }
        AccountVerificationResponse response=tx.execute(t->{
            Map<String,Object> user=lockOwner(owner,reservation);Map<String,Object> c=lockChallenge(owner,reservation,pending.id());
            jdbc.update("UPDATE eotp_phone_challenges SET request_id=?,delivery_status=? WHERE challenge_id=?",sent.requestId(),sent.status(),pending.id());
            if(!stillValid(c,user,reservation)) {
                invalidate(pending.id(),"REJECTED");return null;
            }
            Instant expiry=earlier(((Timestamp)c.get("expires_at")).toInstant(),Instant.now().plusSeconds(sent.expiresIn()));
            jdbc.update("UPDATE account_verification_challenges SET expires_at=? WHERE id=?",Timestamp.from(expiry),pending.id());
            String masked=mask(pending.phone());
            String label="zalo".equals(channel)?"Zalo":"SMS";
            String message="sent".equals(sent.status()) ? (Messages.isEnglish()?label+" accepted the message. Check your messages.":"Tin "+label+" đã được tiếp nhận. Hãy kiểm tra tin nhắn.")
                    :Messages.isEnglish()?"Your "+label+" request was accepted and is being processed.":"Yêu cầu gửi "+label+" đã được tiếp nhận, đang xử lý.";
            return new AccountVerificationResponse(pending.id(),"PHONE",masked,(int)Math.max(0,Duration.between(Instant.now(),expiry).getSeconds()),true,message,null,sent.status());
        });
        if(response==null)throw new OtpRejectedException(Messages.get("contact_verify.expired"));
        return response;
    }
    public VerifiedCheckoutContact verify(UUID owner,UUID reservation,AccountVerifyCodeRequest request) {
        if(!available())throw rejected("contact_verify.channel_unavailable.sms");
        Attempt attempt=tx.execute(t->{
            Map<String,Object> user=lockOwner(owner,reservation);Map<String,Object> c=lockChallenge(owner,reservation,request.challengeId());
            if(c.get("verified_at")!=null)throw new BusinessConflictException(Messages.get("contact_verify.already_used"));
            if(reservation==null && !c.get("target_value").equals(ContactDetailsValidator.phone((String)user.get("phone"),"VN")))
                throw new BusinessConflictException(Messages.get("contact_verify.profile_changed"));
            if(!stillValid(c,user,reservation))throw rejected("contact_verify.expired");
            if(((Number)c.get("attempts")).intValue()>=5)throw rejected("contact_verify.too_many_attempts");
            Map<String,Object> p=lockMetadata(request.challengeId());
            if(!"WAITING".equals(p.get("verify_state")) || p.get("request_id")==null
                    || Set.of("failed","expired").contains(p.get("delivery_status"))
                    || !config.keyFingerprint().equals(p.get("credential_fingerprint")))throw rejected("contact_verify.not_delivered");
            if(request.otpCode()==null || !request.otpCode().matches("[0-9]{6}"))throw rejected("contact_verify.wrong_otp");
            UUID operation=UuidV7.next();
            jdbc.update("UPDATE account_verification_challenges SET attempts=attempts+1 WHERE id=?",request.challengeId());
            jdbc.update("UPDATE eotp_phone_challenges SET verify_state='VERIFYING',operation_id=? WHERE challenge_id=?",operation,request.challengeId());
            return new Attempt(request.challengeId(),(String)c.get("target_value"),(String)p.get("request_id"),operation);
        });
        try { client.verify(attempt.requestId(),attempt.phone(),request.otpCode()); }
        catch(EotpClient.Failure e) {
            tx.executeWithoutResult(t->{
                boolean wrong="wrong_code".equals(e.code());
                jdbc.update("UPDATE eotp_phone_challenges SET verify_state=?,failure_code=? WHERE challenge_id=? AND operation_id=? AND verify_state='VERIFYING'",
                        wrong?"WAITING":"UNKNOWN",e.code(),attempt.id(),attempt.operation());
                if(!wrong)jdbc.update("UPDATE account_verification_challenges SET expires_at=clock_timestamp() WHERE id=?",attempt.id());
            });
            throw rejected(switch(e.code()){case "wrong_code"->"contact_verify.wrong_otp";case "expired"->"contact_verify.expired";case "too_many_attempts"->"contact_verify.too_many_attempts";default->"contact_verify.channel_unavailable.sms";});
        }
        // If this transaction fails, VERIFYING remains durable. Never reuse a destructively consumed provider code.
        VerifiedCheckoutContact grant=tx.execute(t->{
            Map<String,Object> user=lockOwner(owner,reservation);Map<String,Object> c=lockChallenge(owner,reservation,attempt.id());Map<String,Object> p=lockMetadata(attempt.id());
            if(!attempt.operation().equals(p.get("operation_id")) || !"VERIFYING".equals(p.get("verify_state")) || !stillValid(c,user,reservation)) {
                invalidate(attempt.id(),"UNKNOWN");return null;
            }
            Instant verified=Instant.now();
            jdbc.update("UPDATE account_verification_challenges SET externally_delivered=true,verified_at=?,updated_at=clock_timestamp() WHERE id=?",Timestamp.from(verified),attempt.id());
            jdbc.update("UPDATE eotp_phone_challenges SET verify_state='VERIFIED',provider_verified_at=?,failure_code=NULL WHERE challenge_id=?",Timestamp.from(verified),attempt.id());
            if(reservation==null)jdbc.update("UPDATE users SET phone=?,phone_verified_at=?,profile_updated_at=?,updated_by=?,updated_at=clock_timestamp() WHERE id=?",attempt.phone(),Timestamp.from(verified),Timestamp.from(verified),owner,owner);
            return new VerifiedCheckoutContact(reservation,"PHONE",attempt.phone(),verified,verified.plusSeconds(1800));
        });
        if(grant==null)throw rejected("contact_verify.expired");
        return grant;
    }
    public record Delivery(String provider,String status,int expiresInSeconds,String channel) { }
    public Delivery delivery(UUID owner,UUID id) {
        record Poll(String requestId,String status,int remaining,boolean query,String channel) { }
        Poll poll=tx.execute(t->{
            var rows=jdbc.queryForList("SELECT * FROM account_verification_challenges WHERE id=? AND user_id=? FOR UPDATE",id,owner);
            if(rows.isEmpty())throw new ResourceNotFoundException(Messages.get("contact_verify.challenge_not_found"));
            Map<String,Object> c=rows.get(0);int remaining=remaining(c);
            if(!owns(id))return new Poll(null,Boolean.TRUE.equals(c.get("externally_delivered"))?"sent":"failed",remaining,false,"sms");
            Map<String,Object> p=lockMetadata(id);String state=(String)p.get("delivery_status");
            if(c.get("verified_at")!=null)return new Poll(null,"verified",remaining,false,(String)p.get("delivery_channel"));
            if(remaining<=0)return new Poll(null,"expired",0,false,(String)p.get("delivery_channel"));
            Timestamp last=(Timestamp)p.get("last_checked_at");
            boolean query=available() && config.keyFingerprint().equals(p.get("credential_fingerprint")) && Set.of("queued","sending").contains(state)
                    && (last==null || last.toInstant().plusSeconds(1).isBefore(Instant.now()));
            if(query)jdbc.update("UPDATE eotp_phone_challenges SET last_checked_at=clock_timestamp() WHERE challenge_id=?",id);
            return new Poll((String)p.get("request_id"),state,remaining,query,(String)p.get("delivery_channel"));
        });
        String state=poll.status();
        if(poll.query() && poll.requestId()!=null)try {
            EotpClient.Delivery result="sms".equals(poll.channel())?client.status(poll.requestId()):client.status(poll.requestId(),poll.channel());
            if(!poll.channel().equals(result.channel()))throw new EotpClient.Failure("invalid_response");
            String next=result.status();
            // A late HTTP poll cannot overwrite a terminal callback or successful verification.
            jdbc.update("UPDATE eotp_phone_challenges SET delivery_status=? WHERE challenge_id=? AND delivery_status IN ('queued','sending') AND verify_state<>'VERIFIED'",next,id);
            state=jdbc.queryForObject("SELECT delivery_status FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id);
        } catch(EotpClient.Failure ignored) { /* Provider outage does not prove delivery failure. */ }
        return new Delivery(owns(id)?"EOTP":"LEGACY",state,poll.remaining(),poll.channel());
    }
    private Map<String,Object> lockOwner(UUID owner,UUID reservation) {
        if(reservation!=null) {
            var rows=jdbc.queryForList("SELECT user_id,status,hold_expires_at,slot_start FROM reservations WHERE id=? FOR UPDATE",reservation);
            if(rows.isEmpty())throw new ResourceNotFoundException(Messages.get("booking.not_found"));
            var r=rows.get(0);
            if(!owner.equals(r.get("user_id")))throw new ForbiddenAccessException(Messages.get("contact_verify.challenge_mismatch"));
            if(!"HELD".equals(r.get("status")) || r.get("hold_expires_at")==null
                    || !((Timestamp)r.get("hold_expires_at")).toInstant().isAfter(Instant.now())
                    || !((Timestamp)r.get("slot_start")).toInstant().isAfter(Instant.now()))
                throw new BusinessConflictException(Messages.get("contact_verify.hold_expired_or_confirmed"));
        }
        var rows=jdbc.queryForList("SELECT phone,status FROM users WHERE id=? FOR UPDATE",owner);
        if(rows.isEmpty())throw new ResourceNotFoundException(Messages.get("contact_verify.account_not_found"));
        if(!"ACTIVE".equals(rows.get(0).get("status")))throw new ForbiddenAccessException(Messages.get("contact_verify.challenge_mismatch"));
        return rows.get(0);
    }
    private Map<String,Object> lockChallenge(UUID owner,UUID reservation,UUID id) {
        var rows=jdbc.queryForList("SELECT * FROM account_verification_challenges WHERE id=? AND user_id=? FOR UPDATE",id,owner);
        if(rows.isEmpty())throw new ResourceNotFoundException(Messages.get("contact_verify.challenge_not_found"));
        var c=rows.get(0);
        if(!"PHONE".equals(c.get("channel")) || !((String)c.get("otp_sha256")).startsWith("EOTP:")
                || !java.util.Objects.equals(reservation,c.get("reservation_id")) || !(reservation==null?"PROFILE":"CHECKOUT").equals(c.get("purpose")))
            throw new ForbiddenAccessException(Messages.get("contact_verify.challenge_mismatch"));
        return c;
    }
    private Map<String,Object> lockMetadata(UUID id) { return jdbc.queryForMap("SELECT * FROM eotp_phone_challenges WHERE challenge_id=? FOR UPDATE",id); }
    private boolean stillValid(Map<String,Object> c,Map<String,Object> user,UUID reservation) {
        if(!((Timestamp)c.get("expires_at")).toInstant().isAfter(Instant.now()) || c.get("verified_at")!=null)return false;
        if(reservation==null)try {return c.get("target_value").equals(ContactDetailsValidator.phone((String)user.get("phone"),"VN"));}
        catch(IllegalArgumentException e){return false;}
        return true;
    }
    private void invalidate(UUID id,String phase) { jdbc.update("UPDATE account_verification_challenges SET expires_at=clock_timestamp() WHERE id=?",id);jdbc.update("UPDATE eotp_phone_challenges SET verify_state=? WHERE challenge_id=?",phase,id); }
    private int remaining(Map<String,Object> c) { return (int)Math.max(0,Duration.between(Instant.now(),((Timestamp)c.get("expires_at")).toInstant()).getSeconds()); }
    private Instant earlier(Instant a,Instant b) { return a.isBefore(b)?a:b; }
    private String mask(String target) { return target.substring(0,Math.min(3,target.length()))+"***"+target.substring(Math.max(0,target.length()-3)); }
    private OtpRejectedException rejected(String key) { return new OtpRejectedException(Messages.get(key)); }
}
