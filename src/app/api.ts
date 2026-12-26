// Standalone data layer: same `api` surface the UI uses in the Muse
// artifact, backed by localStorage instead of server actions.
export { api } from "../local-api";
export type { ApiRequest, ApiResponse } from "../local-api";
