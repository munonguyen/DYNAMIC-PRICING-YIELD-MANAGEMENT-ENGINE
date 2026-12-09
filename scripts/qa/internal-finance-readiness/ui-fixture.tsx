// Isolated integration fixtures: no real accounts, payments, or network APIs.
import React from 'react';
import { createRoot } from 'react-dom/client';
import '/src/index.css';
import i18n from '/src/shared/i18n';
import { marketplaceApi as api } from '/src/shared/api/marketplaceApi';
import { PayOsReviewPanel } from '/src/web/roles/accountant/components/PayOsReviewPanel';
import { AccountantAuditPortal } from '/src/web/roles/accountant/components/AccountantAuditPortal';
import { AdminPlatformDashboard } from '/src/web/roles/admin/components/AdminPlatformDashboard';
import { AdminExecutivePortal } from '/src/web/roles/admin/components/AdminExecutivePortal';
import { VenueOperationsDashboard } from '/src/web/roles/staff/components/VenueOperationsDashboard';
import { LessorPartnerPortal } from '/src/web/roles/lessor/components/LessorPartnerPortal';
import { BookingOrderDetailModal } from '/src/web/roles/staff/components/BookingOrderDetailModal';

const params = new URLSearchParams(location.search);
const mode = params.get('mode');
const errors: string[] = [], checks: string[] = [];
window.addEventListener('error', e => errors.push(e.message));
window.addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
window.fetch = async () => { throw Error('Unexpected API call in local fixture'); };
const noop = () => {};
const delay = (ms: number) => new Promise(r => setTimeout(r, ms));
const ok = (value: unknown, label: string) => { if (!value) throw Error(label); checks.push(label); };
const analytics = { scope: 'PLATFORM', tenantId: null, dataSource: 'POSTGRESQL_DB', queryLatencyMs: 1,
  indexedDocuments: 0, grossRevenue: 0, escrowHeld: 0, commissionAmount: 0, withdrawableBalance: 0,
  totalBookings: 0, pendingCheckins: 0, avgOccupancyPct: 0, dailyRevenue: [], hourlyOccupancy: [],
  channelBreakdown: [], courtPerformance: [], recentOrders: [] };
const session = { accessToken: 'fixture-only', userId: 'fixture-user', username: 'fixture-reviewer',
  fullName: 'Fixture Reviewer', email: 'fixture@example.test', expiresAt: '2030-01-01T00:00:00Z',
  roles: [{ roleCode: 'MANAGER', scope: 'TENANT', tenantId: 'fixture-tenant' }] };
const report = { totalActiveOrders: 0, completedOrders: 0, confirmedOrders: 0, cancelledOrders: 0,
  noShowOrders: 0, vatInvoiceRequiredCount: 0, vatInvoiceIssuedCount: 0, grossMerchandiseValue: 0,
  onlineEscrowCollected: 0, counterRemainingCash: 0, totalCustomerRefunded: 0, pendingCustomerRefunds: 0,
  totalForfeitedDeposits: 0, realizedCompletedCommission: -110000, realizedForfeitCommission: 0,
  realizedPlatformRevenue: -110000, accruedConfirmedCommission: 0, grossSystemRevenue: -110000,
  effectiveTakeRatePct: 0, estimatedVatPayable: -10000, estimatedGatewayFeeCost: 0,
  netPlatformRevenueAfterVat: -100000, totalPartnerGrossPayable: 0, totalPartnerAccruedPayable: 0,
  totalPartnerDisbursed: 0, remainingPartnerPayable: 0, dailySeries: [], partnerSettlements: [],
  pendingPayoutRequests: [], settlementHistory: [], sportBreakdown: [], gatewayBreakdown: [],
  orderRows: [], vatInvoices: [] };
const order = { orderId: 'FIXTURE-01', reservationId: 'fixture-reservation', providerId: 'fixture-tenant',
  groupId: 'fixture-group', groupName: 'Fixture court', venueName: 'Fixture venue', sportName: 'Pickleball',
  unitNumber: '01', slotLabel: '16:00–18:00', customerName: 'Fixture Guest', customerPhone: '+84900000000',
  courtPrice: 300000, addOnTotal: 0, paidEscrow: 90000, remainingAtVenue: 210000,
  paymentGateway: 'PAYOS', qrCode: '', status: 'COMPLETED', createdAtLabel: '04/12/2026',
  slotStart: '2026-12-04T09:00:00Z', slotEnd: '2026-12-04T11:00:00Z' };

async function main() {
  await i18n.changeLanguage(params.get('lang') || 'vi');
  for (const name of ['fetchAdminTenantsStrict','fetchAdminCommissionRulesStrict','fetchAdminLedgerEntriesStrict',
    'listLessorApplicationsStrict','fetchAdminAuditLogsStrict','getVenueOrders','getVenueStaff','listLessorReviews']) {
    api[name] = async () => [];
  }
  api.fetchPlatformRevenueReportStrict = async () => report;
  api.getReconciliationStrict = async () => { throw Error('Fixture reconciliation unavailable'); };
  api.fetchCommissionAuditStrict = async () => ({ entries: [], totalEntries: 0 });
  api.fetchLessorAnalytics = async () => analytics;
  api.fetchPlatformAnalytics = async () => { throw Error('Fixture analytics unavailable'); };
  api.listAdminAccounts = async () => ({ accounts: [], source: 'API' });
  api.getTenantEscrowWallet = async () => { throw Error('Fixture wallet unavailable'); };
  api.getPayOsReviewQueue = async () => mode === 'payos-empty' ? [] : [{ id: 'review-fixture',
    orderCode: 1000000000001, reference: 'FIXTURE-EXTRA-TRANSFER', amount: 90000,
    reason: 'ADDITIONAL_TRANSFER', receivedAt: '2026-12-04T07:00:00Z' }];
  let closeCalls = 0;
  api.closePayOsReview = async () => { closeCalls++; throw Error('Unsafe closure attempted'); };
  api.getVenueOperationsDashboard = async () => ({ updatedAt: '2026-12-04T07:00:00Z', today: '2026-12-04',
    revenue: { today: 90000, week: 90000, month: 90000 },
    counterRevenue: { today: 50000, week: 50000, month: 50000 },
    totalRevenue: { today: 140000, week: 140000, month: 140000 }, activity: [] });
  const root = createRoot(document.getElementById('root')!);
  const components = {
    payos: <PayOsReviewPanel/>, 'payos-empty': <PayOsReviewPanel/>,
    accountant: <AccountantAuditPortal session={session} sports={[]} controlledTab="OPERATIONS"/>,
    admin: <AdminPlatformDashboard analytics={analytics} reconciliation={null} listings={[]} days={7}
      onChangeDays={noop} onSyncAll={noop} totalProviders={0} publishedGroups={0} totalGroups={0} totalPhysicalCourts={0}/>,
    executive: <AdminExecutivePortal session={session} activeRole="ADMIN" sports={[]} listings={[]}
      reconciliation={null} kycQueue={[]} reviewingId={null} staffChatEnabled={false}
      onAddSportDemo={async () => {}} onReviewApplication={noop} onToggleStaffChat={noop} onOpenChatDrawer={noop}/>,
    staff: <VenueOperationsDashboard tenantId="fixture-tenant" revision={0} orders={[order, {...order, orderId: 'FIXTURE-02', status: 'CONFIRMED'}]}/>,
    lessor: <LessorPartnerPortal session={session} activeRole="MANAGER" sports={[]} listings={[]}
      controlledTab="ESCROW_WALLET" staffChatEnabled={false} onToggleStaffChat={noop} onOpenChatDrawer={noop}
      onUpdateListingPricing={noop} onUpdateListingServices={noop} onToggleListingPublished={noop}
      onCreateListingSlot={async () => {}} onCreateNewListing={async () => {}} onUpdateProviderProfile={noop}/>,
    modal: <BookingOrderDetailModal order={order} courtListing={null} isStaffOnly={false} allowEditAddOns={false}
      onClose={noop} onStartCheckIn={noop} onMarkNoShow={noop} onUpdateOrderAddOns={noop}/>,
  };
  root.render(components[mode!]);
  await delay(1200);
  const body = document.body.innerText;
  ok(body.length > 100, 'Actual component renders content');
  if (mode === 'payos') {
    ok(body.includes('FIXTURE-EXTRA-TRANSFER'), 'Unresolved receipt remains in queue');
    ok(!document.querySelector('textarea'), 'Unavailable note-only closure form is absent');
    ok(closeCalls === 0, 'No financial closure request');
  }
  if (mode === 'payos-empty') ok(document.querySelector('table') === null, 'Empty queue has explicit empty state');
  if (mode === 'accountant') {
    ok(body.includes('Một số nguồn dữ liệu kế toán') || body.includes('Some accounting feeds'), 'Partial reconciliation failure is visible');
    ok(/-110[.,]000/.test(body), 'Signed negative revenue is preserved');
  }
  if (mode === 'admin') ok(!body.includes('+12.4%'), 'No fabricated growth metric');
  if (mode === 'executive') ok(body.includes('Fixture analytics unavailable'), 'Analytics failure is visible');
  if (mode === 'lessor') ok(body.includes('Fixture wallet unavailable'), 'Wallet failure is visible');
  if (mode === 'staff') ok(/50[.,]000/.test(body), 'Counter receipt value comes from authoritative snapshot');
  ok(document.documentElement.scrollWidth <= window.innerWidth, 'No page horizontal overflow');
  ok(errors.length === 0, 'No browser runtime errors');
  document.getElementById('qa')!.textContent = JSON.stringify({ mode, language: i18n.language, width: innerWidth,
    checks, errors, externalApiCalls: false, productionWrites: false });
}
main().catch(e => document.getElementById('qa')!.textContent = JSON.stringify({ mode, error: String(e), errors,
  body: document.body.innerText.slice(0, 1800), width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
