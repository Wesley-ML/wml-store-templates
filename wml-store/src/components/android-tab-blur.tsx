import type { RefObject } from 'react';
import type { StyleProp, View, ViewStyle } from 'react-native';

type AndroidTabBlurProps = {
  blurTarget?: RefObject<View | null> | null;
  style: StyleProp<ViewStyle>;
};

export default function AndroidTabBlur(_props: AndroidTabBlurProps) {
  return null;
}
