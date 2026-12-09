import React, { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import type { RoleSystemId } from './roleNavigationTypes';

interface RoleSystemFrameProps {
  system: RoleSystemId;
  className?: string;
  loadingLabel?: string;
  children: React.ReactNode;
}

/**
 * Semantic outer layout boundary for each independent role system
 * (user, lessor, staff, accountant, moderator, admin, auth).
 * Ensures every role workspace isolates its own layout tree and lazy boundary.
 */
export const RoleSystemFrame: React.FC<RoleSystemFrameProps> = ({
  system,
  className = '',
  loadingLabel,
  children,
}) => {
  const { t } = useTranslation();

  return (
    <div data-role-system={system} className={className}>
      <Suspense
        fallback={
          <div className="mx-auto max-w-[1400px] px-6 py-24 text-center text-sm text-neutral-400">
            {loadingLabel ?? t('common.loadingModule')}
          </div>
        }
      >
        {children}
      </Suspense>
    </div>
  );
};
