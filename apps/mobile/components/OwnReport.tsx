import { viewState, type MyReport } from "@clarita/shared";
import { space } from "@clarita/shared/tokens";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { CloudOff, FileClock, TriangleAlert, WifiOff } from "lucide-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import { z } from "zod";

import { useAccount } from "../lib/account";
import { useMyReports } from "../lib/mine";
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
  const account = useAccount();

  if (!params.success) return <ReportNotFound />;
  if (account.status === "loading") return <Loading />;
  if (account.status === "offline") return <EmptyState icon={CloudOff} message={textos.cuentaSinSenal} announce />;
  const userId = "id" in account ? account.id : undefined;
  // Sin sesión aquí solo se llega por un enlace, o al cerrarse la cuenta.
  if (!userId) return <Redirect href="/mis-avisos" />;
  return (
    <Loaded userId={userId} id={params.data.id}>
      {children}
    </Loaded>
  );
}

function Loaded({ userId, id, children }: { userId: string; id: string; children: Children }) {
  const router = useRouter();
  const query = useMyReports(userId);
  const report = query.data?.find((candidate) => candidate.id === id);
  const state = viewState({
    hasData: query.data !== undefined,
    isEmpty: !report,
    isError: query.isError,
    isPaused: query.fetchStatus === "paused",
  });
  const toList = { label: textos.volverMisAvisos, onPress: () => router.dismissTo("/mis-avisos") };

  if (state === "content" && report) return children(report, userId, query);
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
