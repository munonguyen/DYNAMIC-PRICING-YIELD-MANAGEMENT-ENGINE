import { NEARBY_RADIUS_STEPS, type useNearbyCourts, type NearbyError } from './useNearbyCourts';

type Nearby = ReturnType<typeof useNearbyCourts>;
export const nearbyText = (english: boolean) => english ? {
  title: 'Find a court near you',
  subtitle: 'Allow a one-time location search. Your position is used for this search and is not saved by ArenaPulse.',
  scan: 'Near me',
  rescan: 'Scan again',
  locating: 'Getting your location…',
  loading: 'Finding nearby courts…',
  clear: 'Show all courts',
  radius: 'Search radius',
  distance: 'Approx.',
  directions: 'Directions',
  more: 'Load more nearby courts',
  loadingMore: 'Loading…',
  note: 'Straight-line estimates from the last scan. Travel distance and time may differ. Venue coordinates are supplied by the venue; select a slot to check availability and price.',
} : {
  title: 'Tìm sân gần vị trí của bạn',
  subtitle: 'Cho phép lấy vị trí một lần để tìm sân. ArenaPulse dùng vị trí cho lượt tìm này và không lưu lại.',
  scan: 'Gần tôi',
  rescan: 'Quét lại',
  locating: 'Đang lấy vị trí…',
  loading: 'Đang tìm sân gần bạn…',
  clear: 'Xem tất cả sân',
  radius: 'Bán kính tìm kiếm',
  distance: 'Cách khoảng',
  directions: 'Chỉ đường',
  more: 'Tải thêm sân gần bạn',
  loadingMore: 'Đang tải…',
  note: 'Khoảng cách đường chim bay từ lần quét gần nhất. Đường đi thực tế có thể khác. Tọa độ do cơ sở cung cấp; hãy chọn ca để kiểm tra sân trống và giá.',
};

const errors: Record<NearbyError, [string, string]> = {
  permission: [
    'Bạn chưa cho phép truy cập vị trí. Hãy bật quyền vị trí trong trình duyệt rồi quét lại, hoặc chọn khu vực bằng bộ lọc.',
    'Location permission was denied. Enable it in your browser and try again, or choose an area with the filters.',
  ],
  unavailable: [
    'Chưa xác định được vị trí. Kiểm tra dịch vụ định vị của thiết bị rồi thử lại.',
    'Your location is unavailable. Check your device location settings and try again.',
  ],
  timeout: [
    'Lấy vị trí quá lâu. Di chuyển đến nơi có tín hiệu tốt hơn rồi quét lại.',
    'Location timed out. Move to a place with a better signal and scan again.',
  ],
  unsupported: [
    'Trình duyệt chưa hỗ trợ định vị. Bạn vẫn có thể tìm theo khu vực.',
    'This browser does not support location. You can still search by area.',
  ],
  insecure: [
    'Cần mở trang bằng HTTPS để sử dụng định vị.',
    'Open this page over HTTPS to use location.',
  ],
  expired: [
    'Vị trí đã quá 5 phút. Quét lại để cập nhật kết quả gần bạn.',
    'This position is over 5 minutes old. Scan again to refresh nearby results.',
  ],
  service_unavailable: [
    'Dịch vụ tìm kiếm theo bán kính trên máy chủ hiện chưa sẵn sàng (HTTP 404/503). Chưa thể xác nhận kết quả gần bạn; bạn có thể tạm lọc theo khu vực.',
    'The nearby search endpoint is currently unavailable on the server (HTTP 404/503). Nearby results could not be confirmed; you can browse by area in the meantime.',
  ],
  network: [
    'Không tải được sân gần bạn. Hãy thử lại; chưa thể xác nhận kết quả trong bán kính đã chọn.',
    'Nearby search is unavailable. Try again; results within the selected radius could not be confirmed.',
  ],
};

export function NearbyControls({ nearby, english, visibleCount, unmatchedCount, localFilters }: {
  nearby: Nearby;
  english: boolean;
  visibleCount: number;
  unmatchedCount: number;
  localFilters: boolean;
}) {
  const text = nearbyText(english);
  const busy = nearby.phase === 'locating' || nearby.phase === 'loading';
  const inaccurate = Boolean(nearby.position && nearby.position.accuracy > Math.min(1000, nearby.radiusKm * 500));
  const remainingMinutes = Math.max(1, Math.ceil(nearby.remainingSeconds / 60));

  return (
    <div
      data-testid="nearby-controls"
      className="rounded-2xl border border-[#16422C]/20 bg-white p-3.5 sm:p-4 shadow-[0_6px_20px_rgba(15,36,26,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-52">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[#16422C]">{text.title}</h3>
            {nearby.enabled && nearby.position && !nearby.error && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold border ${
                  inaccurate
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${inaccurate ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                {english
                  ? `±${Math.round(nearby.position.accuracy)}m · ~${remainingMinutes}m left`
                  : `±${Math.round(nearby.position.accuracy)}m · còn ~${remainingMinutes} phút`}
              </span>
            )}
          </div>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-500">{text.subtitle}</p>
        </div>

        <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
          <label className="text-[11px] font-medium text-neutral-600">
            {text.radius}
            <select
              data-testid="nearby-radius"
              aria-label={text.radius}
              value={nearby.radiusKm}
              onChange={(e) => nearby.setRadiusKm(Number(e.target.value))}
              className="mt-1 block min-h-11 rounded-xl border border-neutral-200 bg-white px-3 text-sm text-[#0F172A]"
            >
              {NEARBY_RADIUS_STEPS.map((r) => (
                <option key={r} value={r}>
                  {r} km
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            data-testid="nearby-scan"
            onClick={nearby.scan}
            disabled={busy}
            className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#16422C] px-4 text-sm font-semibold text-white transition hover:bg-[#1E583B] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`}
            >
              <circle cx="12" cy="12" r="6" />
              <path d="M12 2v4m0 12v4M2 12h4m12 0h4" />
            </svg>
            {busy
              ? nearby.phase === 'locating'
                ? text.locating
                : text.loading
              : nearby.enabled
                ? text.rescan
                : text.scan}
          </button>
          {nearby.enabled && (
            <button
              type="button"
              data-testid="nearby-clear"
              onClick={nearby.clear}
              className="min-h-11 cursor-pointer rounded-xl border border-neutral-200 px-3 text-xs font-semibold text-neutral-600 transition hover:bg-neutral-50 hover:text-[#0F172A]"
            >
              {text.clear}
            </button>
          )}
        </div>
      </div>

      {/* Quick-tap radius chips for instant adjustment on mobile & desktop */}
      {nearby.enabled && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label={text.radius}>
          {NEARBY_RADIUS_STEPS.map((r) => {
            const active = nearby.radiusKm === r;
            return (
              <button
                key={r}
                type="button"
                disabled={busy}
                onClick={() => nearby.setRadiusKm(r)}
                className={`min-h-8 cursor-pointer rounded-full px-3 py-1 text-xs font-semibold tabular-nums transition ${
                  active
                    ? 'bg-[#16422C] text-[#E7F7D4] shadow-2xs'
                    : 'border border-neutral-200 bg-[#F8FAFC] text-neutral-700 hover:border-[#16422C]/40 hover:text-[#16422C]'
                }`}
              >
                {r} km
              </button>
            );
          })}
        </div>
      )}

      {nearby.enabled && (
        <div
          aria-live="polite"
          role="status"
          data-testid="nearby-status"
          className="mt-3 space-y-2 border-t border-neutral-100 pt-3 text-xs leading-relaxed"
        >
          {nearby.error && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-amber-900">
              {errors[nearby.error][english ? 1 : 0]}
            </div>
          )}
          {nearby.data && (
            <>
              <p className="font-semibold text-[#16422C]">
                {english
                  ? `${visibleCount} shown · ${nearby.data.hits.length}/${nearby.data.totalHits} nearby court groups loaded within ${nearby.radiusKm} km`
                  : `Hiển thị ${visibleCount} · đã tải ${nearby.data.hits.length}/${nearby.data.totalHits} cụm sân trong ${nearby.radiusKm} km`}
              </p>
              {nearby.data.totalHits === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2 text-neutral-700">
                  <span>
                    {english
                      ? 'No matching court in this radius. Increase the radius or clear some filters.'
                      : 'Chưa có sân phù hợp trong bán kính này. Hãy tăng bán kính hoặc bỏ bớt bộ lọc.'}
                  </span>
                  {nearby.nextLargerRadius && (
                    <button
                      type="button"
                      onClick={() => nearby.setRadiusKm(nearby.nextLargerRadius!)}
                      className="cursor-pointer rounded-lg bg-[#16422C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E583B]"
                    >
                      {english
                        ? `Expand to ${nearby.nextLargerRadius} km`
                        : `Mở rộng lên ${nearby.nextLargerRadius} km`}
                    </button>
                  )}
                </div>
              )}
              {nearby.data.missingCoordinateHits > 0 && (
                <p className="text-neutral-600">
                  {english
                    ? `Matching public court groups without valid coordinates: ${nearby.data.missingCoordinateHits}. These are excluded from nearby search.`
                    : `${nearby.data.missingCoordinateHits} cụm sân phù hợp trong danh mục chưa có tọa độ hợp lệ nên không tham gia tìm gần bạn.`}
                </p>
              )}
              {unmatchedCount > 0 && (
                <p className="text-amber-800">
                  {english
                    ? `${unmatchedCount} result${unmatchedCount === 1 ? ' is' : 's are'} absent from the loaded catalogue. Refresh the page to update the catalogue.`
                    : `${unmatchedCount} kết quả chưa có trong danh sách đã tải. Tải lại trang để cập nhật danh mục.`}
                </p>
              )}
              {localFilters && (
                <p className="text-neutral-600">
                  {english
                    ? 'Area, availability, time, check-in and price/capacity sorting apply to the loaded results. Load more to include further courts.'
                    : 'Bộ lọc khu vực, sân trống, thời gian, check-in và sắp xếp giá/sức chứa áp dụng trên kết quả đã tải. Tải thêm để xét các sân xa hơn.'}
                </p>
              )}
            </>
          )}
          {nearby.position && (
            <p className={inaccurate ? 'text-amber-800' : 'text-neutral-500'}>
              {english
                ? `Device-reported location uncertainty: about ${Math.round(nearby.position.accuracy)} m.${inaccurate ? ' The position is imprecise; nearby ordering and radius membership may be inaccurate. Scan again or increase the radius.' : ''}`
                : `Sai số vị trí do thiết bị báo: khoảng ${Math.round(nearby.position.accuracy)} m.${inaccurate ? ' Vị trí chưa chính xác; thứ tự và sân ở mép bán kính có thể sai. Hãy quét lại hoặc tăng bán kính.' : ''}`}
            </p>
          )}
          <p className="text-neutral-500">{text.note}</p>
        </div>
      )}
    </div>
  );
}
