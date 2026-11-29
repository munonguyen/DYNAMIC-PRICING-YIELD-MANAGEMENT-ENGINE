import { useEffect, useState } from 'react';

export interface ViewportDeviceState {
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
}

export function useViewportDevice(): ViewportDeviceState {
  const getSnapshot = (): ViewportDeviceState => {
    if (typeof window === 'undefined') {
      return { isMobile: false, isTablet: false, isDesktop: true };
    }
    const width = window.innerWidth;
    return {
      isMobile: width < 768,
      isTablet: width >= 768 && width < 1280,
      isDesktop: width >= 1280,
    };
  };

  const [device, setDevice] = useState<ViewportDeviceState>(getSnapshot);

  useEffect(() => {
    const onResize = () => setDevice(getSnapshot());
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return device;
}

