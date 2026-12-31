import { textos } from "../lib/textos";
import { Notice } from "./Notice";
import { useAnnounce } from "./useAnnounce";

/** No se pudieron leer las solicitudes: se dice y se puede volver a intentar. */
export function ContactsError({ query }: { query: { refetch: () => unknown; isFetching: boolean } }) {
  useAnnounce(textos.fallaSolicitudes);
  return <Notice message={textos.fallaSolicitudes} onRetry={() => void query.refetch()} retrying={query.isFetching} />;
}
