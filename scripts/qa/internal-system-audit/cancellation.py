"""Audit paid cancellation and refund obligations with the deployed implementation."""
from pathlib import Path
import json
import os
import subprocess
import zipfile

runner = Path(__file__).with_name('run.py')
ns = {'__file__': str(runner.resolve())}
exec(runner.read_text().split('mode=sys.argv[1]')[0], ns)
W, E, run, JAVA = (ns[k] for k in ('W', 'E', 'run', 'JAVA'))
original = W / 'src/test/java/com/yieldengine/controller/PayOsCollectionIntegrationTest.java'
source = original.read_text().replace('class PayOsCollectionIntegrationTest {', 'class PaidCancellationAuditTest {', 1)
extra = r'''
    @Autowired com.yieldengine.service.AccountantRevenueService accountantAudit;

    @ParameterizedTest @ValueSource(ints = {0, 50, 100})
    void paidCancellationPreservesPolicyAndPendingRefund(int percent) throws Exception {
        long paid = hold.getLockedPrice(), deposit = hold.getDepositAmount();
        jdbc.update("UPDATE reservations SET policy_snapshot=jsonb_set(policy_snapshot,'{tiers}',?::jsonb) WHERE id=?",
                "[{\"minHoursBefore\":0,\"refundPercent\":" + percent + "}]", hold.getReservationId());
        start(paid);
        hook(event(current(), "CANCEL_AUDIT")).andExpect(status().isOk());
        long refund = paid - deposit + deposit * percent / 100;
        long forfeit = paid - refund;
        for (int attempt=0; attempt<2; attempt++) {
            mvc.perform(post("/api/v1/bookings/" + hold.getReservationId() + "/cancel").header("Authorization", token))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.refundAmount").value(refund))
                    .andExpect(jsonPath("$.forfeitedAmount").value(forfeit));
        }
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM payments WHERE booking_id=? AND payment_type='REFUND' AND status='PENDING' AND gateway_verified_at IS NULL AND amount=?", Integer.class, hold.getBookingId(), refund));
        assertEquals(refund, jdbc.queryForObject("SELECT sum(amount) FROM ledger_entries WHERE reservation_id=? AND account_code='CUSTOMER_REFUND_PAYABLE' AND direction='CREDIT'", Long.class, hold.getReservationId()));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM ledger_journals WHERE reservation_id=? AND event_type='CANCELLATION_REFUND'", Integer.class, hold.getReservationId()));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM unit_time_locks WHERE reservation_id=?", Integer.class, hold.getReservationId()));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM (SELECT journal_id FROM ledger_entries WHERE reservation_id=? GROUP BY journal_id HAVING sum(CASE WHEN direction='DEBIT' THEN amount ELSE -amount END)<>0) x", Integer.class, hold.getReservationId()));
        assertEquals(0, accountantAudit.buildRevenueReport(TENANT, null, null).totalCustomerRefunded());
    }
'''
source = source[:source.rfind('}')] + extra + '\n}\n'
test_file = original.with_name('PaidCancellationAuditTest.java')
test_file.write_text(source)
cp = os.pathsep.join([str(W / 'target/classes'), str(W / 'target/test-classes'), (W / 'test-cp.txt').read_text().strip()])
subprocess.run([str(Path(JAVA) / 'bin/javac'), '-encoding', 'UTF-8', '--release', '17', '-cp', cp,
                '-d', str(W / 'target/test-classes'), str(test_file)], cwd=W,
               env=dict(os.environ, JAVA_HOME=JAVA), check=True)
run('deployed-paid-cancellation', 'surefire:test', ['PaidCancellationAuditTest#paidCancellationPreservesPolicyAndPendingRefund'])

with zipfile.ZipFile(W / 'deployed.jar') as jar:
    refs = {term: [item.filename for item in jar.infolist()
                   if item.filename.startswith('BOOT-INF/classes/') and item.filename.endswith('.class')
                   and term.encode() in jar.read(item)]
            for term in ['recordRefundPaid', 'PLATFORM_REFUND', 'REFUND_PAID:']}
(E / 'refund-path-inspection.json').write_text(json.dumps({
    'scope': 'Application bytecode constant references, plus source controller/service/worker review; no external refund requests',
    'references': refs,
    'conclusion': 'Cancellation creates a pending refund obligation. No application caller of recordRefundPaid or implemented refund execution/confirmation flow was found. This does not inspect external manual processes.',
}, indent=2) + '\n')
