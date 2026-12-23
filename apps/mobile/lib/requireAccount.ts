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
    if (account.status === "account") return true;
    router.navigate("/entrar");
    return false;
  };
}
