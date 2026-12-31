import { useRouter } from "expo-router";

import { canWrite, useAccount } from "./account";

/**
 * Para una acción que exige cuenta: `if (!requireAccount()) return;`. Sin cuenta abre "Entrar", que
 * al terminar vuelve a la pantalla de donde se vino.
 */
export function useRequireAccount() {
  const router = useRouter();
  const account = useAccount();
  return () => {
    // Sin señal y con el token vencido la cuenta sigue ahí: se puede escribir y el aviso espera en la cola.
    if (canWrite(account)) return true;
    // Suspendida no sirve volver a entrar: "Mis avisos" lo explica y deja cerrar sesión.
    router.navigate(account.status === "suspended" ? "/mis-avisos" : "/entrar");
    return false;
  };
}
