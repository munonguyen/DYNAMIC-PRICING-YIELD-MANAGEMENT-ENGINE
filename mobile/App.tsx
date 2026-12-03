import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { hydrateStoredLanguage } from '@/i18n';
import { RootNavigator } from '@/navigation/RootNavigator';
import { MeteredRentalPreviewScreen } from '@/screens/MeteredRentalPreviewScreen';

const IS_METERED_PREVIEW_ENABLED =
  __DEV__ && process.env.EXPO_PUBLIC_METERED_RENTAL_PREVIEW === '1';

export default function App() {
  useEffect(() => {
    void hydrateStoredLanguage();
  }, []);

  return (
    <SafeAreaProvider>
      {IS_METERED_PREVIEW_ENABLED ? <MeteredRentalPreviewScreen /> : <RootNavigator />}
    </SafeAreaProvider>
  );
}

