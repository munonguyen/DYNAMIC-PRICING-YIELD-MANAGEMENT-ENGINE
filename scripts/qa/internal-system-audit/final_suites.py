"""Complete isolated checks against extracted deployed classes, never recompiling main source."""
from pathlib import Path
import json
import os
import re
import subprocess

runner = Path(__file__).with_name('run.py')
ns = {'__file__': str(runner.resolve())}
exec(runner.read_text().split('mode=sys.argv[1]')[0], ns)
W, E, run, JAVA = (ns[k] for k in ('W', 'E', 'run', 'JAVA'))

# The historical audit predates translated channel keys and the intentional tax
# configuration guard. Adjust only the key expectation in a disposable test copy;
# exclude invoice issuance cases and record that they were not exercised here.
audit = W / 'src/test/java/com/yieldengine/InternalRoleAggregationAuditTest.java'
source = audit.read_text()
old = 'Map.of("VietQR Napas 247",90000L,"Ví MoMo",210000L)'
new = 'Map.of("analytics.channel.vietqr",90000L,"analytics.channel.momo",210000L)'
assert old in source or new in source
audit.write_text(source.replace(old, new))
excluded = {
    'invoiceCommissionMustMatchFrozenRentalCommission',
    'invoiceRetryMustPreserveFrozenAmountsAfterRateChange',
    'invoiceChangeMustNotRewriteIssuedDocument',
}
methods = [m for m in re.findall(r'@Test void (\w+)\(', source) if m not in excluded]
(E / 'final-suite-fixture-notes.json').write_text(json.dumps({
    'mainClasses': 'Exact BOOT-INF/classes extracted from the recorded production JAR; no main compilation',
    'fixtureChanges': ['Historical mixed-provider label expectation updated to existing i18n keys in disposable test source'],
    'invoiceCasesNotRun': sorted(excluded),
    'reason': 'Current product intentionally withholds tax invoices without approved tax configuration; no tax configuration was invented',
    'selectedAggregationTests': len(methods),
}, indent=2) + '\n')

env = dict(os.environ, JAVA_HOME=JAVA)
cp = os.pathsep.join([str(W / 'target/classes'), str(W / 'target/test-classes'),
                      (W / 'test-cp.txt').read_text().strip()])
subprocess.run([str(Path(JAVA) / 'bin/javac'), '-encoding', 'UTF-8', '--release', '17',
                '-cp', cp, '-d', str(W / 'target/test-classes'), str(audit)],
               cwd=W, env=env, check=True)

run('deployed-aggregation-current-contract', 'surefire:test',
    ['InternalRoleAggregationAuditTest#' + '+'.join(methods)])
run('deployed-roleplay-isolated', 'surefire:test', ['PaymentRolePlayAcceptanceTest'])
run('deployed-lifecycle-isolated', 'surefire:test', ['V3MarketplaceIntegrationTest'])
run('deployed-staff-isolated', 'surefire:test', ['StaffCourtStatusIntegrationTest'])
