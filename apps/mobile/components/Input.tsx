import { color, status } from "@clarita/shared/tokens";
import { CircleAlert } from "lucide-react-native";
import { useId, useState, type ComponentRef, type Ref } from "react";
import { Platform, Text, TextInput, View, type TextInputProps } from "react-native";

import { useAnnounce } from "./useAnnounce";

type Props = TextInputProps & { label: string; help?: string; error?: string; ref?: Ref<ComponentRef<typeof TextInput>> };

export function Input({ label, help, error, editable = true, onFocus, onBlur, ...props }: Props) {
  const [focused, setFocused] = useState(false);
  const labelId = useId();
  const ring = error ? "border-status-lost" : focused ? "border-primary" : "border-line";
  useAnnounce(error);

  return (
    <View className={`gap-1 ${editable ? "" : "opacity-50"}`}>
      <Text nativeID={labelId} className="font-text-semibold text-body text-ink">
        {label}
      </Text>
      <TextInput
        {...props}
        editable={editable}
        // En Android, un accessibilityLabel en un campo tapa lo escrito: se enlaza la etiqueta visible.
        accessibilityLabelledBy={labelId}
        accessibilityLabel={Platform.OS === "ios" ? label : undefined}
        accessibilityHint={Platform.OS === "ios" ? (error ?? help) : undefined}
        accessibilityState={{ disabled: !editable }}
        placeholderTextColor={color["ink-2"]}
        cursorColor={color.primary}
        // En iOS este color también pinta el cursor: el claro no se vería.
        selectionColor={Platform.OS === "ios" ? color.primary : color.selected}
        selectionHandleColor={color.primary}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        className={`min-h-touch rounded-photo border-2 bg-surface px-4 py-3 font-text text-body text-ink ${ring}`}
      />
      {help ? (
        <Text className="font-text text-meta text-ink-2">
          {help}
        </Text>
      ) : null}
      {error ? (
        <View className="flex-row items-center gap-1">
          <CircleAlert color={status.lost.fill} size={16} strokeWidth={2} />
          <Text className="shrink font-text-semibold text-meta text-status-lost">{error}</Text>
        </View>
      ) : null}
    </View>
  );
}
