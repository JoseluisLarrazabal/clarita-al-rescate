// Lo que la persona pidió. El aviso se lee como lo ve cualquiera: cerrado, oculto o borrado, ya no está.
import { zoneLabel, type ContactRequest } from "@clarita/shared";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";

import { useContacts } from "../lib/contact";
import { useReport } from "../lib/reports";
import { photoUrl } from "../lib/supabase";
import { estadoSolicitud, textos } from "../lib/textos";
import { ContactsError } from "./ContactsError";
import { Notice } from "./Notice";
import { ReportCard, ReportCardSkeleton } from "./ReportCard";

export function SentRequests({ userId }: { userId: string }) {
  const contacts = useContacts(userId);
  // shortcut: las 20 más nuevas, cada una pide su aviso; paginar si alguien junta más.
  const sent = contacts.data?.sent.slice(0, 20);

  if (!contacts.data && contacts.isError) return <ContactsError query={contacts} />;
  if (!sent?.length) return null;
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="font-display text-card text-ink">
        {textos.tusSolicitudes}
      </Text>
      {sent.map((request) => (
        <Sent key={request.id} request={request} />
      ))}
    </View>
  );
}

function Sent({ request }: { request: ContactRequest }) {
  const router = useRouter();
  const query = useReport(request.report_id);
  const report = query.data;
  const note = estadoSolicitud[request.status].corto;
  const open = () => router.navigate({ pathname: "/a/[id]", params: { id: request.report_id } });

  if (report) {
    const cover = report.photo_paths[0];
    return (
      <ReportCard
        report={report}
        photoUrl={cover ? photoUrl(cover) : null}
        zone={zoneLabel(report)}
        note={note}
        onPress={open}
      />
    );
  }
  const paused = query.fetchStatus === "paused";
  if (report === undefined && !query.isError && !paused) return <ReportCardSkeleton />;
  return (
    <View className="gap-3 rounded-card bg-surface p-4">
      <Text className="font-text-semibold text-body text-ink">{note}</Text>
      {report === null ? (
        <Text className="font-text text-body text-ink-2">{textos.yaNoEsta}</Text>
      ) : (
        <Notice message={textos.fallaAviso} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      )}
    </View>
  );
}
