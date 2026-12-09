package com.yieldengine.repository.saga;

import com.yieldengine.id.UuidV7;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** All mutations are performed by short transactions in the orchestration services. */
@Repository
@RequiredArgsConstructor
public class PaymentSagaRepository {
    private final JdbcTemplate jdbc;

    public boolean owns(long order) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM payment_sagas WHERE order_code=?)",Boolean.class,order));
    }

    public void enroll(long order) {
        jdbc.update("INSERT INTO payment_sagas(order_code) VALUES (?) ON CONFLICT DO NOTHING",order);
        enqueue(order,null,"CREATE_LINK","CREATE:"+order);
    }

    public void enqueue(long order,UUID inbox,String kind,String effect) {
        jdbc.update("""
                INSERT INTO payment_saga_commands(order_code,inbox_id,kind,effect_key) VALUES(?,?,?,?)
                ON CONFLICT(effect_key) DO NOTHING
                """,order,inbox,kind,effect);
    }

    public Optional<Command> claim(Long order) {
        UUID token=UuidV7.next();
        return jdbc.query("""
                UPDATE payment_saga_commands c SET state='RUNNING',attempts=attempts+1,lease_token=?,
                    lease_until=clock_timestamp()+interval '45 seconds'
                WHERE c.id=(SELECT id FROM payment_saga_commands WHERE
                    ((state='READY' AND next_attempt_at<=clock_timestamp()) OR (state='RUNNING' AND lease_until<clock_timestamp()))
                    AND (?::bigint IS NULL OR order_code=?) ORDER BY next_attempt_at,id LIMIT 1 FOR UPDATE SKIP LOCKED)
                RETURNING c.*
                """,(r,n)->new Command(r.getObject("id",UUID.class),r.getLong("order_code"),r.getObject("inbox_id",UUID.class),
                r.getString("kind"),r.getObject("lease_token",UUID.class),r.getInt("attempts")),token,order,order).stream().findFirst();
    }

    public boolean lockLease(Command c) {
        return !jdbc.query("SELECT id FROM payment_saga_commands WHERE id=? AND lease_token=? AND state='RUNNING' AND lease_until>clock_timestamp() FOR UPDATE",
                (r,n)->r.getObject(1,UUID.class),c.id(),c.token()).isEmpty();
    }

    public void done(Command c) {
        jdbc.update("UPDATE payment_saga_commands SET state='DONE',lease_until=NULL,last_error=NULL WHERE id=? AND lease_token=? AND state='RUNNING'",c.id(),c.token());
    }

    public void failed(Command c,String code) {
        int changed=jdbc.update("""
                UPDATE payment_saga_commands SET state=?,lease_until=NULL,last_error=?,
                    next_attempt_at=clock_timestamp()+make_interval(secs=>?) WHERE id=? AND lease_token=? AND state='RUNNING'
                """,c.attempts()>=8?"FAILED":"READY",code,Math.min(300,1<<Math.min(c.attempts(),8)),c.id(),c.token());
        if(changed==1 && c.attempts()>=8) {
            jdbc.update("UPDATE payment_sagas SET state='MANUAL_REVIEW',reason='RETRY_EXHAUSTED',version=version+1 WHERE order_code=? AND state NOT IN ('BOOKING_CONFIRMED','REFUND_PENDING','REFUNDED')",c.order());
            // Reuse the existing Finance review queue so durable money cannot become invisible on retry exhaustion.
            if(c.inbox()!=null) jdbc.update("UPDATE payos_webhook_events SET outcome='REVIEW_REQUIRED',reason='RETRY_EXHAUSTED' WHERE id=? AND outcome='RECEIVED'",c.inbox());
        }
    }

    public void state(long order,String state,String reason) {
        jdbc.update("UPDATE payment_sagas SET state=?,reason=?,version=version+1,updated_at=clock_timestamp() WHERE order_code=?",state,reason,order);
    }

    public void paid(long order,Instant bankTime) {
        jdbc.update("UPDATE payment_sagas SET paid_at=COALESCE(paid_at,?),updated_at=clock_timestamp() WHERE order_code=?",Timestamp.from(bankTime),order);
    }

    public void confirmed(long order) {
        jdbc.update("""
                UPDATE payment_sagas SET state='BOOKING_CONFIRMED',reason=NULL,
                  confirmed_at=COALESCE(confirmed_at,clock_timestamp()),version=version+1 WHERE order_code=?
                  AND NOT (state='MANUAL_REVIEW' AND reason='LOOKUP_MISSING_TRANSACTIONS')
                """,order);
    }

    public Map<String,Object> inbox(UUID id) {
        return jdbc.queryForMap("SELECT *,verified_payload::text AS payload_text FROM payos_webhook_events WHERE id=? FOR UPDATE",id);
    }

    public Optional<Map<String,Object>> receipt(UUID inbox) {
        return jdbc.queryForList("SELECT * FROM payment_collection_receipts WHERE inbox_id=?",inbox).stream().findFirst();
    }

    public List<Long> recoverableOrders(int limit) {
        return jdbc.queryForList("""
                SELECT s.order_code FROM payment_sagas s JOIN payos_payment_links l USING(order_code)
                WHERE s.state IN ('LINK_CREATING','AWAITING_PAYMENT','PAYMENT_UNKNOWN','CANCEL_REQUESTED')
                    AND s.updated_at<clock_timestamp()-interval '15 seconds'
                    AND NOT EXISTS(SELECT 1 FROM payment_saga_commands c WHERE c.order_code=s.order_code
                      AND c.kind='RECONCILE' AND c.state IN ('READY','RUNNING'))
                ORDER BY s.updated_at,s.id LIMIT ?
                """,Long.class,limit);
    }

    public boolean blocksNewAttempt(UUID reservation,boolean balance) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM payment_sagas s JOIN payos_payment_links l USING(order_code)
                    JOIN payments p ON p.id=l.payment_id WHERE l.reservation_id=? AND (p.payment_type='BALANCE')=?
                    AND s.state NOT IN ('EXPIRED_UNPAID','CANCELLED_UNPAID','BOOKING_CONFIRMED')
                    AND (p.status<>'PENDING' OR s.state IN ('PAID_FINALIZING','REFUND_PENDING','REFUNDED','MANUAL_REVIEW')))
                """,Boolean.class,reservation,balance));
    }

    public boolean blocksCancellation(UUID reservation) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM payment_sagas s JOIN payos_payment_links l USING(order_code)
                    WHERE l.reservation_id=? AND s.state IN ('LINK_CREATING','AWAITING_PAYMENT','PAYMENT_UNKNOWN','PAID_FINALIZING','CANCEL_REQUESTED'))
                """,Boolean.class,reservation));
    }

    public JdbcTemplate jdbc() { return jdbc; }

    public record Command(UUID id,long order,UUID inbox,String kind,UUID token,int attempts) {}
}
