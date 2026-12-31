// Pedir contacto desde un aviso público, y lo que pasó con esa solicitud.
import {
  ANSWER_MAX,
  MESSAGE_MAX,
  requestDraft,
  requestProblem,
  type ContactRequest,
  type ReportDetail,
} from "@clarita/shared";
import { useRouter } from "expo-router";
import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AccessibilityInfo, Text, TextInput, View } from "react-native";

import { useAccount } from "../lib/account";
import { openWhatsapp, sendRequest, useContacts } from "../lib/contact";
import { useMyReports } from "../lib/mine";
import { refreshReports } from "../lib/query";
import { useRequireAccount } from "../lib/requireAccount";
import { estadoSolicitud, problemaSolicitud, textos } from "../lib/textos";
import { AntiScam } from "./AntiScam";
import { Button } from "./Button";
import { ContactsError } from "./ContactsError";
import { Input } from "./Input";
import { Notice } from "./Notice";
import { Sheet } from "./Sheet";
import { useAnnounce } from "./useAnnounce";

/** `note` va al final del aviso; `action`, el botón primario, abajo en la zona del pulgar. */
export function useContact(report: ReportDetail | null | undefined): { note: ReactNode; action: ReactNode } {
  const router = useRouter();
  const account = useAccount();
  const requireAccount = useRequireAccount();
  const [open, setOpen] = useState(false);
  // Solo se le pide contacto a un perdido o a un refugio.
  const target = report && (report.kind === "lost" || report.kind === "sheltered") ? report : null;
  const userId = target && "id" in account ? account.id : undefined;
  const mine = useMyReports(userId);
  const contacts = useContacts(account.status === "account" ? userId : undefined);
  const none = { note: null, action: null };

  if (!target || account.status === "loading") return none;
  const note = (text: string) => ({
    note: <Text className="font-text text-body text-ink-2">{text}</Text>,
    action: null,
  });
  if (account.status === "suspended") return note(problemaSolicitud.suspended);
  // Sin haber leído los avisos propios no se sabe si es suyo: no se ofrece contacto.
  if (userId && !mine.data) {
    if (mine.isError) {
      return {
        note: (
          <Notice message={textos.fallaPropios} onRetry={() => void mine.refetch()} retrying={mine.isFetching} />
        ),
        action: null,
      };
    }
    return mine.fetchStatus === "paused" ? note(textos.contactoSinSenal) : none;
  }
  if (mine.data?.some((own) => own.id === target.id)) {
    return {
      note: null,
      action: (
        <Button
          label={textos.verMiAviso}
          onPress={() => router.navigate({ pathname: "/mio/[id]", params: { id: target.id } })}
        />
      ),
    };
  }
  if (account.status === "offline") return note(textos.cuentaSinSenal);
  if (account.status !== "account") {
    return {
      note: <Text className="font-text text-body text-ink-2">{textos.contactoSinCuenta}</Text>,
      action: <Button label={textos.pedirContacto} onPress={() => void requireAccount()} />,
    };
  }
  if (!contacts.data) {
    if (contacts.isError) return { note: <ContactsError query={contacts} />, action: null };
    return contacts.fetchStatus === "paused" ? note(textos.contactoSinSenal) : none;
  }
  const request = contacts.data.sent.find((sent) => sent.report_id === target.id);
  if (request) {
    const state = (
      <View accessible className="rounded-photo border-2 border-line bg-surface p-4">
        <Text className="font-text-semibold text-body text-ink">{estadoSolicitud[request.status].largo}</Text>
      </View>
    );
    // Sin nada que tocar, el estado va donde estaba el botón: al enviar se ve sin desplazarse.
    return request.status === "accepted"
      ? { note: state, action: <Whatsapp key={request.id} request={request} /> }
      : { note: null, action: state };
  }
  return {
    note: null,
    action: (
      <>
        <Button label={textos.pedirContacto} onPress={() => setOpen(true)} />
        {/* Sigue montada al cerrarse: lo escrito no se pierde por un toque fuera. */}
        <RequestSheet key={target.id} report={target} visible={open} onClose={() => setOpen(false)} />
      </>
    ),
  };
}

function Whatsapp({ request }: { request: ContactRequest }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const lock = useRef(false);
  useAnnounce(problem);

  async function write() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setProblem(null);
    try {
      if (!(await openWhatsapp(request.id))) setProblem(textos.whatsappNoDisponible);
    } catch (error) {
      // El error no se registra: podría llevar la dirección con el número.
      const why = requestProblem(error);
      setProblem(why === "offline" ? problemaSolicitud.offline : textos.fallaWhatsapp);
    }
    lock.current = false;
    setBusy(false);
  }

  return (
    <>
      {problem ? <Text className="font-text-semibold text-body text-ink">{problem}</Text> : null}
      <Button label={textos.escribirWhatsapp} loading={busy} onPress={() => void write()} />
    </>
  );
}

type SheetProps = { report: ReportDetail; visible: boolean; onClose: () => void };

function RequestSheet({ report, visible, onClose }: SheetProps) {
  const [message, setMessage] = useState("");
  const [answer, setAnswer] = useState("");
  const [missing, setMissing] = useState<{ message: boolean; answer: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(false);
  const messageField = useRef<ComponentRef<typeof TextInput>>(null);
  const answerField = useRef<ComponentRef<typeof TextInput>>(null);
  const question = report.verification_question;
  const hasQuestion = question !== null;
  useAnnounce(visible ? problem : null);

  async function submit() {
    if (lock.current) return;
    const { draft, missing } = requestDraft(message, answer, hasQuestion);
    setMissing(missing);
    if (missing) return (missing.message ? messageField : answerField).current?.focus();
    lock.current = true;
    setSending(true);
    setProblem(null);
    try {
      await sendRequest(report.id, draft);
      AccessibilityInfo.announceForAccessibility(textos.solicitudEnviada);
      // Si no se pudo releer, la hoja seguiría abierta sin decir nada.
      onClose();
    } catch (error) {
      const why = requestProblem(error);
      setProblem(problemaSolicitud[why]);
      // Pudo cerrarse, o su autor agregó una pregunta: se vuelve a leer el aviso.
      if (why === "closed") void refreshReports();
    }
    lock.current = false;
    setSending(false);
  }

  return (
    <Sheet visible={visible} onClose={onClose} title={textos.solicitudTitulo}>
      <Text className="font-text text-body text-ink">
        {report.kind === "lost" ? textos.contactoPerdido : textos.contactoRefugio}
      </Text>
      <AntiScam />
      <Input
        ref={messageField}
        label={textos.tuMensaje}
        value={message}
        onChangeText={setMessage}
        multiline
        textAlignVertical="top"
        maxLength={MESSAGE_MAX}
        help={textos.mensajeAyuda}
        error={missing?.message ? textos.faltaMensaje : undefined}
      />
      {hasQuestion ? (
        <>
          <View accessible className="gap-1">
            <Text className="font-text-semibold text-meta text-ink-2">{textos.preguntaDelAviso}</Text>
            <Text className="font-text-bold text-body text-ink">{question}</Text>
          </View>
          <Input
            ref={answerField}
            label={textos.tuRespuesta}
            value={answer}
            onChangeText={setAnswer}
            multiline
            textAlignVertical="top"
            maxLength={ANSWER_MAX}
            error={missing?.answer ? textos.faltaRespuesta : undefined}
          />
        </>
      ) : null}
      <Text className="font-text text-meta text-ink-2">{textos.comoSigue}</Text>
      {problem ? <Text className="font-text-semibold text-body text-ink">{problem}</Text> : null}
      <Button label={textos.enviarSolicitud} loading={sending} onPress={() => void submit()} />
    </Sheet>
  );
}
