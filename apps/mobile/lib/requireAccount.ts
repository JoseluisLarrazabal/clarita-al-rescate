import { useRouter } from "expo-router";

import { useAccount } from "./account";

/**
 * Para una acción que exige cuenta: `if (!requireAccount()) return;`. Sin cuenta abre "Entrar", que
 * al terminar vuelve a la pantalla de donde se vino.
 */
export function useRequireAccount() {
  const router = useRouter();
  const account = useAccount();
  return () => {
    // Sin señal y con el token vencido la cuenta sigue ahí: se puede escribir y el aviso espera en la cola.
    if (account.status === "account" || (account.status === "offline" && account.hadAccount)) return true;
    router.navigate("/entrar");
    return false;
  };
}
