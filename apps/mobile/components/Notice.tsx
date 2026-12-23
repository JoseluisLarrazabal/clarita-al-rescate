import { color } from "@clarita/shared/tokens";
import { CloudOff } from "lucide-react-native";
import { Text, View } from "react-native";

import { textos } from "../lib/textos";
import { Button } from "./Button";

type Props = { message: string; onRetry?: () => void; retrying?: boolean };

/** Aviso sobre datos que pueden estar viejos, con botón si hay algo que volver a intentar. */
export function Notice({ message, onRetry, retrying }: Props) {
  return (
    <View className="gap-3 rounded-photo border-2 border-line bg-surface px-4 py-3">
      <View className="flex-row items-center gap-3">
        <CloudOff color={color.ink} size={24} strokeWidth={2} />
        <Text className="flex-1 font-text-semibold text-body text-ink">{message}</Text>
      </View>
      {onRetry ? <Button variant="secondary" label={textos.reintentar} onPress={onRetry} loading={retrying} /> : null}
    </View>
  );
}
