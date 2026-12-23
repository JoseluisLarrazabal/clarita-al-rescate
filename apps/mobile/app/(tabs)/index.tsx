import { Dog } from "lucide-react-native";

import { EmptyState } from "../../components/EmptyState";

export default function Cerca() {
  return (
    <EmptyState
      title="Cerca"
      icon={Dog}
      message="Todavía no hay avisos cerca. Si ves un perrito, sé la primera persona en ayudar."
    />
  );
}
