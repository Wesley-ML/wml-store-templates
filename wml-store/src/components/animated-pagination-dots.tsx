import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleProp, StyleSheet, View, ViewStyle, type ViewProps } from 'react-native';

type Props = {
  count: number;
  activeIndex: number;
  activeWidth: number;
  activeColor: string;
  inactiveColor: string;
  dotSize?: number;
  gap?: number;
  style?: StyleProp<ViewStyle>;
  pointerEvents?: ViewProps['pointerEvents'];
  accessibilityLabel?: string;
  onDotPress?: (index: number) => void;
};

function AnimatedDot({ active, activeWidth, activeColor, inactiveColor, dotSize }: Omit<Props, 'count' | 'activeIndex' | 'gap' | 'style' | 'pointerEvents' | 'accessibilityLabel' | 'onDotPress'> & { active: boolean }) {
  const width = useRef(new Animated.Value(active ? activeWidth : dotSize ?? 5)).current;
  const inactiveWidth = dotSize ?? 5;

  useEffect(() => {
    const animation = Animated.timing(width, {
      toValue: active ? activeWidth : inactiveWidth,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });

    animation.start();
    return () => animation.stop();
  }, [active, activeWidth, inactiveWidth, width]);

  return (
    <Animated.View
      style={[
        styles.dot,
        {
          width,
          height: inactiveWidth,
          borderRadius: inactiveWidth / 2,
          backgroundColor: active ? activeColor : inactiveColor,
        },
      ]}
    />
  );
}

export function AnimatedPaginationDots({ count, activeIndex, activeWidth, activeColor, inactiveColor, dotSize = 5, gap = 5, style, pointerEvents, accessibilityLabel, onDotPress }: Props) {
  if (count <= 0) return null;

  const safeActiveIndex = Math.max(0, Math.min(activeIndex, count - 1));

  return (
    <View accessibilityLabel={accessibilityLabel} pointerEvents={pointerEvents} style={[styles.container, { gap }, style]}>
      {Array.from({ length: count }, (_, index) => {
        const dot = (
          <AnimatedDot
            active={index === safeActiveIndex}
            activeWidth={activeWidth}
            activeColor={activeColor}
            inactiveColor={inactiveColor}
            dotSize={dotSize}
          />
        );

        return onDotPress ? (
          <Pressable
            key={index}
            accessibilityRole="button"
            accessibilityLabel={`Ir para ${index + 1} de ${count}`}
            accessibilityState={{ selected: index === safeActiveIndex }}
            hitSlop={10}
            onPress={() => onDotPress(index)}
          >
            {dot}
          </Pressable>
        ) : <View key={index}>{dot}</View>;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'center' },
  dot: { minWidth: 1 },
});
