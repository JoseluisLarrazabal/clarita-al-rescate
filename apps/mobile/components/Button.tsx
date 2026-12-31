import { color, motion } from "@clarita/shared/tokens";
import { useEffect, useState } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

const variants = {
  primary: {
    box: "min-h-cta bg-primary active:bg-primary-pressed",
    text: "font-display text-on-primary",
    tint: color["on-primary"],
  },
  secondary: {
    box: "min-h-touch border-2 border-ink active:bg-selected",
    text: "font-text-semibold text-ink",
    tint: color.ink,
  },
  tertiary: { box: "min-h-touch", text: "font-text-semibold text-primary", tint: color.primary },
};

type Props = {
  label: string;
  /** Cuando el texto visible solo no dice sobre qué actúa ("Quitar" → "Quitar foto 2"). */
  accessibilityLabel?: string;
  onPress: () => void;
  variant?: keyof typeof variants;
  disabled?: boolean;
  loading?: boolean;
};

export function Button({ label, accessibilityLabel = label, onPress, variant = "primary", disabled = false, loading = false }: Props) {
  const { box, text, tint } = variants[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      className={`items-center justify-center rounded-pill px-6 py-3 active:scale-pressed ${box} ${disabled ? "opacity-50" : ""}`}
    >
      {({ pressed }) => (
        <>
          <Text className={`text-center text-body ${text} ${variant === "tertiary" && pressed ? "underline" : ""}`}>
            {label}
          </Text>
          {loading ? <LinearProgress tint={tint} /> : null}
        </>
      )}
    </Pressable>
  );
}

// Con "reducir movimiento" la barra queda quieta y completa.
function LinearProgress({ tint }: { tint: string }) {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.duration.progress,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, progress]);

  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-0.4 * width, width] });

  return (
    <View
      aria-hidden
      className="absolute inset-x-6 bottom-1 h-1 overflow-hidden rounded-pill"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Animated.View
        className="h-full"
        style={[{ backgroundColor: tint }, reduced ? null : { width: "40%", transform: [{ translateX }] }]}
      />
    </View>
  );
}
