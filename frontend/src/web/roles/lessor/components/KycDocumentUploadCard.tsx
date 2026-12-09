import React, { useEffect, useState } from 'react';
import { Camera, CheckCircle2, FileText, Trash2, UploadCloud, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const MAX_KYC_BYTES = 10 * 1024 * 1024;

interface KycDocumentUploadCardProps {
  id: string;
  label: string;
  hint: string;
  badge?: string;
  accept: string;
  capture?: 'user' | 'environment';
  file: File | null;
  duplicateWarning?: boolean;
  onSelectFile: (file: File | null, errorMessage?: string) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const KycDocumentUploadCard: React.FC<KycDocumentUploadCardProps> = ({
  id,
  label,
  hint,
  badge,
  accept,
  capture,
  file,
  duplicateWarning = false,
  onSelectFile,
}) => {
  const { t } = useTranslation();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!picked) return;
    if (picked.size > MAX_KYC_BYTES) {
      onSelectFile(null, t('lessorExtra.onboarding.fileTooLargeError'));
      return;
    }
    onSelectFile(picked);
  };

  return (
    <div
      className={`rounded-2xl border p-3.5 transition-colors ${
        duplicateWarning
          ? 'border-rose-300 bg-rose-50/60'
          : file
            ? 'border-[#16422C]/35 bg-[#F4F8F4]/70'
            : 'border-dashed border-neutral-300 bg-[#F8F9FA] hover:border-[#16422C]/60'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-[#16422C]">{label}</span>
            {badge && (
              <span className="rounded-full bg-[#16422C]/10 px-2 py-0.5 text-[10px] font-bold text-[#16422C]">
                {badge}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-neutral-500">{hint}</p>
        </div>

        {file && (
          <button
            type="button"
            onClick={() => onSelectFile(null)}
            aria-label={t('lessorExtra.onboarding.removeFileAria', { label })}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-500 hover:border-rose-200 hover:text-rose-600 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {file ? (
        <div className="mt-3 flex items-center gap-3 rounded-xl border border-neutral-200/80 bg-white p-2.5">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={label}
              className="h-16 w-20 shrink-0 rounded-lg border border-neutral-200 object-cover"
            />
          ) : (
            <div className="flex h-16 w-20 shrink-0 flex-col items-center justify-center rounded-lg border border-neutral-200 bg-[#F8FAFC] text-[#0E4F7E]">
              <FileText className="h-6 w-6" />
              <span className="mt-0.5 text-[9.5px] font-bold uppercase">PDF</span>
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-xs font-semibold text-[#0F172A]">
              {duplicateWarning ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              )}
              <span className="truncate">{file.name}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
              {formatFileSize(file.size)}
            </div>
            {duplicateWarning ? (
              <p className="mt-1 text-[11px] font-semibold text-rose-700">
                {t('lessorExtra.onboarding.duplicateFileInlineWarning')}
              </p>
            ) : (
              <label
                htmlFor={id}
                className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#0E4F7E] hover:underline"
              >
                <Camera className="h-3 w-3" />
                {t('lessorExtra.onboarding.replaceFileBtn')}
              </label>
            )}
          </div>
        </div>
      ) : (
        <label
          htmlFor={id}
          className="mt-3 flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-xs font-semibold text-[#16422C] transition hover:border-[#16422C] hover:bg-[#F4F8F4]"
        >
          {capture ? <Camera className="h-4 w-4 shrink-0" /> : <UploadCloud className="h-4 w-4 shrink-0" />}
          <span>
            {capture === 'user'
              ? t('lessorExtra.onboarding.captureSelfieBtn')
              : t('lessorExtra.onboarding.chooseFileBtn')}
          </span>
        </label>
      )}

      <input
        id={id}
        type="file"
        accept={accept}
        capture={capture}
        onChange={handleChange}
        className="sr-only"
      />
    </div>
  );
};
