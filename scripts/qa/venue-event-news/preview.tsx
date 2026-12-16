import React from 'react';
import { createRoot } from 'react-dom/client';
import { LessorPartnerPortal } from '../../../frontend/src/web/roles/lessor/components/LessorPartnerPortal';
import { NewsPage } from '../../../frontend/src/web/roles/user/pages/NewsPage';
import '../../../frontend/src/index.css';
import i18n from '../../../frontend/src/shared/i18n';
import type { AuthSession, RoleCode } from '../../../frontend/src/shared/types/marketplace';
import { marketplaceApi } from '../../../frontend/src/shared/api/marketplaceApi';

const query = new URLSearchParams(location.search);
const role = (query.get('role') || 'USER') as RoleCode;
const signedIn = role !== 'USER';
const tenantId = '10000000-0000-0000-0000-000000000001';
const session = signedIn ? {
  accessToken: 'isolated-news-ui-fixture', userId: '20000000-0000-0000-0000-000000000001',
  username: 'news-fixture', fullName: 'News Fixture', email: 'news@example.test', expiresAt: '2030-01-01T00:00:00Z',
  roles: [{ roleCode: role, scope: role === 'ADMIN' ? 'PLATFORM' : 'TENANT', tenantId }],
} as AuthSession : null;
marketplaceApi.setAccessToken(session?.accessToken ?? null);
void i18n.changeLanguage(query.get('lang') || 'vi').then(() => {
  createRoot(document.getElementById('root')!).render(
    query.get('portal') === '1' && session ? <LessorPartnerPortal session={session} activeRole={role} sports={[]} listings={[]} staffChatEnabled={false} onToggleStaffChat={() => {}} onOpenChatDrawer={() => {}} onNavigate={() => {}} onUpdateListingPricing={() => {}} onUpdateListingServices={() => {}} onToggleListingPublished={() => {}} onCreateListingSlot={async () => {}} onCreateNewListing={async () => {}} onUpdateProviderProfile={() => {}} /> : <NewsPage activeRole={role} session={session} onNavigate={() => {}} managementOnly={query.get('workspace') === '1'} managementTenantId={query.get('workspace') === '1' ? tenantId : null} />
  );
});
