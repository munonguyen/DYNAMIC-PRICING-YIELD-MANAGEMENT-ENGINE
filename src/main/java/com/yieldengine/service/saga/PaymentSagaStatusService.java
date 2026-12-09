package com.yieldengine.service.saga;

import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.saga.PaymentSagaStatus;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.saga.PaymentSagaRepository;
import com.yieldengine.service.AuditLogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class PaymentSagaStatusService {
    private final PaymentSagaRepository sagas;
    private final ReservationRepository reservations;
    private final AuditLogService audit;

    @Transactional(readOnly=true)
    public PaymentSagaStatus status(UUID reservation,UUID owner) {
        requireOwner(reservation,owner,false);
        var rows=sagas.jdbc().queryForList("""
                SELECT s.*,l.order_code,l.expires_at,p.payment_type AS purpose,r.confirmed_at AS booking_confirmed_at,r.status AS booking_status,
                  COALESCE((SELECT sum(cr.amount) FROM payment_collection_receipts cr WHERE cr.order_code=s.order_code),0) AS received,
                  COALESCE((SELECT sum(cr.amount) FROM payment_collection_receipts cr WHERE cr.order_code=s.order_code AND cr.disposition='ALLOCATED'),0) AS allocated,
                  COALESCE((SELECT sum(cr.amount) FROM payment_collection_receipts cr WHERE cr.order_code=s.order_code AND cr.disposition='REFUND_REQUIRED'),0) AS refund_total,
                  COALESCE((SELECT sum(rr.amount) FROM customer_refund_receipts rr JOIN payment_collection_receipts cr ON cr.refund_obligation_id=rr.obligation_id WHERE cr.order_code=s.order_code),0) AS refunded,
                  (SELECT min(next_attempt_at) FROM payment_saga_commands c WHERE c.order_code=s.order_code AND c.state IN ('READY','RUNNING')) AS next_check
                FROM payment_sagas s JOIN payos_payment_links l USING(order_code) JOIN payments p ON p.id=l.payment_id
                  JOIN reservations r ON r.id=l.reservation_id WHERE l.reservation_id=? ORDER BY s.created_at DESC,s.id DESC LIMIT 1
                """,reservation);
        if(rows.isEmpty()) return null;
        var row=rows.get(0);String state=(String)row.get("state");long due=Math.max(0,number(row,"refund_total")-number(row,"refunded"));
        if(due>0)state="REFUND_PENDING";
        var actions=new ArrayList<String>();actions.add("CHECK_STATUS");
        if("AWAITING_PAYMENT".equals(state) && instant(row,"expires_at").isAfter(Instant.now())) {actions.add("CONTINUE_PAYMENT");actions.add("CANCEL_PAYMENT");}
        if(Set.of("CONFIRMED","COMPLETED").contains(row.get("booking_status"))) actions.add("VIEW_BOOKING");
        return new PaymentSagaStatus((UUID)row.get("id"),state,(String)row.get("purpose"),number(row,"received"),number(row,"allocated"),due,number(row,"refunded"),
                instant(row,"paid_at"),instant(row,"booking_confirmed_at"),instant(row,"next_check"),List.copyOf(actions),(String)row.get("reason"));
    }

    @Transactional
    public void recheck(UUID reservation,UUID owner) {
        requireOwner(reservation,owner,true);
        long order=latestOrder(reservation);
        sagas.enqueue(order,null,"RECONCILE","OWNER_CHECK:"+order+":"+(Instant.now().getEpochSecond()/30));
    }

    @Transactional
    public void cancel(UUID reservation,UUID owner) {
        var rental=requireOwner(reservation,owner,true);
        if(!"HELD".equals(rental.getStatus()))throw new BusinessConflictException("Use the confirmed booking cancellation policy.");
        long order=latestOrder(reservation);
        String state=sagas.jdbc().queryForObject("SELECT state FROM payment_sagas WHERE order_code=? FOR UPDATE",String.class,order);
        if(Set.of("CANCELLED_UNPAID","EXPIRED_UNPAID").contains(state)) return;
        if(!Set.of("LINK_CREATING","AWAITING_PAYMENT","PAYMENT_UNKNOWN","CANCEL_REQUESTED").contains(state))
            throw new BusinessConflictException("A received collection cannot be cancelled as unpaid.");
        sagas.state(order,"CANCEL_REQUESTED",null);sagas.enqueue(order,null,"CANCEL_LINK","CANCEL:"+order);
    }

    @Transactional
    public void retryFailed(UUID sagaId,UUID actor,String role,String note) {
        var orders=sagas.jdbc().queryForList("SELECT order_code FROM payment_sagas WHERE id=?",Long.class,sagaId);
        if(orders.isEmpty())throw new ResourceNotFoundException("Saga not found.");
        long order=orders.get(0);
        sagas.jdbc().update("UPDATE payment_saga_commands SET state='READY',attempts=0,next_attempt_at=clock_timestamp(),lease_token=NULL,lease_until=NULL WHERE order_code=? AND state='FAILED'",order);
        audit.record(actor,role,null,"PAYMENT_SAGA_RETRY","PAYMENT_SAGA",sagaId.toString(),Map.of("note",note));
    }

    private long latestOrder(UUID reservation) {
        var ids=sagas.jdbc().queryForList("SELECT l.order_code FROM payment_sagas s JOIN payos_payment_links l USING(order_code) WHERE l.reservation_id=? ORDER BY s.created_at DESC,s.id DESC LIMIT 1",Long.class,reservation);
        if(ids.isEmpty())throw new ResourceNotFoundException("Saga not found.");return ids.get(0);
    }
    private com.yieldengine.entity.Reservation requireOwner(UUID id,UUID owner,boolean lock) {
        var row=(lock?reservations.lockByReservationId(id):reservations.findByReservationId(id)).orElseThrow(()->new ResourceNotFoundException("Reservation not found."));
        if(!owner.equals(row.getUserId()))throw new ForbiddenAccessException("Only the booking owner can access this payment.");return row;
    }
    private static long number(Map<String,Object> row,String key){return ((Number)row.get(key)).longValue();}
    private static Instant instant(Map<String,Object> row,String key){return row.get(key)==null?null:((Timestamp)row.get(key)).toInstant();}
}
