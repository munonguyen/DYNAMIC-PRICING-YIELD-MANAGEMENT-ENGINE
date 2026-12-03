const turnstileVI = {
  title: 'Xác minh bạn là con người',
  configLoading: 'Đang tải cấu hình bảo mật…',
  configError: 'Chưa tải được xác minh bảo mật. Vui lòng thử lại để tiếp tục.',
  loading: 'Đang tải xác minh Cloudflare…',
  ready: 'Hoàn tất xác minh bên dưới để tiếp tục.',
  verified: 'Đã xác minh. Bạn có thể tiếp tục đăng nhập.',
  expired: 'Xác minh đã hết hạn. Vui lòng xác minh lại.',
  widgetError: 'Không tải được xác minh Cloudflare. Kiểm tra kết nối và thử lại.',
  timeout: 'Xác minh chưa hoàn tất. Vui lòng thử lại.',
  required: 'Vui lòng hoàn tất xác minh bảo mật trước khi tiếp tục.',
  retry: 'Thử lại xác minh',
};

const turnstileEN: typeof turnstileVI = {
  title: "Let us know you're human",
  configLoading: 'Loading security settings…',
  configError: 'Security verification could not load. Please retry to continue.',
  loading: 'Loading Cloudflare verification…',
  ready: 'Complete the verification below to continue.',
  verified: 'Verified. You can continue signing in.',
  expired: 'Verification expired. Please verify again.',
  widgetError: 'Cloudflare verification could not load. Check your connection and retry.',
  timeout: 'Verification was not completed. Please try again.',
  required: 'Please complete security verification before continuing.',
  retry: 'Retry verification',
};

export function getTurnstileCopy(language: string | undefined): typeof turnstileVI {
  return language?.toLowerCase().startsWith('en') ? turnstileEN : turnstileVI;
}
