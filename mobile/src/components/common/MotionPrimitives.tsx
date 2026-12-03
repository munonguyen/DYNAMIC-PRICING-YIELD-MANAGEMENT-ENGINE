import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, RADII } from '@/theme';

export const FAIRWAY_EASE = Easing.bezier(0.22, 1, 0.36, 1);

export type HapticKind = 'selection' | 'light' | 'medium' | 'success' | 'warning' | 'none';

export function triggerHaptic(kind: HapticKind = 'selection'): void {
  if (kind === 'none') return;
  try {
    if (kind === 'selection') {
      void Haptics.selectionAsync();
    } else if (kind === 'light') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else if (kind === 'medium') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else if (kind === 'success') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (kind === 'warning') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  } catch {
    // ignore on unsupported simulators
  }
}

interface SpringPressableProps extends Omit<PressableProps, 'style'> {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: HapticKind;
}

export const SpringPressable: React.FC<SpringPressableProps> = ({
  children,
  style,
  scaleTo = 0.968,
  haptic = 'light',
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  ...rest
}) => {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      damping: 17,
      stiffness: 320,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Pressable
      disabled={disabled}
      onPressIn={(e) => {
        if (!disabled) animateTo(scaleTo);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animateTo(1);
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (!disabled && haptic !== 'none') triggerHaptic(haptic);
        onPress?.(e);
      }}
      {...rest}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
};

interface FadeSlideInProps {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  distance?: number;
  style?: StyleProp<ViewStyle>;
}

export const FadeSlideIn: React.FC<FadeSlideInProps> = ({
  children,
  delay = 0,
  duration = 460,
  distance = 16,
  style,
}) => {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(distance)).current;

  useEffect(() => {
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        delay,
        easing: FAIRWAY_EASE,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration,
        delay,
        easing: FAIRWAY_EASE,
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [delay, distance, duration, opacity, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
};

interface ScreenTransitionProps {
  transitionKey: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export const ScreenTransition: React.FC<ScreenTransitionProps> = ({
  transitionKey,
  children,
  style,
}) => {
  const opacity = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const prevKey = useRef(transitionKey);

  useEffect(() => {
    if (prevKey.current === transitionKey) return;
    prevKey.current = transitionKey;
    opacity.setValue(0);
    translateY.setValue(10);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 280,
        easing: FAIRWAY_EASE,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 280,
        easing: FAIRWAY_EASE,
        useNativeDriver: true,
      }),
    ]).start();
  }, [transitionKey, opacity, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
};

interface PulseDotProps {
  color?: string;
  size?: number;
}

export const PulseDot: React.FC<PulseDotProps> = ({ color = '#4ADE80', size = 7 }) => {
  const ringScale = useRef(new Animated.Value(1)).current;
  const ringOpacity = useRef(new Animated.Value(0.65)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.parallel([
        Animated.timing(ringScale, {
          toValue: 2.5,
          duration: 1650,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(ringOpacity, {
          toValue: 0,
          duration: 1650,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [ringOpacity, ringScale]);

  return (
    <View style={{ width: size * 2.2, height: size * 2.2, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size,
          backgroundColor: color,
          opacity: ringOpacity,
          transform: [{ scale: ringScale }],
        }}
      />
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size,
          backgroundColor: color,
        }}
      />
    </View>
  );
};

interface ShimmerBlockProps {
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export const ShimmerBlock: React.FC<ShimmerBlockProps> = ({
  height = 140,
  borderRadius = RADII.xl,
  style,
}) => {
  const translate = useRef(new Animated.Value(-1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(translate, {
        toValue: 1,
        duration: 1250,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [translate]);

  const translateX = translate.interpolate({
    inputRange: [-1, 1],
    outputRange: [-260, 260],
  });

  return (
    <View
      style={[
        styles.shimmerContainer,
        { height, borderRadius },
        style,
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX }] }]}>
        <LinearGradient
          colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.68)', 'rgba(255,255,255,0)']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
};

interface AnimatedPriceTextProps {
  value: number;
  formatter: (n: number) => string;
  style?: StyleProp<TextStyle>;
}

export const AnimatedPriceText: React.FC<AnimatedPriceTextProps> = ({
  value,
  formatter,
  style,
}) => {
  const [displayed, setDisplayed] = useState(value);
  const animVal = useRef(new Animated.Value(value)).current;

  useEffect(() => {
    const id = animVal.addListener(({ value: v }) => {
      setDisplayed(Math.round(v));
    });
    Animated.timing(animVal, {
      toValue: value,
      duration: 360,
      easing: FAIRWAY_EASE,
      useNativeDriver: false,
    }).start();
    return () => {
      animVal.removeListener(id);
    };
  }, [animVal, value]);

  return <Text style={style}>{formatter(displayed)}</Text>;
};

const styles = StyleSheet.create({
  shimmerContainer: {
    backgroundColor: COLORS.borderLight,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
});

