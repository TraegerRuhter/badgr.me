import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
export default function I() {
  const x = useSharedValue(0);
  const pan = usePanGesture({ onUpdate: (e) => { 'worklet'; x.value = e.translationX; }, onDeactivate: () => { 'worklet'; x.value = withSpring(0); } });
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return <GestureHandlerRootView style={{ flex: 1 }}><GestureDetector gesture={pan}><Animated.View style={st}><Text>hello badger</Text><Svg width={20} height={20}><Path d="M0 0h20v20H0z" /></Svg></Animated.View></GestureDetector><View /></GestureHandlerRootView>;
}
