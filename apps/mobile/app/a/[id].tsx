import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { FileClock } from "lucide-react-native";
import { z } from "zod";

import { EmptyState } from "../../components/EmptyState";
import { ReportNotFound } from "../../components/ReportNotFound";

// El id llega de un enlace externo: nada lo usa sin pasar por aquí.
const Params = z.object({ id: z.uuid() });

export default function ReportRoute() {
  const router = useRouter();
  const valid = Params.safeParse(useLocalSearchParams()).success;

  return (
    <>
      <Stack.Screen options={{ title: valid ? "Detalle del aviso" : "" }} />
      {valid ? (
        <EmptyState
          icon={FileClock}
          message="Todavía no podemos mostrar este aviso en la app."
          action={{ label: "Volver a Cerca", onPress: () => router.dismissTo("/") }}
        />
      ) : (
        <ReportNotFound />
      )}
    </>
  );
}
