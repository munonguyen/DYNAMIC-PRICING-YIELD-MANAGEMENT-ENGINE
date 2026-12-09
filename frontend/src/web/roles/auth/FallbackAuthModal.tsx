import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { AuthSession } from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import { ArenaPulseLogo } from '@shared/components/ui/ArenaPulseLogo';
import { ActionButton } from '@shared/components/ui/FairwayControls';

interface FallbackAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (session: AuthSession) => void;
}

export const FallbackAuthModal: React.FC<FallbackAuthModalProps> = ({
  open,
  onClose,
  onAuthenticated,
}) => {
  const { t } = useTranslation();
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const auth = await marketplaceApi.authenticate(loginUsername, loginPassword, 'LOGIN');
    onAuthenticated(auth);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs overscroll-contain"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.24, ease: EXPO_EASE }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-heading"
            className="w-full max-w-md rounded-[28px] bg-white p-7 text-[#0F172A] shadow-2xl border border-neutral-200"
          >
            <div className="flex items-center justify-between">
              <div className="space-y-1.5">
                <ArenaPulseLogo variant="dark" size="sm" />
                <h3 id="auth-modal-heading" className="text-lg font-semibold">
                  {t('userExtra.roleCenter.modalTitle')}
                </h3>
              </div>
              <button
                type="button"
                aria-label={t('userExtra.roleCenter.closeModalAria')}
                onClick={onClose}
                className="self-start rounded-full px-2.5 py-1 text-xs font-medium text-neutral-500 hover:bg-neutral-100"
              >
                {t('common.close')}
              </button>
            </div>
            <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="fairway-user" className="mb-1 block text-xs font-medium text-neutral-700">
                  {t('userExtra.roleCenter.usernameLabel')}
                </label>
                <input
                  id="fairway-user"
                  name="username"
                  type="text"
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  className="w-full rounded-2xl border border-neutral-200 bg-[#F8F9FA] px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="fairway-pass" className="mb-1 block text-xs font-medium text-neutral-700">
                  {t('userExtra.roleCenter.passwordLabel')}
                </label>
                <input
                  id="fairway-pass"
                  name="password"
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full rounded-2xl border border-neutral-200 bg-[#F8F9FA] px-4 py-2.5 text-sm"
                />
              </div>
              <ActionButton type="submit" variant="forest" size="md" className="w-full">
                {t('userExtra.roleCenter.submitLogin')}
              </ActionButton>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
