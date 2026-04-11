import { Router, type IRouter } from "express";

const router: IRouter = Router();

const algorithms = [
  {
    id: "bfs",
    name: "BFS",
    category: "Uninformed",
    description: "Breadth-First Search — explores all nodes at present depth before moving to next level",
    params: [],
  },
  {
    id: "dfs",
    name: "DFS",
    category: "Uninformed",
    description: "Depth-First Search — explores as far as possible along each branch before backtracking",
    params: [],
  },
  {
    id: "iddfs",
    name: "IDDFS",
    category: "Uninformed",
    description: "Iterative Deepening DFS — combines BFS completeness with DFS space efficiency",
    params: [],
  },
  {
    id: "ucs",
    name: "UCS",
    category: "Uninformed",
    description: "Uniform Cost Search — expands node with lowest path cost (Dijkstra's algorithm)",
    params: [],
  },
  {
    id: "astar",
    name: "A* (Admissible)",
    category: "Informed",
    description: "A* with admissible Euclidean heuristic — optimal and complete",
    params: [],
  },
  {
    id: "astar-inadmissible",
    name: "A* (Non-admissible)",
    category: "Informed",
    description: "A* with overestimating heuristic — faster but may not find optimal path",
    params: [],
  },
  {
    id: "weighted-astar",
    name: "Weighted A*",
    category: "Informed",
    description: "A* with f = g + w*h, trades optimality for speed",
    params: [
      { name: "w", label: "Weight (w)", type: "number", default: 1.5, min: 1.0, max: 3.0, step: 0.1 },
    ],
  },
  {
    id: "greedy-best-first",
    name: "Best-First Greedy",
    category: "Informed",
    description: "Greedy search guided purely by heuristic — fast but not optimal",
    params: [],
  },
  {
    id: "beam",
    name: "Beam Search",
    category: "Informed",
    description: "Informed search that keeps only k best nodes at each level",
    params: [
      { name: "k", label: "Beam Width (k)", type: "number", default: 3, min: 1, max: 10, step: 1 },
    ],
  },
  {
    id: "biucs",
    name: "Bidirectional UCS",
    category: "Bidirectional",
    description: "UCS expanding from both start and goal simultaneously",
    params: [],
  },
  {
    id: "hill-climbing",
    name: "Hill Climbing",
    category: "Local Search",
    description: "Load balancing — penalizes congested edges by multiplying weight",
    params: [
      { name: "threshold", label: "Congestion Threshold", type: "number", default: 15, min: 1, max: 100, step: 1 },
    ],
  },
  {
    id: "simulated-annealing",
    name: "Simulated Annealing",
    category: "Local Search",
    description: "Probabilistic load balancing — randomly adjusts edge weights with acceptance probability",
    params: [
      { name: "initialTemp", label: "Initial Temperature", type: "number", default: 100, min: 10, max: 1000, step: 10 },
      { name: "coolingRate", label: "Cooling Rate", type: "number", default: 0.95, min: 0.5, max: 0.99, step: 0.01 },
    ],
  },
  {
    id: "genetic",
    name: "Genetic Algorithm",
    category: "Metaheuristic",
    description: "Population-based pathfinding using crossover and mutation",
    params: [
      { name: "populationSize", label: "Population Size", type: "number", default: 100, min: 20, max: 500, step: 10 },
      { name: "generations", label: "Generations", type: "number", default: 200, min: 50, max: 500, step: 10 },
      { name: "mutationRate", label: "Mutation Rate", type: "number", default: 0.1, min: 0.01, max: 0.5, step: 0.01 },
    ],
  },
  {
    id: "minimax",
    name: "Minimax + Alpha-Beta",
    category: "Adversarial",
    description: "Turn-based adversarial search — user congests edges, AI reduces congestion",
    params: [
      { name: "depth", label: "Search Depth", type: "number", default: 3, min: 1, max: 5, step: 1 },
    ],
  },
];

router.get("/algorithms/list", async (_req, res): Promise<void> => {
  res.json(algorithms);
});

export default router;
