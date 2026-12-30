import type { ReactNode } from "react";
import { Text } from "react-native";

import { Button } from "./Button";
import { Sheet } from "./Sheet";

type Props = {
  visible: boolean;
  title: string;
  message: string;
  /** La acción que pierde algo. La primaria siempre es quedarse. */
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Lo que hay que leer antes de confirmar. */
  children?: ReactNode;
};

export function ConfirmSheet({ visible, title, message, confirmLabel, onConfirm, onCancel, children }: Props) {
  return (
    <Sheet visible={visible} onClose={onCancel} title={title}>
      <Text className="font-text text-body text-ink">{message}</Text>
      {children}
      <Button label="Seguir aquí" onPress={onCancel} />
      <Button variant="secondary" label={confirmLabel} onPress={onConfirm} />
    </Sheet>
  );
}
