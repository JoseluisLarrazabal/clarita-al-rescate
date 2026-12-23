import { useRouter } from "expo-router";
import { SearchX } from "lucide-react-native";

import { EmptyState } from "./EmptyState";

export function ReportNotFound() {
  const router = useRouter();

  return (
    <EmptyState
      icon={SearchX}
      message="No encontramos este aviso. Puede que el enlace esté incompleto o mal escrito."
      action={{ label: "Volver a Cerca", onPress: () => router.dismissTo("/") }}
    />
  );
}
