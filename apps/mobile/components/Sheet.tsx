import { elevation, motion, space } from "@clarita/shared/tokens";
import { X } from "lucide-react-native";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "./IconButton";

// Cuánto hay que arrastrar hacia abajo (o con qué velocidad) para cerrar.
const CLOSE_DISTANCE = 80;
const CLOSE_VELOCITY = 0.5;
// Desde dónde sube la hoja al abrirse.
const ENTER_OFFSET = 240;

function settle(offset: Animated.Value, reduced: boolean) {
  if (reduced) offset.setValue(0);
  else Animated.spring(offset, { toValue: 0, ...motion.spring, useNativeDriver: true }).start();
}

type Props = {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Al cambiar, el contenido vuelve arriba. */
  scrollKey?: string;
};

export function Sheet({ visible, onClose, title, children, scrollKey }: Props) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [offset] = useState(() => new Animated.Value(0));
  const titleRef = useRef<ComponentRef<typeof Text>>(null);

  useEffect(() => {
    if (!visible) return;
    offset.setValue(reduced ? 0 : ENTER_OFFSET);
    settle(offset, reduced);
  }, [visible, reduced, offset]);

  // El PanResponder se crea una sola vez (recrearlo en un render reinicia el arrastre):
  // lo que puede cambiar lo lee de aquí.
  const latest = useRef({ onClose, reduced });
  useEffect(() => {
    latest.current = { onClose, reduced };
  });
  // Falso positivo: el ref se lee al mover el dedo, nunca durante el render.
  // eslint-disable-next-line react-hooks/refs
  const [drag] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_, { dy }) => offset.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_, { dy, vy }) => {
        if (dy > CLOSE_DISTANCE || vy > CLOSE_VELOCITY) latest.current.onClose();
        else settle(offset, latest.current.reduced);
      },
      onPanResponderTerminate: () => settle(offset, latest.current.reduced),
    }),
  );

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduced ? "none" : "fade"}
      onRequestClose={onClose}
      onShow={() => {
        if (titleRef.current) AccessibilityInfo.sendAccessibilityEvent(titleRef.current, "focus");
      }}
    >
      <KeyboardAvoidingView behavior="padding" className="flex-1 justify-end" style={{ paddingTop: insets.top }}>
        {/* Tocar fuera cierra; para el lector de pantalla no existe: usa "Cerrar" o atrás. */}
        <Pressable accessible={false} focusable={false} aria-hidden className="absolute inset-0 bg-ink/50" onPress={onClose} />
        <Animated.View
          accessibilityViewIsModal
          style={{ flexShrink: 1, transform: [{ translateY: offset }] }}
        >
          <View className="shrink rounded-t-bar bg-surface px-screen" style={{ boxShadow: elevation.bar }}>
            {/* El Modal es otra ventana: el inset de abajo se mide aquí y no en la de la app. */}
            <SafeAreaView edges={["bottom"]} style={{ flexShrink: 1, paddingBottom: space[4] }}>
              <View {...drag.panHandlers}>
                <View aria-hidden className="my-3 h-1 w-touch self-center rounded-pill bg-line" />
                <View className="flex-row items-center gap-3 pb-4">
                  <Text ref={titleRef} accessibilityRole="header" className="flex-1 font-display text-title text-ink">
                    {title}
                  </Text>
                  <IconButton icon={X} label="Cerrar" onPress={onClose} />
                </View>
              </View>
              <ScrollView key={scrollKey} keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4">
                {children}
              </ScrollView>
            </SafeAreaView>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
