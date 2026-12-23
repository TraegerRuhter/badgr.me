import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from './ui/theme';
import { Shell } from './Shell';
import { Crash } from './ui/Crash';

export function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Crash>
          <ThemeProvider>
            <Shell />
          </ThemeProvider>
        </Crash>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
