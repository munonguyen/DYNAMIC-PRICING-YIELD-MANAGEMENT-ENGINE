import React, { useEffect, useState } from 'react';
import {
  AppState,
  Image,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { triggerHaptic } from '@/components/common/MotionPrimitives';
import { COLORS, RADII } from '@/theme';

interface AmbientVideoBoxProps {
  mp4Uri: string;
  posterUri: string;
  seekToSec?: number | null;
  paused?: boolean;
  showPlayToggle?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

export const AmbientVideoBox: React.FC<AmbientVideoBoxProps> = ({
  mp4Uri,
  posterUri,
  seekToSec = null,
  paused = false,
  showPlayToggle = false,
  style,
  children,
}) => {
  const [userPaused, setUserPaused] = useState(false);
  const effectivePaused = paused || userPaused;

  const player = useVideoPlayer(
    mp4Uri,
    (p) => {
      p.loop = true;
      p.muted = true;
      p.audioMixingMode = 'mixWithOthers';
      if (!effectivePaused) {
        p.play();
      }
    },
    { videoChangeFrameRateStrategy: 'off' }
  );

  useEffect(() => {
    try {
      if (effectivePaused) {
        player.pause();
      } else {
        player.play();
      }
    } catch {
      // ignore if player is releasing
    }
  }, [effectivePaused, player]);

  useEffect(() => {
    if (typeof seekToSec === 'number' && seekToSec >= 0) {
      try {
        player.currentTime = seekToSec;
        if (!effectivePaused) {
          player.play();
        }
      } catch {
        // ignore seek before ready
      }
    }
  }, [seekToSec, effectivePaused, player]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      try {
        if (nextState === 'active' && !effectivePaused) {
          player.play();
        } else if (nextState !== 'active') {
          player.pause();
        }
      } catch {
        // ignore
      }
    });
    return () => sub.remove();
  }, [effectivePaused, player]);

  return (
    <View style={[styles.container, style]}>
      <Image source={{ uri: posterUri }} resizeMode="cover" style={styles.fill} />
      <VideoView
        player={player}
        nativeControls={false}
        contentFit="cover"
        surfaceType="textureView"
        showsTimecodes={false}
        style={styles.fill}
      />
      {children}
      {showPlayToggle ? (
        <Pressable
          onPress={() => {
            triggerHaptic('selection');
            setUserPaused((v) => !v);
          }}
          hitSlop={8}
          style={styles.playToggleBtn}
        >
          <Ionicons
            name={effectivePaused ? 'play' : 'pause'}
            size={13}
            color={COLORS.white}
          />
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: COLORS.forestDark,
  },
  fill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  playToggleBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 30,
    height: 30,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
});

