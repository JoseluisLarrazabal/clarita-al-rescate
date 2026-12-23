import { ScanSearch } from "lucide-react-native";

import { EmptyState } from "../../components/EmptyState";

export default function Buscar() {
  return (
    <EmptyState
      title="Buscar con foto"
      icon={ScanSearch}
      message="Con una foto verás los perritos que más se parecen. La app sugiere, tú decides."
    />
  );
}
