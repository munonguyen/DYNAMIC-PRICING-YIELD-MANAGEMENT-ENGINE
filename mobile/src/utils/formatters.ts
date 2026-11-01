export function formatVnd(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString('vi-VN')}₫`;
}

export function formatCompactCount(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace('.', ',')}k`;
  }
  return count.toLocaleString('vi-VN');
}

export function formatSlotWindow(startIso: string, endIso?: string): string {
  const s = new Date(startIso);
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${pad(s.getDate())}/${pad(s.getMonth() + 1)}`;
  if (!endIso) {
    return `${pad(s.getHours())}:${pad(s.getMinutes())} • ${day}`;
  }
  const e = new Date(endIso);
  return `${pad(s.getHours())}:${pad(s.getMinutes())} – ${pad(e.getHours())}:${pad(e.getMinutes())} • ${day}`;
}

export function formatDateTimeVi(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())} • ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}
