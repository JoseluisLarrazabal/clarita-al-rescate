import { ReportNotFound } from "../components/ReportNotFound";

// Solo en desarrollo: en producción Metro descarta el require, y con él el catálogo y sus datos.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- un import estático lo metería en producción.
export default __DEV__ ? (require("../dev/Catalog") as typeof import("../dev/Catalog")).Catalog : ReportNotFound;
