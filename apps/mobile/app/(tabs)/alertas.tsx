import { Bell } from "lucide-react-native";

import { EmptyState } from "../../components/EmptyState";

export default function Alertas() {
  return (
    <EmptyState
      title="Alertas"
      icon={Bell}
      message="Todavía no tienes alertas. Aquí verás cuando alguien vea un perrito parecido al tuyo."
    />
  );
}
