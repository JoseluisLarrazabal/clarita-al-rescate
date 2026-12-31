import { viewState, type MyReport } from "@clarita/shared";
import { space } from "@clarita/shared/tokens";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { CloudOff, FileClock, TriangleAlert, WifiOff } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { z } from "zod";

import { useAccount } from "../lib/account";
import { lastSeen, useMyReports, type Seen } from "../lib/mine";
import { textos } from "../lib/textos";
import { EmptyState } from "./EmptyState";
import { ReportCardSkeleton } from "./ReportCard";
import { ReportNotFound } from "./ReportNotFound";

// El id puede llegar de un enlace externo: nada lo usa sin pasar por aquí.
const Params = z.object({ id: z.uuid() });

type Children = (report: MyReport, userId: string, query: ReturnType<typeof useMyReports>) => ReactNode;

/** Lo común de las rutas de un aviso propio: el id, quién es, el aviso y por qué no está. */
export function OwnReport({ children }: { children: Children }) {
  const params = Params.safeParse(useLocalSearchParams());
  if (!params.success) return <ReportNotFound />;
  return <Loaded id={params.data.id}>{children}</Loaded>;
}

function Loaded({ id, children }: { id: string; children: Children }) {
  const router = useRouter();
  const account = useAccount();
  const userId = "id" in account ? account.id : undefined;
  const query = useMyReports(userId);
  // Una vez cargado, los hijos no se desmontan aunque la cuenta falle: lo escrito no se pierde.
  const [kept, setKept] = useState<{ seen: Seen; query: typeof query } | null>(null);
  const seen = lastSeen(kept?.seen ?? null, account, query.data, id, query.dataUpdatedAt);
  if (seen !== (kept?.seen ?? null)) setKept(seen && { seen, query });

  if (seen) {
    // Sin usuario la consulta está apagada: valen los datos de cuando se leyó.
    return children(seen.report, seen.userId, userId ? query : kept!.query);
  }
  if (account.status === "loading") return <Loading />;
  if (account.status === "offline") return <EmptyState icon={CloudOff} message={textos.cuentaSinSenal} announce />;
  // Sin sesión aquí solo se llega por un enlace, o al cerrarse la cuenta.
  if (!userId) return <Redirect href="/mis-avisos" />;

  const state = viewState({
    hasData: query.data !== undefined,
    isEmpty: true,
    isError: query.isError,
    isPaused: query.fetchStatus === "paused",
  });
  const toList = { label: textos.volverMisAvisos, onPress: () => router.dismissTo("/mis-avisos") };

  if (state === "offline") return <EmptyState icon={WifiOff} message={textos.sinSenalAviso} announce />;
  if (state === "error") {
    return (
      <EmptyState
        icon={TriangleAlert}
        message={textos.fallaAviso}
        action={{ label: textos.reintentar, onPress: () => void query.refetch() }}
        secondaryAction={toList}
        announce
      />
    );
  }
  if (state === "empty") return <EmptyState icon={FileClock} message={textos.yaNoEsta} action={toList} announce />;
  return <Loading />;
}

function Loading() {
  return (
    <View className="flex-1 bg-bg px-screen" style={{ paddingTop: space[4] }}>
      <ReportCardSkeleton />
    </View>
  );
}
