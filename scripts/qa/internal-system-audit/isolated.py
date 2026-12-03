from pathlib import Path
import sys,json,shutil,zipfile
runner=Path(__file__).with_name('run.py');ns={'__file__':str(runner.resolve())};exec(runner.read_text().split("mode=sys.argv[1]")[0],ns)
W=ns['W'];run=ns['run'];mode=sys.argv[1]
if mode=='source':
 shutil.rmtree(W/'target',ignore_errors=True)
 run('source-units','test',['ConflictAndReconciliationTest','PaymentWorkflowValidationTest','CheckInPinSecurityTest','SearchAndAnalyticsServiceTest','HoldExpirySweeperAndHousekeepingTest','InventoryAndPolicyValidatorTest','LessorComplianceValidatorTest','MeteredRentalServiceTest','SimulationControllerRbacTest'])
 run('source-accuracy','test',['InternalSystemAccuracyAuditTest'])
 shutil.copytree(W/'target/classes',W/'compiled-source-final',dirs_exist_ok=True)
elif mode=='production-critical':
 shutil.rmtree(W/'target/classes',ignore_errors=True);(W/'target/classes').mkdir()
 with zipfile.ZipFile(W/'deployed.jar') as jar:
  for entry in jar.infolist():
   if entry.filename.startswith('BOOT-INF/classes/') and not entry.is_dir():
    p=W/'target/classes'/entry.filename.removeprefix('BOOT-INF/classes/');p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(jar.read(entry))
 for phase,classes in [('deployed-accuracy',['InternalSystemAccuracyAuditTest']),('deployed-payos-isolated',['PayOsCollectionIntegrationTest']),('deployed-contact-isolated',['CheckoutContactVerificationIntegrationTest']),('deployed-multihour-isolated',['MultiHourBookingAndHorizonIntegrationTest'])]:run(phase,'surefire:test',classes)
