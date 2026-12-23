import { color, space } from "@clarita/shared/tokens";
import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "./Button";
import { useAnnounce } from "./useAnnounce";

type Action = { label: string; onPress: () => void; loading?: boolean };

export type StateMessageProps = {
  icon: LucideIcon;
  message: string;
  action?: Action;
  secondaryAction?: Action;
  /** Cuando la pantalla ya tiene su acción primaria en otro lugar: ninguna de estas lo es. */
  quiet?: boolean;
  /** Para errores y avisos que aparecen solos: el lector de pantalla los dice. */
  announce?: boolean;
};

/** Icono, texto y hasta dos acciones; ocupa lo que quede de su contenedor. */
export function StateMessage({ icon: Icon, message, action, secondaryAction, quiet, announce }: StateMessageProps) {
  useAnnounce(announce ? message : null);

  return (
    <>
      <View className="grow items-center justify-center gap-4 py-6">
        <Icon color={color["ink-2"]} size={48} strokeWidth={2} />
        <Text className="text-center font-text text-body text-ink-2">{message}</Text>
      </View>
      {action ? (
        <View className="gap-3">
          <Button
            variant={quiet ? "secondary" : "primary"}
            label={action.label}
            onPress={action.onPress}
            loading={action.loading}
          />
          {secondaryAction ? (
            <Button
              variant="secondary"
              label={secondaryAction.label}
              onPress={secondaryAction.onPress}
              loading={secondaryAction.loading}
            />
          ) : null}
        </View>
      ) : null}
    </>
  );
}

/** Título de pantalla; se omite cuando la pantalla ya tiene barra de navegación. */
type Props = StateMessageProps & { title?: string; header?: ReactNode };

// ScrollView: con la letra al 200 % el contenido puede no entrar en la pantalla.
export function EmptyState({ title, header, ...message }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      className="flex-1 bg-bg"
      contentContainerClassName="grow px-screen"
      contentContainerStyle={{
        paddingTop: title ? insets.top + space[4] : 0,
        paddingBottom: space[6] + (message.action ? insets.bottom : 0),
      }}
    >
      {title ? (
        <Text accessibilityRole="header" className="font-display text-title text-ink">
          {title}
        </Text>
      ) : null}
      {header ? <View className="pt-3">{header}</View> : null}
      <StateMessage {...message} />
    </ScrollView>
  );
}
