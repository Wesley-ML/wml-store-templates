import { requireNativeViewManager } from 'expo-modules-core';
import type { RefObject } from 'react';
import { useEffect, useState } from 'react';
import { findNodeHandle, type StyleProp, type View, type ViewStyle } from 'react-native';

type AndroidTabBlurProps = {
  blurTarget?: RefObject<View | null> | null;
  style: StyleProp<ViewStyle>;
};

const NativeBlurView = requireNativeViewManager('ExpoBlur', 'ExpoBlurView');

export default function AndroidTabBlur({ blurTarget, style }: AndroidTabBlurProps) {
  const [blurTargetId, setBlurTargetId] = useState<number | null>(null);

  useEffect(() => {
    const target = blurTarget?.current;
    setBlurTargetId(target ? findNodeHandle(target) : null);
  }, [blurTarget]);

  return (
    <NativeBlurView
      blurTargetId={blurTargetId}
      blurMethod="dimezisBlurViewSdk31Plus"
      intensity={80}
      tint="default"
      style={style} />
  );
}
