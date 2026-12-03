import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  KeyRound,
  Mail,
  MapPin,
  Phone,
  QrCode,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { LessorBookingOrder, QrInspectResult } from '@shared/types/marketplace';
import { formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';

export type QrModalTabId = 'SCANNER' | 'PIN_VERIFY';

interface QrCheckInScannerModalProps {
  open: boolean;
  initialTab?: QrModalTabId;
  allowedModes?: QrModalTabId[];
  initialOrder?: LessorBookingOrder | null;
  initialQuery?: string;
  providerOrders: LessorBookingOrder[];
  activeVenueName: string;
  onClose: () => void;
  onConfirmCheckIn: (orderId: string, method?: 'QR_SCAN' | 'PIN_COUNTER') => void;
  onPinFailedAttempt?: (orderId: string) => void;
}

export const QrCheckInScannerModal: React.FC<QrCheckInScannerModalProps> = ({
  open,
  initialTab = 'SCANNER',
  allowedModes = ['SCANNER', 'PIN_VERIFY'],
  initialOrder = null,
  initialQuery = '',
  providerOrders,
  activeVenueName,
  onClose,
  onConfirmCheckIn,
  onPinFailedAttempt,
}) => {
  const { t } = useTranslation();
  const effectiveAllowed: QrModalTabId[] =
    allowedModes.length > 0 ? allowedModes : ['SCANNER', 'PIN_VERIFY'];
  const supportsQr = effectiveAllowed.includes('SCANNER');
  const supportsPin = effectiveAllowed.includes('PIN_VERIFY');

  const resolveInitialTab = (): QrModalTabId =>
    effectiveAllowed.includes(initialTab) ? initialTab : effectiveAllowed[0];

  const [tab, setTab] = useState<QrModalTabId>(resolveInitialTab);
  const [tokenInput, setTokenInput] = useState<string>(initialQuery);
  const [inspectResult, setInspectResult] = useState<QrInspectResult | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [phoneLast4Check, setPhoneLast4Check] = useState<string>('');
  const [qrChallengeError, setQrChallengeError] = useState<string | null>(null);
  const [confirmingQr, setConfirmingQr] = useState(false);
  const [confirmedQrHere, setConfirmedQrHere] = useState(false);
  const [confirmedCounterAmount, setConfirmedCounterAmount] = useState(0);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const pendingOrders = providerOrders.filter((o) => o.status === 'CONFIRMED');
  const [pinTargetOrderId, setPinTargetOrderId] = useState<string>('');
  const [pinCodeInput, setPinCodeInput] = useState<string>('');
  const [pinPhoneLast4Input, setPinPhoneLast4Input] = useState<string>('');
  const [pinVerifying, setPinVerifying] = useState<boolean>(false);
  const [pinFeedback, setPinFeedback] = useState<{
    ok: boolean;
    message: string;
    locked?: boolean;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    const nextTab = resolveInitialTab();
    setTab(nextTab);
    setPhoneLast4Check('');
    setQrChallengeError(null);
    setConfirmedQrHere(false);
    setConfirmedCounterAmount(0);
    setStatusNotice(null);
    setCameraError(null);
    setPinCodeInput('');
    setPinPhoneLast4Input('');
    setPinFeedback(null);

    const defaultPinTarget =
      initialOrder?.orderId ?? pendingOrders[0]?.orderId ?? providerOrders[0]?.orderId ?? '';
    setPinTargetOrderId(defaultPinTarget);

    if (nextTab === 'SCANNER' && initialQuery.trim()) {
      setTokenInput(initialQuery.trim());
      void runInspect(initialQuery.trim());
    } else if (nextTab === 'SCANNER') {
      setInspectResult(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, allowedModes.join(','), initialOrder?.orderId, initialQuery]);

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const runInspect = async (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    setTokenInput(clean);
    setInspecting(true);
    setPhoneLast4Check('');
    setQrChallengeError(null);
    setConfirmedQrHere(false);
    setConfirmedCounterAmount(0);
    setStatusNotice(null);
    try {
      setInspectResult(null);
      const res = await marketplaceApi.inspectQrTicket(clean, providerOrders);
      setInspectResult(res);
    } catch (error) {
      setStatusNotice(error instanceof Error ? error.message : t('opsExtra.staff.qrModal.inspectErrorFallback'));
    } finally {
      setInspecting(false);
    }
  };

  useEffect(() => {
    if (!cameraActive || !open || tab !== 'SCANNER') return;
    let rafId = 0;
    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= video.HAVE_ENOUGH_DATA) {
        const w = video.videoWidth || 480;
        const h = video.videoHeight || 360;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h);
          const img = ctx.getImageData(0, 0, w, h);
          const decoded = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
          if (decoded?.data) {
            stopCamera();
            setStatusNotice(t('opsExtra.staff.qrModal.cameraDecodedNotice'));
            void runInspect(decoded.data);
            return;
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive, open, tab]);

  const startCamera = async () => {
    setCameraError(null);
    setStatusNotice(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(t('opsExtra.staff.qrModal.cameraUnsupported'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setCameraError(t('opsExtra.staff.qrModal.cameraDenied'));
    }
  };

  const handleDecodeUploadedImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    setStatusNotice(null);

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 400;
        canvas.height = img.naturalHeight || 400;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height);
        if (!decoded?.data) {
          setCameraError(t('opsExtra.staff.qrModal.uploadDecodeFailed'));
          return;
        }
        setStatusNotice(t('opsExtra.staff.qrModal.uploadDecodeSuccess', { filename: file.name }));
        void runInspect(decoded.data);
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const selectedPinOrder =
    providerOrders.find((o) => o.orderId === pinTargetOrderId) ??
    pendingOrders[0] ??
    providerOrders[0] ??
    null;

  const handleConfirmQrWithChallenge = async () => {
    if (!inspectResult?.valid || !inspectResult.orderId) return;
    setQrChallengeError(null);
    setConfirmingQr(true);
    try {
      const res = await marketplaceApi.confirmQrCheckInWithPhoneChallenge(
        tokenInput,
        phoneLast4Check, inspectResult.remainingAtVenue ?? 0
      );
      if (!res.ok) {
        setQrChallengeError(res.message);
        return;
      }
      const targetOrderId = inspectResult.orderId;
      onConfirmCheckIn(targetOrderId, 'QR_SCAN');
      setConfirmedQrHere(true);
      setConfirmedCounterAmount(inspectResult.remainingAtVenue ?? 0);
      setInspectResult({
        ...inspectResult,
        valid: false,
        verdictCode: 'ALREADY_USED',
        unusedAntiReplay: false,
        verdictMessage: t('opsExtra.staff.qrModal.confirmedVerdictMessage'),
        remainingAtVenue: 0,
        status: 'COMPLETED',
      });
    } finally {
      setConfirmingQr(false);
    }
  };

  const handleSubmitPinVerify = async () => {
    if (!selectedPinOrder) return;
    setPinVerifying(true);
    try {
      const res = await marketplaceApi.verifyPinAtVenue(
        selectedPinOrder,
        pinCodeInput,
        pinPhoneLast4Input, selectedPinOrder.remainingAtVenue
      );
      setPinFeedback({
        ok: res.ok,
        message: res.message,
        locked: res.locked,
      });
      if (res.ok) {
        onConfirmCheckIn(selectedPinOrder.orderId, 'PIN_COUNTER');
      } else if (res.remainingAttempts !== undefined) {
        onPinFailedAttempt?.(selectedPinOrder.orderId);
      }
    } finally {
      setPinVerifying(false);
    }
  };

  const maskPhoneSafe = (raw: string) => {
    const clean = raw.replace(/\s+/g, '');
    return clean.length >= 4 ? `${clean.slice(0, 4)} ••• •••` : t('opsExtra.staff.qrModal.protectedPhone');
  };

  if (!open) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.28, ease: EXPO_EASE }}
          className="max-h-[92vh] w-full max-w-3xl overflow-hidden rounded-[28px] border border-neutral-200 bg-white shadow-2xl flex flex-col"
        >
          {/* EXECUTIVE MODAL HEADER */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-100 bg-[#F8FAFC] px-6 py-4 sm:px-7 sm:py-5">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#16422C]">
                {tab === 'SCANNER' ? (
                  <>
                    <QrCode className="h-3.5 w-3.5" /> {t('opsExtra.staff.qrModal.badgeScanner')}
                  </>
                ) : (
                  <>
                    <KeyRound className="h-3.5 w-3.5" /> {t('opsExtra.staff.qrModal.badgePin')}
                  </>
                )}
              </div>
              <h3 className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A]">
                {tab === 'SCANNER'
                  ? t('opsExtra.staff.qrModal.titleScanner')
                  : t('opsExtra.staff.qrModal.titlePin')}
              </h3>
              <p className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
                <MapPin className="h-3.5 w-3.5 text-[#16422C]" />
                {activeVenueName}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {supportsQr && supportsPin && (
                <div className="inline-flex rounded-full border border-neutral-200 bg-white p-1 text-xs shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setTab('SCANNER')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition cursor-pointer ${
                      tab === 'SCANNER'
                        ? 'bg-[#16422C] text-white'
                        : 'text-neutral-600 hover:text-[#0F172A]'
                    }`}
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    {t('opsExtra.staff.qrModal.tabScanner')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopCamera();
                      setTab('PIN_VERIFY');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition cursor-pointer ${
                      tab === 'PIN_VERIFY'
                        ? 'bg-[#16422C] text-white'
                        : 'text-neutral-600 hover:text-[#0F172A]'
                    }`}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {t('opsExtra.staff.qrModal.tabPin')}
                  </button>
                </div>
              )}

              <button
                type="button"
                aria-label={t('opsExtra.staff.qrModal.closeAria')}
                onClick={() => {
                  stopCamera();
                  onClose();
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-500 hover:bg-neutral-100 hover:text-[#0F172A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto p-6 sm:p-7">
            {tab === 'SCANNER' && supportsQr ? (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
                  {/* Camera & File Upload Column */}
                  <div className="md:col-span-5 space-y-3">
                    <div className="relative flex aspect-square flex-col items-center justify-center overflow-hidden rounded-2xl border border-neutral-200 bg-[#F4F8F4] p-4 text-center">
                      {cameraActive ? (
                        <>
                          <video
                            ref={videoRef}
                            className="h-full w-full rounded-xl object-cover"
                            muted
                            playsInline
                          />
                          <div className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-[#84CC16] shadow-[0_0_0_9999px_rgba(0,0,0,0.22)]" />
                        </>
                      ) : (
                        <div className="space-y-2.5 text-xs text-neutral-600">
                          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#16422C] shadow-xs">
                            <Camera className="h-6 w-6" />
                          </div>
                          <p className="font-semibold text-[#0F172A]">
                            {t('opsExtra.staff.qrModal.cameraFrameTitle')}
                          </p>
                          <p className="text-[11px] leading-relaxed text-neutral-500">
                            {t('opsExtra.staff.qrModal.cameraFrameHint')}
                          </p>
                        </div>
                      )}
                      <canvas ref={canvasRef} className="hidden" />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={cameraActive ? stopCamera : startCamera}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition cursor-pointer ${
                          cameraActive
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#16422C] text-white hover:bg-[#123524]'
                        }`}
                      >
                        <Camera className="h-3.5 w-3.5" />
                        {cameraActive ? t('opsExtra.staff.qrModal.stopCameraBtn') : t('opsExtra.staff.qrModal.startCameraBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-xs font-semibold text-[#0F172A] hover:bg-neutral-50 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {t('opsExtra.staff.qrModal.uploadQrBtn')}
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleDecodeUploadedImage}
                        className="hidden"
                      />
                    </div>
                  </div>

                  {/* Direct Code Verification Column */}
                  <div className="md:col-span-7 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void runInspect(tokenInput);
                        }}
                        className="space-y-2"
                      >
                        <label className="block text-xs font-semibold text-[#0F172A]">
                          {t('opsExtra.staff.qrModal.ticketCodeLabel')}
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={tokenInput}
                            onChange={(e) => setTokenInput(e.target.value)}
                            placeholder={t('opsExtra.staff.qrModal.ticketCodePlaceholder')}
                            className="flex-1 rounded-xl border border-neutral-300 px-3.5 py-2.5 text-xs text-[#0F172A] focus:border-[#16422C] focus:outline-none"
                          />
                          <ActionButton type="submit" variant="forest" size="sm" disabled={inspecting}>
                            {inspecting ? t('opsExtra.staff.qrModal.checkingBtn') : t('opsExtra.staff.qrModal.checkBtn')}
                          </ActionButton>
                        </div>
                      </form>

                      <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-4 space-y-2 text-xs">
                        <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
                          <ShieldCheck className="h-4 w-4 text-[#16422C]" />
                          {t('opsExtra.staff.qrModal.counterRulesTitle')}
                        </div>
                        <ul className="space-y-1 text-[11px] text-neutral-600 list-disc pl-4">
                          <li>{t('opsExtra.staff.qrModal.counterRule1')}</li>
                          <li>{t('opsExtra.staff.qrModal.counterRule2')}</li>
                          <li>{t('opsExtra.staff.qrModal.counterRule3')}</li>
                        </ul>
                      </div>
                    </div>

                    {cameraError && (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{cameraError}</span>
                      </div>
                    )}
                    {statusNotice && (
                      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
                        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{statusNotice}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* VERIFICATION RESULT CARD */}
                {inspectResult && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`rounded-2xl border p-5 space-y-4 ${
                      inspectResult.valid || confirmedQrHere
                        ? 'border-emerald-200 bg-emerald-50/55'
                        : 'border-rose-200 bg-rose-50/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-9 w-9 items-center justify-center rounded-full text-white ${
                            inspectResult.valid || confirmedQrHere ? 'bg-emerald-600' : 'bg-rose-600'
                          }`}
                        >
                          {inspectResult.valid || confirmedQrHere ? (
                            <CheckCircle2 className="h-5 w-5" />
                          ) : (
                            <AlertCircle className="h-5 w-5" />
                          )}
                        </span>
                        <div>
                          <div className="text-sm font-bold text-[#0F172A]">
                            {confirmedQrHere
                              ? t('opsExtra.staff.qrModal.verdictConfirmed')
                              : inspectResult.valid
                                ? t('opsExtra.staff.qrModal.verdictValid')
                                : t('opsExtra.staff.qrModal.verdictInvalid')}
                          </div>
                          <p className="text-xs text-neutral-600">{inspectResult.verdictMessage}</p>
                        </div>
                      </div>
                      {inspectResult.orderId && (
                        <span className="rounded-lg bg-[#0F172A] px-3 py-1 text-[11px] font-bold text-white tabular-nums">
                          {inspectResult.orderId}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-[11px]">
                      {[
                        {
                          id: 'SIGNATURE' as const,
                          label: t('opsExtra.staff.qrModal.gateSignature'),
                          ok: inspectResult.signatureValid,
                          yes: t('opsExtra.staff.qrModal.gateValid'),
                          no: t('opsExtra.staff.qrModal.gateInvalid'),
                        },
                        {
                          id: 'VENUE' as const,
                          label: t('opsExtra.staff.qrModal.gateVenue'),
                          ok: inspectResult.venueMatched,
                          yes: t('opsExtra.staff.qrModal.gateVenueMatch'),
                          no: t('opsExtra.staff.qrModal.gateVenueMismatch'),
                        },
                        {
                          id: 'ANTI_REPLAY' as const,
                          label: t('opsExtra.staff.qrModal.gateAntiReplay'),
                          ok: inspectResult.unusedAntiReplay,
                          yes: t('opsExtra.staff.qrModal.gateUnused'),
                          no: t('opsExtra.staff.qrModal.gateUsed'),
                        },
                        {
                          id: 'TIME_WINDOW' as const,
                          label: t('opsExtra.staff.qrModal.gateTimeWindow'),
                          ok: inspectResult.notExpired,
                          yes: t('opsExtra.staff.qrModal.gateOnTime'),
                          no: t('opsExtra.staff.qrModal.gateExpired'),
                        },
                      ].map((gate) => (
                        <div
                          key={gate.id}
                          className={`rounded-xl border px-3 py-2 bg-white ${
                            gate.ok || (confirmedQrHere && gate.id === 'ANTI_REPLAY') ? 'border-emerald-200 text-emerald-900' : 'border-rose-200 text-rose-800'
                          }`}
                        >
                          <div className="font-medium text-neutral-500">{gate.label}</div>
                          <div className="mt-0.5 font-bold">{gate.ok ? gate.yes : gate.no}</div>
                        </div>
                      ))}
                    </div>

                    {inspectResult.customerName && (
                      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-neutral-200/80 bg-white p-4 sm:grid-cols-2 text-xs">
                        <div className="space-y-1.5">
                          <div className="text-[10.5px] font-bold uppercase tracking-wider text-neutral-400">
                            {t('opsExtra.staff.qrModal.customerInfoTitle')}
                          </div>
                          <div className="text-sm font-bold text-[#0F172A]">
                            {inspectResult.customerName}
                          </div>
                          <div className="flex items-center gap-1.5 text-neutral-600">
                            <Phone className="h-3.5 w-3.5 text-neutral-400" />
                            {t('opsExtra.staff.qrModal.phoneShort')}: <strong>{inspectResult.customerPhoneMasked}</strong>
                          </div>
                          <div className="flex items-center gap-1.5 text-neutral-600">
                            <Mail className="h-3.5 w-3.5 text-neutral-400" />
                            <span>{inspectResult.customerEmail}</span>
                          </div>
                          <div className="pt-0.5 font-semibold text-[#16422C]">
                            {inspectResult.unitNumber} • {inspectResult.groupName} ({inspectResult.slotLabel})
                          </div>
                        </div>

                        <div className="space-y-2.5 border-t pt-3 sm:border-t-0 sm:border-l sm:pl-4 sm:pt-0 border-neutral-100">
                          <div className="text-[10.5px] font-bold uppercase tracking-wider text-neutral-400">
                            {t('opsExtra.staff.qrModal.paymentAndVerifyTitle')}
                          </div>
                          <div className="flex justify-between">
                            <span className="text-neutral-500">{t('opsExtra.staff.qrModal.paidOnlineLabel')}</span>
                            <strong className="text-[#0E4F7E] tabular-nums">
                              {formatVnd(inspectResult.paidAmount ?? 0)}
                            </strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-neutral-500">{t('opsExtra.staff.qrModal.remainingAtVenueLabel')}</span>
                            <strong
                              className={`tabular-nums ${
                                (inspectResult.remainingAtVenue ?? 0) > 0
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {formatVnd(inspectResult.remainingAtVenue ?? 0)}
                            </strong>
                          </div>

                          {confirmedQrHere && confirmedCounterAmount > 0 && (
                            <div className="flex justify-between text-emerald-800">
                              <span>{t('opsExtra.staff.qrModal.justCollectedAtVenue')}</span>
                              <strong className="tabular-nums">{formatVnd(confirmedCounterAmount)}</strong>
                            </div>
                          )}
                          {inspectResult.valid && (
                            <div className="pt-1 space-y-1">
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={4}
                                value={phoneLast4Check}
                                onChange={(e) => {
                                  setQrChallengeError(null);
                                  setPhoneLast4Check(e.target.value.replace(/\D/g, ''));
                                }}
                                placeholder={t('opsExtra.staff.qrModal.phoneLast4Placeholder')}
                                className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-xs font-semibold tracking-wider text-[#0F172A] focus:border-[#16422C] focus:outline-none"
                              />
                              <p className="text-[10.5px] text-neutral-400">
                                {t('opsExtra.staff.qrModal.phoneLast4Hint')}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {qrChallengeError && (
                      <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{qrChallengeError}</span>
                      </div>
                    )}

                    {inspectResult.valid && inspectResult.orderId && (
                      <div className="flex justify-end">
                        <ActionButton
                          variant="forest"
                          size="md"
                          disabled={confirmingQr || phoneLast4Check.trim().length !== 4}
                          onClick={() => void handleConfirmQrWithChallenge()}
                        >
                          {confirmingQr
                            ? t('opsExtra.staff.qrModal.verifyingBtn')
                            : t('opsExtra.staff.qrModal.confirmCollectAndOpenBtn', { amount: formatVnd(inspectResult.remainingAtVenue ?? 0) })}
                        </ActionButton>
                      </div>
                    )}
                  </motion.div>
                )}
              </div>
            ) : (
              /* OPTION 2: DEDICATED NO-SCANNER 6-DIGIT PIN VERIFICATION DESK */
              <div className="space-y-5">
                <div className="flex items-start gap-3 rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-4 text-xs text-neutral-700">
                  <ShieldCheck className="h-5 w-5 text-[#16422C] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-bold text-[#0F172A]">
                      {t('opsExtra.staff.qrModal.pinFlowTitle')}
                    </div>
                    <p className="leading-relaxed text-neutral-600">
                      {t('opsExtra.staff.qrModal.pinFlowDesc')}
                    </p>
                  </div>
                </div>

                {selectedPinOrder ? (
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
                    <div className="md:col-span-6 space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 text-xs">
                      <div>
                        <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                          {t('opsExtra.staff.qrModal.pinOrderSelectLabel')}
                        </label>
                        <PillSelect
                          variant="soft"
                          ariaLabel={t('opsExtra.staff.qrModal.pinOrderSelectAria')}
                          value={selectedPinOrder.orderId}
                          onChange={(v) => {
                            setPinTargetOrderId(v);
                            setPinCodeInput('');
                            setPinPhoneLast4Input('');
                            setPinFeedback(null);
                          }}
                          options={providerOrders.slice(0, 25).map((o) => ({
                            value: o.orderId,
                            label: `${o.orderId} • ${o.customerName} (${o.unitNumber}) — ${
                              o.status === 'CONFIRMED' ? t('opsExtra.staff.qrModal.awaitingCheckinStatus') : o.status
                            }`,
                          }))}
                        />
                      </div>

                      <div className="rounded-xl bg-[#F8FAFC] p-4 space-y-2 border border-neutral-200/70">
                        <div className="flex justify-between gap-2">
                          <span className="text-neutral-500">{t('opsExtra.staff.qrModal.pinGuestLabel')}:</span>
                          <strong className="text-[#0F172A] text-right">
                            {selectedPinOrder.customerName}
                          </strong>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-neutral-500">{t('opsExtra.staff.qrModal.pinPhoneLabel')}:</span>
                          <strong className="text-[#0F172A]">
                            {maskPhoneSafe(selectedPinOrder.customerPhone)}
                          </strong>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-neutral-500">{t('opsExtra.staff.qrModal.pinCourtSlotLabel')}:</span>
                          <strong className="text-[#16422C] text-right">
                            {selectedPinOrder.unitNumber} • {selectedPinOrder.slotLabel}
                          </strong>
                        </div>
                        <div className="flex justify-between gap-2 border-t border-neutral-200/70 pt-2">
                          <span className="text-neutral-500">{t('opsExtra.staff.qrModal.paidOnlineLabel')}</span>
                          <strong className="text-[#0E4F7E] tabular-nums">
                            {formatVnd(selectedPinOrder.paidEscrow)}
                          </strong>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-neutral-500">{t('opsExtra.staff.qrModal.remainingAtVenueLabel')}</span>
                          <strong className="text-amber-700 tabular-nums">
                            {formatVnd(selectedPinOrder.remainingAtVenue)}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="md:col-span-6 flex flex-col justify-between space-y-4 rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 text-xs">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSubmitPinVerify();
                        }}
                        className="space-y-3.5"
                      >
                        <div>
                          <label className="mb-1.5 block font-semibold text-[#0F172A]">
                            {t('opsExtra.staff.qrModal.pinStep1Label')}
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={pinCodeInput}
                            onChange={(e) => setPinCodeInput(e.target.value.replace(/\D/g, ''))}
                            placeholder="• • • • • •"
                            className="w-full rounded-xl border border-neutral-300 px-4 py-3 text-center font-mono text-lg font-bold tracking-[0.35em] text-[#0F172A] focus:border-[#16422C] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block font-semibold text-[#0F172A]">
                            {t('opsExtra.staff.qrModal.pinStep2Label')}
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={pinPhoneLast4Input}
                            onChange={(e) =>
                              setPinPhoneLast4Input(e.target.value.replace(/\D/g, ''))
                            }
                            placeholder={t('opsExtra.staff.qrModal.pinStep2Placeholder')}
                            className="w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-center font-mono text-sm font-bold tracking-[0.25em] text-[#0F172A] focus:border-[#16422C] focus:outline-none"
                          />
                        </div>

                        <ActionButton
                          type="submit"
                          variant="forest"
                          size="md"
                          fullWidth
                          disabled={
                            pinVerifying ||
                            selectedPinOrder.status === 'COMPLETED' ||
                            pinCodeInput.length !== 6 ||
                            pinPhoneLast4Input.length !== 4
                          }
                        >
                          {pinVerifying ? t('opsExtra.staff.qrModal.checkingBtn') : t('opsExtra.staff.qrModal.confirmCollectAndOpenBtn', { amount: formatVnd(selectedPinOrder.remainingAtVenue) })}
                        </ActionButton>
                      </form>

                      {pinFeedback && (
                        <div
                          className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-semibold ${
                            pinFeedback.ok
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : 'border-rose-300 bg-rose-50 text-rose-800'
                          }`}
                        >
                          {pinFeedback.ok ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                          ) : (
                            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                          )}
                          <span>{pinFeedback.message}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="py-10 text-center text-xs text-neutral-500">
                    {t('opsExtra.staff.qrModal.noPinOrders')}
                  </div>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
