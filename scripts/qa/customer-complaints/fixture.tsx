import React from 'react';
import { createRoot } from 'react-dom/client';
import i18n from '/src/shared/i18n';
import '/src/index.css';
import { CustomerComplaintPanel } from '/src/web/roles/user/components/CustomerComplaintPanel';
import { ComplaintReviewPanel } from '/src/web/roles/accountant/components/ComplaintReviewPanel';
import { CustomerRefundPanel } from '/src/web/roles/accountant/components/CustomerRefundPanel';
import { marketplaceApi } from '/src/shared/api/marketplaceApi';

const params = new URLSearchParams(location.search);
const mode = params.get('mode') || 'finance';
const lang = params.get('lang') || 'vi';
await i18n.changeLanguage(lang);
const now = new Date().toISOString();
let complaint: any = {
  id: '3c8da915-142b-4fee-a973-c67073653159', reservationId: '61804c38-505a-4cda-a685-b368c675818d',
  tenantId: '2bf28ad8-496c-4609-905b-8ed328c70994', venueName: 'Arena Riverside', groupName: 'Sân Pickleball · Court 03',
  slotStart: now, status: 'UNDER_REVIEW', category: 'SERVICE_QUALITY',
  subject: lang === 'vi' ? 'Đề nghị kiểm tra chất lượng sân' : 'Please review the court conditions',
  description: lang === 'vi' ? 'Sân bị đọng nước khi đến nhận sân, chúng tôi không thể sử dụng đủ thời gian đã đặt. Tôi đã gửi ảnh và mong được kiểm tra khoản hoàn.' : 'The court was waterlogged at arrival, so we could not use the full booked session. Please review the attached evidence and refund request.',
  requestedAmount: 90000, approvedAmount: 0, paidAmount: 300000, refundedAmount: 0, minimumRefundAmount: 0,
  refundObligationId: null, bankCode: 'VCB', recipientAccount: '1234567890', recipientName: 'NGUYEN VAN AN',
  createdAt: now, updatedAt: now, version: 0,
};
let events: any[] = [{ id: 'event-1', actorRole: 'USER', action: 'SUBMITTED', message: complaint.description, createdAt: now }];
let evidence: any[] = [{ id: 'evidence-1', filename: 'court-condition.jpg', contentType: 'image/jpeg', size: 182400, sha256: 'a'.repeat(64), createdAt: now }];
if (mode === 'customer') evidence = [];
let firstDecisionConflict = true;
let exists = mode !== 'customer';
let remaining = 90000;
const requests: { path: string; body: any }[] = [];
const errors: string[] = [];
window.addEventListener('error', (event) => errors.push(event.message));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));
marketplaceApi.setAccessToken('isolated-fixture-session');
const detail = () => ({ complaint: { ...complaint }, events: [...events], evidence: [...evidence] });
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
window.fetch = async (input, init = {}) => {
  const url = new URL(String(input), location.origin); const path = url.pathname.replace('/api/v1', '');
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
  requests.push({ path, body });
  if (path === '/complaints' && init.method === 'POST') { exists = true; complaint = { ...complaint, ...body, status: 'SUBMITTED' }; return reply(detail(), 201); }
  if (path === '/complaints') return reply(exists ? [complaint] : []);
  if (path === '/finance/complaints') return reply([complaint]);
  if (path.endsWith('/decisions')) {
    if (firstDecisionConflict) { firstDecisionConflict = false; return reply({ message: 'This case changed. Please refresh.' }, 409); }
    if (body.version !== complaint.version) return reply({ message: 'This case changed. Please refresh.' }, 409);
    complaint = { ...complaint, status: ({ START_REVIEW: 'UNDER_REVIEW', REQUEST_INFORMATION: 'NEEDS_INFORMATION', APPROVE_REFUND: 'REFUND_APPROVED', REJECT: 'REJECTED', RESOLVE: 'RESOLVED' } as any)[body.action], version: complaint.version + 1,
      approvedAmount: body.approvedAmount || 0, refundObligationId: body.action === 'APPROVE_REFUND' ? 'refund-obligation-1' : null };
    events.push({ id: `event-${events.length + 1}`, actorRole: 'ACCOUNTANT', action: body.action, message: body.note, createdAt: now });
    return reply(detail());
  }
  if (path.endsWith('/messages')) { events.push({ id: 'message-1', actorRole: 'USER', action: 'MESSAGE', message: body.message, createdAt: now }); complaint.version++; return reply(detail()); }
  if (path.endsWith('/evidence') && init.method === 'POST') { evidence.push({ id: 'evidence-2', filename: body.get('file').name, contentType: 'application/pdf', size: 1000, sha256: 'b'.repeat(64), createdAt: now }); complaint.version++; return reply(detail()); }
  if (path === '/finance/refunds') return reply([{ id: 'refund-obligation-1', reservationId: complaint.reservationId, tenantId: complaint.tenantId, amount: 90000, recordedAmount: 90000 - remaining, remainingAmount: remaining, status: 'PENDING', createdAt: now }]);
  if (path.endsWith('/receipts')) {
    if (init.method === 'POST') { remaining -= body.amount; return reply({ ...body, id: 'receipt-1' }); }
    return reply([]);
  }
  if (path.startsWith('/complaints/')) return reply(detail());
  throw new Error(`Unexpected fixture request: ${path}`);
};

createRoot(document.getElementById('root')!).render(<main className="mx-auto min-h-screen max-w-7xl px-3 py-6 sm:px-8 sm:py-10">
  <header className="mb-6 flex items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-800">ARENAPULSE</p><h1 className="mt-1 text-xl font-bold text-slate-900">{lang === 'vi' ? 'Chăm sóc khách hàng & đối soát' : 'Customer care & reconciliation'}</h1></div><span className="rounded-full border border-emerald-200 bg-white px-3 py-1 text-[10px] text-emerald-900">{lang === 'vi' ? 'Không gian làm việc' : 'Workspace'}</span></header>
  {mode === 'customer' ? <div className="mx-auto max-w-2xl"><CustomerComplaintPanel reservationId={complaint.reservationId} paidAmount={300000} /></div> : mode === 'finance' ? <ComplaintReviewPanel /> : <CustomerRefundPanel />}
</main>);

const delay = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => unknown) { for (let i = 0; i < 120; i++) { if (check()) return; await delay(); } throw new Error('UI condition timed out'); }
const checks: string[] = [];
function ok(value: unknown, message: string) { if (!value) throw new Error(message); checks.push(message); }
const button = (vi: string, en: string) => [...document.querySelectorAll('button')].find((el) => el.textContent?.trim().includes(lang === 'vi' ? vi : en))!;
const fill = (name: string, value: string) => {
  const el = document.querySelector(`[name="${name}"]`) as HTMLInputElement;
  if (!el) throw new Error(`Missing field ${name}`);
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true }));
};
async function run() {
  await delay(400);
  if (mode === 'customer') {
    await until(() => button('Gửi khiếu nại', 'Open a complaint')); button('Gửi khiếu nại', 'Open a complaint').click();
    await until(() => document.querySelector('form')); fill('subject', complaint.subject); fill('description', complaint.description);
    (document.querySelector('input[type="checkbox"]') as HTMLInputElement).click(); await delay();
    fill('requestedAmount', '90000'); fill('bankCode', 'VCB'); fill('recipientAccount', '1234567890'); fill('recipientName', 'NGUYEN VAN AN');
    (document.querySelector('form') as HTMLFormElement).requestSubmit(); await until(() => exists && !document.querySelector('[name="subject"]'));
    ok(requests.some((r) => r.path === '/complaints' && r.body?.requestedAmount === 90000), 'Customer submits a reservation-bound refund complaint');
    ok(document.body.textContent?.includes(complaint.subject), 'Submitted case is visible to customer');
    await until(() => document.querySelector('input[type="file"]'));
    const data = new DataTransfer(); data.items.add(new File(['%PDF-1.4 fixture'], 'booking-receipt.pdf', { type: 'application/pdf' }));
    const input = document.querySelector('input[type="file"]') as HTMLInputElement; input.files = data.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => evidence.length === 1); ok(true, 'Private evidence upload remains attached to the case');
  } else if (mode === 'finance') {
    await until(() => button(complaint.subject, complaint.subject)); button(complaint.subject, complaint.subject).click();
    await until(() => document.querySelector('form [name="note"]'));
    ok(document.body.textContent?.includes('300'), 'Reviewer sees verified collection alongside requested refund');
    const decisionForm = document.querySelector('[name="note"]')!.closest('form')!;
    const select = decisionForm.querySelector('select') as HTMLSelectElement;
    select.value = 'APPROVE_REFUND'; select.dispatchEvent(new Event('change', { bubbles: true })); await delay();
    const note = decisionForm.querySelector('textarea') as HTMLTextAreaElement;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(note, 'Reviewed booking, evidence and verified customer bank account.'); note.dispatchEvent(new Event('input', { bubbles: true }));
    const amount = decisionForm.querySelector('input[type="number"]') as HTMLInputElement;
    if (amount) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(amount, '90000'); amount.dispatchEvent(new Event('input', { bubbles: true })); }
    await delay(); decisionForm.requestSubmit();
    await until(() => document.querySelector('[role="alert"]') && !(decisionForm.querySelector('button[type="submit"]') as HTMLButtonElement).disabled);
    ok((decisionForm.querySelector('textarea') as HTMLTextAreaElement).value.length > 10 && complaint.status === 'UNDER_REVIEW', 'Rejected decision preserves input and leaves case unchanged');
    decisionForm.requestSubmit();
    await until(() => complaint.status === 'REFUND_APPROVED' && !document.querySelector('[name="note"]'));
    ok(requests.some((r) => r.path.endsWith('/decisions') && r.body.version === 0 && r.body.approvedAmount === 90000), 'Finance decision submits version, reason and approved amount');
    ok(complaint.refundedAmount === 0 && !!document.querySelector('a[href="#customer-refunds"]'), 'Approval leads to reconciliation without claiming a completed bank refund');
  } else {
    await until(() => button('Đối soát', 'Reconcile')); button('Đối soát', 'Reconcile').click(); await until(() => document.querySelector('form'));
    fill('amount', '30000'); fill('bankCode', 'VCB'); fill('transferReference', 'RF-BROWSER-UNIQUE'); fill('recipientAccount', '1234567890');
    fill('recipientName', 'NGUYEN VAN AN'); fill('evidenceReference', 'bank/statement/fixture'); fill('transferredAt', '2026-12-03T14:00'); fill('reconciliationNote', 'Statement and recipient checked in isolated fixture.');
    const input = document.querySelector('input[type="file"]') as HTMLInputElement; const data = new DataTransfer(); data.items.add(new File(['private statement'], 'bank-statement.pdf')); input.files = data.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => !(document.querySelector('button[type="submit"]') as HTMLButtonElement).disabled);
    (document.querySelector('form') as HTMLFormElement).requestSubmit(); await until(() => remaining === 60000 && !document.querySelector('form'));
    const recorded = requests.find((r) => r.path.endsWith('/receipts') && r.body?.amount === 30000);
    ok(recorded?.body.evidenceSha256?.length === 64, 'Bank receipt retains selected evidence hash');
    ok(remaining === 60000, 'Partial reconciliation refreshes the remaining obligation');
  }
  await delay(120);
  ok(document.documentElement.scrollWidth <= window.innerWidth, 'Layout fits viewport without horizontal overflow');
  ok(errors.length === 0, 'No browser runtime errors');
  document.getElementById('qa')!.textContent = JSON.stringify({ mode, lang, width: innerWidth, checks, errors, productionRequests: false });
}
run().catch((error) => { document.getElementById('qa')!.textContent = JSON.stringify({ error: String(error), errors, mode, body: document.body.innerText.slice(-2500) }); });
