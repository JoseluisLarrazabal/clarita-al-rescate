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
};

export function ConfirmSheet({ visible, title, message, confirmLabel, onConfirm, onCancel }: Props) {
  return (
    <Sheet visible={visible} onClose={onCancel} title={title}>
      <Text className="font-text text-body text-ink">{message}</Text>
      <Button label="Seguir aquí" onPress={onCancel} />
      <Button variant="secondary" label={confirmLabel} onPress={onConfirm} />
    </Sheet>
  );
}
