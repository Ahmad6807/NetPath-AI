export interface GraphNode {
  id: string;
  x: number;
  y: number;
  label: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  weight: number;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface HistoryStep {
  expanded: string | null;
  visited: string[];
  frontier: string[];
  pathSoFar: string[];
  costSoFar: number;
  f?: number;
}

export interface SearchResult {
  path: string[];
  cost: number;
  nodesExpanded: number;
  elapsedMs: number;
  history: HistoryStep[];
  found: boolean;
  algorithmName: string;
}

export interface AlgorithmParams {
  w?: number;             // Weighted A*
  k?: number;             // Beam Search
  populationSize?: number;// Genetic
  generations?: number;   // Genetic
  mutationRate?: number;  // Genetic
  initialTemp?: number;   // SA
  coolingRate?: number;   // SA
  threshold?: number;     // Hill Climbing
  depth?: number;         // Minimax
}
