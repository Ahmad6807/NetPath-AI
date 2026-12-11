export * from "./generated/api";
// The generated Zod schemas and their plain TypeScript counterparts share names
// (LoginBody, SaveGraphBody, SignupBody), which makes a wildcard re-export of
// both modules ambiguous. Re-export the remaining interfaces explicitly; the
// three shared request bodies are available as Zod schemas from ./generated/api.
export type {
  AlgorithmInfo,
  AlgorithmParam,
  AlgorithmParamType,
  AuthResponse,
  ErrorResponse,
  GraphData,
  GraphEdge,
  GraphNode,
  HealthStatus,
  MessageResponse,
  SavedGraph,
  User,
} from "./generated/types";
