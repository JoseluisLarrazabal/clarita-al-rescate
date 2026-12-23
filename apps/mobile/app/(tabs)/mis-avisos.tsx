import { ClipboardList } from "lucide-react-native";

import { EmptyState } from "../../components/EmptyState";

export default function MisAvisos() {
  return <EmptyState title="Mis avisos" icon={ClipboardList} message="Aquí vas a ver los avisos que publiques." />;
}
