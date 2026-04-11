import { GraphData, SearchResult, HistoryStep, AlgorithmParams } from "./types";

const getNode = (graph: GraphData, id: string) => graph.nodes.find(n => n.id === id);

const getNeighbors = (graph: GraphData, nodeId: string) => {
  return graph.edges
    .filter(e => e.source === nodeId || e.target === nodeId)
    .map(e => {
      const targetId = e.source === nodeId ? e.target : e.source;
      return { id: targetId, weight: e.weight, edgeId: e.id };
    });
};

const heuristic = (graph: GraphData, a: string, b: string) => {
  const nodeA = getNode(graph, a);
  const nodeB = getNode(graph, b);
  if (!nodeA || !nodeB) return 0;
  return Math.sqrt(Math.pow(nodeA.x - nodeB.x, 2) + Math.pow(nodeA.y - nodeB.y, 2)) / 50;
};

class PriorityQueue<T> {
  private elements: { item: T; priority: number }[] = [];

  enqueue(item: T, priority: number) {
    this.elements.push({ item, priority });
    this.elements.sort((a, b) => a.priority - b.priority);
  }

  dequeue(): T | undefined {
    return this.elements.shift()?.item;
  }

  peek(): T | undefined {
    return this.elements[0]?.item;
  }

  isEmpty(): boolean {
    return this.elements.length === 0;
  }

  getElements(): T[] {
    return this.elements.map(e => e.item);
  }

  size(): number {
    return this.elements.length;
  }
}

export const runAlgorithm = (
  algorithmId: string,
  graph: GraphData,
  start: string,
  goal: string,
  params: AlgorithmParams = {}
): SearchResult => {
  const startTime = performance.now();
  let result: SearchResult;

  switch (algorithmId) {
    case "bfs": result = bfs(graph, start, goal); break;
    case "dfs": result = dfs(graph, start, goal); break;
    case "iddfs": result = iddfs(graph, start, goal); break;
    case "ucs": result = ucs(graph, start, goal); break;
    case "astar": result = astar(graph, start, goal, 1.0, false); break;
    case "astar-inadmissible": result = astar(graph, start, goal, 2.0, true); break;
    case "weighted-astar": result = astar(graph, start, goal, params.w ?? 1.5, false); break;
    case "greedy-best-first": result = greedyBestFirst(graph, start, goal); break;
    case "beam": result = beamSearch(graph, start, goal, params.k ?? 3); break;
    case "biucs": result = bidirectionalUCS(graph, start, goal); break;
    case "hill-climbing": result = hillClimbing(graph, start, goal, params.threshold ?? 15); break;
    case "simulated-annealing": result = simulatedAnnealing(graph, start, goal, params.initialTemp ?? 100, params.coolingRate ?? 0.95); break;
    case "genetic": result = geneticAlgorithm(graph, start, goal, params.populationSize ?? 100, params.generations ?? 200, params.mutationRate ?? 0.1); break;
    case "minimax": result = minimaxSearch(graph, start, goal, params.depth ?? 3); break;
    default: result = bfs(graph, start, goal);
  }

  result.elapsedMs = performance.now() - startTime;
  return result;
};

// BFS
function bfs(graph: GraphData, start: string, goal: string): SearchResult {
  const queue: { id: string; path: string[]; cost: number }[] = [{ id: start, path: [start], cost: 0 }];
  const visited = new Set<string>();
  const history: HistoryStep[] = [];
  let nodesExpanded = 0;

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);
    nodesExpanded++;

    history.push({
      expanded: current.id,
      visited: Array.from(visited),
      frontier: queue.map(q => q.id),
      pathSoFar: current.path,
      costSoFar: current.cost
    });

    if (current.id === goal) {
      return { path: current.path, cost: current.cost, nodesExpanded, elapsedMs: 0, history, found: true, algorithmName: "BFS" };
    }

    for (const neighbor of getNeighbors(graph, current.id)) {
      if (!visited.has(neighbor.id)) {
        queue.push({ id: neighbor.id, path: [...current.path, neighbor.id], cost: current.cost + neighbor.weight });
      }
    }
  }
  return { path: [], cost: 0, nodesExpanded, elapsedMs: 0, history, found: false, algorithmName: "BFS" };
}

// DFS
function dfs(graph: GraphData, start: string, goal: string): SearchResult {
  const stack: { id: string; path: string[]; cost: number }[] = [{ id: start, path: [start], cost: 0 }];
  const visited = new Set<string>();
  const history: HistoryStep[] = [];
  let nodesExpanded = 0;

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);
    nodesExpanded++;

    history.push({
      expanded: current.id,
      visited: Array.from(visited),
      frontier: stack.map(q => q.id),
      pathSoFar: current.path,
      costSoFar: current.cost
    });

    if (current.id === goal) {
      return { path: current.path, cost: current.cost, nodesExpanded, elapsedMs: 0, history, found: true, algorithmName: "DFS" };
    }

    const neighbors = getNeighbors(graph, current.id);
    for (let i = neighbors.length - 1; i >= 0; i--) {
      const neighbor = neighbors[i];
      if (!visited.has(neighbor.id)) {
        stack.push({ id: neighbor.id, path: [...current.path, neighbor.id], cost: current.cost + neighbor.weight });
      }
    }
  }
  return { path: [], cost: 0, nodesExpanded, elapsedMs: 0, history, found: false, algorithmName: "DFS" };
}

// IDDFS
function iddfs(graph: GraphData, start: string, goal: string): SearchResult {
  const history: HistoryStep[] = [];
  let nodesExpanded = 0;
  const visited = new Set<string>();

  function dls(node: string, path: string[], depth: number, cost: number): { found: boolean; path: string[]; cost: number } {
    visited.add(node);
    nodesExpanded++;

    history.push({
      expanded: node,
      visited: Array.from(visited),
      frontier: [],
      pathSoFar: path,
      costSoFar: cost
    });

    if (node === goal) return { found: true, path, cost };
    if (depth === 0) return { found: false, path: [], cost: 0 };

    for (const neighbor of getNeighbors(graph, node)) {
      if (!visited.has(neighbor.id)) {
        const result = dls(neighbor.id, [...path, neighbor.id], depth - 1, cost + neighbor.weight);
        if (result.found) return result;
      }
    }
    return { found: false, path: [], cost: 0 };
  }

  for (let depth = 0; depth <= graph.nodes.length; depth++) {
    visited.clear();
    const result = dls(start, [start], depth, 0);
    if (result.found) {
      return { path: result.path, cost: result.cost, nodesExpanded, elapsedMs: 0, history, found: true, algorithmName: "IDDFS" };
    }
  }
  return { path: [], cost: 0, nodesExpanded, elapsedMs: 0, history, found: false, algorithmName: "IDDFS" };
}

// UCS
function ucs(graph: GraphData, start: string, goal: string): SearchResult {
  const pq = new PriorityQueue<{ id: string; path: string[]; cost: number }>();
  pq.enqueue({ id: start, path: [start], cost: 0 }, 0);
  const visited = new Set<string>();
  const history: HistoryStep[] = [];
  let nodesExpanded = 0;

  while (!pq.isEmpty()) {
    const current = pq.dequeue()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);
    nodesExpanded++;

    history.push({
      expanded: current.id,
      visited: Array.from(visited),
      frontier: pq.getElements().map(e => e.id),
      pathSoFar: current.path,
      costSoFar: current.cost
    });

    if (current.id === goal) {
      return { path: current.path, cost: current.cost, nodesExpanded, elapsedMs: 0, history, found: true, algorithmName: "UCS" };
    }

    for (const neighbor of getNeighbors(graph, current.id)) {
      if (!visited.has(neighbor.id)) {
        const newCost = current.cost + neighbor.weight;
        pq.enqueue({ id: neighbor.id, path: [...current.path, neighbor.id], cost: newCost }, newCost);
      }
    }
  }
  return { path: [], cost: 0, nodesExpanded, elapsedMs: 0, history, found: false, algorithmName: "UCS" };
}

// A*
function astar(graph: GraphData, start: string, goal: string, weight: number, inadmissible: boolean): SearchResult {
  const pq = new PriorityQueue<{ id: string; path: string[]; g: number; f: number }>();
  const h0 = heuristic(graph, start, goal);
  pq.enqueue({ id: start, path: [start], g: 0, f: h0 * weight }, h0 * weight);
  const visited = new Set<string>();
  const history: HistoryStep[] = [];
  let nodesExpanded = 0;
  const name = inadmissible ? "A* (Non-admissible)" : weight !== 1.0 ? `Weighted A* (w=${weight})` : "A* (Admissible)";

  while (!pq.isEmpty()) {
    const current = pq.dequeue()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);
    nodesExpanded++;

    history.push({
      expanded: current.id,
      visited: Array.from(visited),
      frontier: pq.getElements().map(e => e.id),
      pathSoFar: current.path,
      costSoFar: current.g,
      f: current.f
    });

    if (current.id === goal) {
      return { path: current.path, cost: current.g, nodesExpanded, elapsedMs: 0, history, found: true, algorithmName: name };
    }

    for (const neighbor of getNeighbors(graph, current.id)) {
      if (!visited.has(neighbor.id)) {
        const g = current.g + neighbor.weight;
        const h = heuristic(graph, neighbor.id, goal);
        const f = g + h * weight;
        pq.enqueue({ id: neighbor.id, path: [...current.path, neighbor.id], g, f }, f);
      }
    }
  }
  return { path: [], cost: 0, nodesExpanded, elapsedMs: 0, history, found: false, algorithmName: name };
}

// Greedy Best-First
function greedyBestFirst(graph: GraphData, start: string, goal: string): SearchResult {
  const pq = new PriorityQueue<{ id: string; path: string[]; cost: number; h: number }>();
  const h0 = heuristic(graph, start, goal);
  pq.enqueue({ id: start, path: [start], cost: 0, h: h0 }, h0);
  const visited = new Set<string>();
  const history: HistoryStep[] = [];
  let nodesExpanded = 0;

  while (!pq.isEmpty()) {
    const current = pq.dequeue()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);
    nodesExpanded++;

    history.push({
      expanded: current.id,
      visited: Array.from(visited),
      frontier: pq.getElements().map(e => e.id),
      pathSoFar: current.path,
      costSoFar: current.cost,
      f: current.h
    });

    if (current.id === goal) {
      return { path: current.path, cost: current.cost, nodesExpanded, elapsedMs: 0, history, found: true, algorithmName: "Greedy Best-First" };
    }

    for (const neighbor of getNeighbors(graph, current.id)) {
      if (!visited.has(neighbor.id)) {
        const h = heuristic(graph, neighbor.id, goal);
        pq.enqueue({ id: neighbor.id, path: [...current.path, neighbor.id], cost: current.cost + neighbor.weight, h }, h);
      }
    }
  }
  return { path: [], cost: 0, nodesExpanded, elapsedMs: 0, history, found: false, algorithmName: "Greedy Best-First" };
}

// Beam Search
function beamSearch(graph: GraphData, start: string, goal: string, k: number): SearchResult {
  const history: HistoryStep[] = [];
  const visited = new Set<string>();
  let nodesExpanded = 0;

  let beam: { id: string; path: string[]; cost: number; h: number }[] = [
    { id: start, path: [start], cost: 0, h: heuristic(graph, start, goal) }
  ];

  while (beam.length > 0) {
    const candidates: { id: string; path: string[]; cost: number; h: number }[] = [];

    for (const current of beam) {
      if (visited.has(current.id)) continue;
      visited.add(current.id);
      nodesExpanded++;

      history.push({
        expanded: current.id,
        visited: Array.from(visited),
        frontier: beam.map(b => b.id),
        pathSoFar: current.path,
        costSoFar: current.cost,
        f: current.h
      });

      if (current.id === goal) {
        return { path: current.path, cost: current.cost, nodesExpanded, elapsedMs: 0, history, found: true, algorithmName: `Beam Search (k=${k})` };
      }

      for (const neighbor of getNeighbors(graph, current.id)) {
        if (!visited.has(neighbor.id)) {
          const h = heuristic(graph, neighbor.id, goal);
          candidates.push({ id: neighbor.id, path: [...current.path, neighbor.id], cost: current.cost + neighbor.weight, h });
        }
      }
    }

    candidates.sort((a, b) => a.h - b.h);
    beam = candidates.slice(0, k);
  }

  return { path: [], cost: 0, nodesExpanded, elapsedMs: 0, history, found: false, algorithmName: `Beam Search (k=${k})` };
}

// Bidirectional UCS
function bidirectionalUCS(graph: GraphData, start: string, goal: string): SearchResult {
  const history: HistoryStep[] = [];
  let nodesExpanded = 0;

  const forwardPQ = new PriorityQueue<{ id: string; path: string[]; cost: number }>();
  const backwardPQ = new PriorityQueue<{ id: string; path: string[]; cost: number }>();
  forwardPQ.enqueue({ id: start, path: [start], cost: 0 }, 0);
  backwardPQ.enqueue({ id: goal, path: [goal], cost: 0 }, 0);

  const forwardVisited = new Map<string, { cost: number; path: string[] }>();
  const backwardVisited = new Map<string, { cost: number; path: string[] }>();

  let bestCost = Infinity;
  let bestPath: string[] = [];

  while (!forwardPQ.isEmpty() || !backwardPQ.isEmpty()) {
    if (!forwardPQ.isEmpty()) {
      const current = forwardPQ.dequeue()!;
      if (!forwardVisited.has(current.id)) {
        forwardVisited.set(current.id, { cost: current.cost, path: current.path });
        nodesExpanded++;

        history.push({
          expanded: current.id,
          visited: Array.from(forwardVisited.keys()),
          frontier: forwardPQ.getElements().map(e => e.id),
          pathSoFar: current.path,
          costSoFar: current.cost
        });

        if (backwardVisited.has(current.id)) {
          const backward = backwardVisited.get(current.id)!;
          const totalCost = current.cost + backward.cost;
          if (totalCost < bestCost) {
            bestCost = totalCost;
            bestPath = [...current.path, ...backward.path.slice(1).reverse()];
          }
        }

        for (const neighbor of getNeighbors(graph, current.id)) {
          if (!forwardVisited.has(neighbor.id)) {
            forwardPQ.enqueue({ id: neighbor.id, path: [...current.path, neighbor.id], cost: current.cost + neighbor.weight }, current.cost + neighbor.weight);
          }
        }
      }
    }

    if (!backwardPQ.isEmpty()) {
      const current = backwardPQ.dequeue()!;
      if (!backwardVisited.has(current.id)) {
        backwardVisited.set(current.id, { cost: current.cost, path: current.path });
        nodesExpanded++;

        if (forwardVisited.has(current.id)) {
          const forward = forwardVisited.get(current.id)!;
          const totalCost = current.cost + forward.cost;
          if (totalCost < bestCost) {
            bestCost = totalCost;
            bestPath = [...forward.path, ...current.path.slice(1).reverse()];
          }
        }

        for (const neighbor of getNeighbors(graph, current.id)) {
          if (!backwardVisited.has(neighbor.id)) {
            backwardPQ.enqueue({ id: neighbor.id, path: [...current.path, neighbor.id], cost: current.cost + neighbor.weight }, current.cost + neighbor.weight);
          }
        }
      }
    }

    const forwardMin = forwardPQ.peek()?.cost ?? Infinity;
    const backwardMin = backwardPQ.peek()?.cost ?? Infinity;
    if (forwardMin + backwardMin >= bestCost) break;
  }

  if (bestPath.length > 0) {
    return { path: bestPath, cost: bestCost, nodesExpanded, elapsedMs: 0, history, found: true, algorithmName: "Bidirectional UCS" };
  }
  return { path: [], cost: 0, nodesExpanded, elapsedMs: 0, history, found: false, algorithmName: "Bidirectional UCS" };
}

// Hill Climbing (Load Balancing)
function hillClimbing(graph: GraphData, start: string, goal: string, threshold: number): SearchResult {
  const history: HistoryStep[] = [];
  let nodesExpanded = 0;
  const visited = new Set<string>();

  // Penalize congested edges (multiply by 1.5)
  const modifiedGraph: GraphData = {
    nodes: graph.nodes,
    edges: graph.edges.map(e => ({
      ...e,
      weight: e.weight >= threshold ? e.weight * 1.5 : e.weight
    }))
  };

  // Run UCS on modified graph and track history
  const pq = new PriorityQueue<{ id: string; path: string[]; cost: number }>();
  pq.enqueue({ id: start, path: [start], cost: 0 }, 0);

  while (!pq.isEmpty()) {
    const current = pq.dequeue()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);
    nodesExpanded++;

    const congestedEdgeIds = modifiedGraph.edges
      .filter(e => graph.edges.find(orig => orig.id === e.id && orig.weight >= threshold))
      .map(e => e.id);

    history.push({
      expanded: current.id,
      visited: Array.from(visited),
      frontier: pq.getElements().map(e => e.id),
      pathSoFar: current.path,
      costSoFar: current.cost,
      congestedEdges: congestedEdgeIds
    } as HistoryStep & { congestedEdges: string[] });

    if (current.id === goal) {
      return { path: current.path, cost: current.cost, nodesExpanded, elapsedMs: 0, history, found: true, algorithmName: "Hill Climbing (Load Balance)" };
    }

    for (const neighbor of getNeighbors(modifiedGraph, current.id)) {
      if (!visited.has(neighbor.id)) {
        pq.enqueue({ id: neighbor.id, path: [...current.path, neighbor.id], cost: current.cost + neighbor.weight }, current.cost + neighbor.weight);
      }
    }
  }
  return { path: [], cost: 0, nodesExpanded, elapsedMs: 0, history, found: false, algorithmName: "Hill Climbing (Load Balance)" };
}

// Simulated Annealing (Load Balancing)
function simulatedAnnealing(graph: GraphData, start: string, goal: string, initialTemp: number, coolingRate: number): SearchResult {
  const history: HistoryStep[] = [];
  let nodesExpanded = 0;

  // Start with UCS path cost as current state
  const currentEdgeWeights = graph.edges.map(e => e.weight);
  let temp = initialTemp;
  let bestCost = currentEdgeWeights.reduce((sum, w) => sum + w, 0);
  let currentWeights = [...currentEdgeWeights];

  while (temp > 0.1) {
    for (let i = 0; i < 50; i++) {
      const neighborWeights = [...currentWeights];
      const idx = Math.floor(Math.random() * neighborWeights.length);
      const factor = 0.8 + Math.random() * 0.4;
      neighborWeights[idx] = Math.max(1, neighborWeights[idx] * factor);

      const neighborCost = neighborWeights.reduce((sum, w) => sum + w, 0);
      const delta = neighborCost - bestCost;

      if (delta < 0 || Math.random() < Math.exp(-delta / temp)) {
        currentWeights = neighborWeights;
        bestCost = neighborCost;
      }
    }
    nodesExpanded++;

    history.push({
      expanded: null,
      visited: [],
      frontier: [],
      pathSoFar: [start, goal],
      costSoFar: bestCost,
      f: temp
    });

    temp *= coolingRate;
  }

  // Now run UCS with the adjusted weights to find actual path
  const adjustedGraph: GraphData = {
    nodes: graph.nodes,
    edges: graph.edges.map((e, i) => ({ ...e, weight: Math.max(1, currentWeights[i]) }))
  };

  const visited = new Set<string>();
  const pq = new PriorityQueue<{ id: string; path: string[]; cost: number }>();
  pq.enqueue({ id: start, path: [start], cost: 0 }, 0);

  while (!pq.isEmpty()) {
    const current = pq.dequeue()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);

    if (current.id === goal) {
      return { path: current.path, cost: current.cost, nodesExpanded, elapsedMs: 0, history, found: true, algorithmName: "Simulated Annealing" };
    }

    for (const neighbor of getNeighbors(adjustedGraph, current.id)) {
      if (!visited.has(neighbor.id)) {
        pq.enqueue({ id: neighbor.id, path: [...current.path, neighbor.id], cost: current.cost + neighbor.weight }, current.cost + neighbor.weight);
      }
    }
  }

  return { path: [], cost: 0, nodesExpanded, elapsedMs: 0, history, found: false, algorithmName: "Simulated Annealing" };
}

// Genetic Algorithm (Pathfinding)
function geneticAlgorithm(graph: GraphData, start: string, goal: string, populationSize: number, generations: number, mutationRate: number): SearchResult {
  const history: HistoryStep[] = [];
  let nodesExpanded = 0;

  const nodeIds = graph.nodes.map(n => n.id);

  // Generate a random path via random walk
  function randomPath(): string[] {
    const path = [start];
    const visitedInPath = new Set([start]);
    let current = start;
    let attempts = 0;

    while (current !== goal && attempts < 50) {
      const neighbors = getNeighbors(graph, current).filter(n => !visitedInPath.has(n.id));
      if (neighbors.length === 0) break;
      const next = neighbors[Math.floor(Math.random() * neighbors.length)];
      path.push(next.id);
      visitedInPath.add(next.id);
      current = next.id;
      attempts++;
    }

    // If not at goal, try to extend to goal if adjacent
    if (current !== goal) {
      const toGoal = getNeighbors(graph, current).find(n => n.id === goal);
      if (toGoal) path.push(goal);
    }

    return path;
  }

  function pathCost(path: string[]): number {
    if (path.length < 2) return Infinity;
    let cost = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const edge = graph.edges.find(e =>
        (e.source === path[i] && e.target === path[i + 1]) ||
        (e.target === path[i] && e.source === path[i + 1])
      );
      if (!edge) return Infinity;
      cost += edge.weight;
    }
    return cost;
  }

  function fitness(path: string[]): number {
    if (path[path.length - 1] !== goal) return 0;
    const cost = pathCost(path);
    return cost === Infinity ? 0 : 1 / (cost + 0.001);
  }

  function crossover(a: string[], b: string[]): string[] {
    if (a.length < 3) return a;
    const point = Math.floor(Math.random() * (a.length - 2)) + 1;
    const head = a.slice(0, point);
    const headSet = new Set(head);

    // Find continuation from b that doesn't revisit nodes in head
    const tail: string[] = [];
    let found = false;
    for (let i = 0; i < b.length; i++) {
      if (!headSet.has(b[i])) {
        tail.push(b[i]);
        headSet.add(b[i]);
        if (b[i] === goal) { found = true; break; }
      }
    }

    return found ? [...head, ...tail] : a;
  }

  function mutate(path: string[]): string[] {
    if (Math.random() > mutationRate || path.length < 3) return path;
    // Try inserting a random node
    const idx = Math.floor(Math.random() * (path.length - 1)) + 1;
    const available = nodeIds.filter(n => !path.includes(n));
    if (available.length === 0) return path;
    const newNode = available[Math.floor(Math.random() * available.length)];
    return [...path.slice(0, idx), newNode, ...path.slice(idx)];
  }

  // Initialize population
  let population = Array.from({ length: populationSize }, () => randomPath());

  let bestPath: string[] = [];
  let bestFit = -1;

  for (let gen = 0; gen < generations; gen++) {
    population.sort((a, b) => fitness(b) - fitness(a));

    const currentBestFit = fitness(population[0]);
    if (currentBestFit > bestFit) {
      bestFit = currentBestFit;
      bestPath = population[0];
    }

    nodesExpanded++;
    history.push({
      expanded: null,
      visited: bestPath,
      frontier: [],
      pathSoFar: bestPath,
      costSoFar: pathCost(bestPath) === Infinity ? 0 : pathCost(bestPath),
      f: gen
    });

    // Selection, crossover, mutation
    const elite = population.slice(0, 2);
    const newPop: string[][] = [...elite];

    while (newPop.length < populationSize) {
      // Tournament selection
      const a = population[Math.floor(Math.random() * Math.min(10, population.length))];
      const b = population[Math.floor(Math.random() * Math.min(10, population.length))];
      const parent1 = fitness(a) > fitness(b) ? a : b;
      const c = population[Math.floor(Math.random() * Math.min(10, population.length))];
      const d = population[Math.floor(Math.random() * Math.min(10, population.length))];
      const parent2 = fitness(c) > fitness(d) ? c : d;
      newPop.push(mutate(crossover(parent1, parent2)));
    }

    population = newPop;
  }

  const found = bestPath.length > 0 && bestPath[bestPath.length - 1] === goal;
  const cost = found ? pathCost(bestPath) : 0;

  return { path: bestPath, cost, nodesExpanded, elapsedMs: 0, history, found, algorithmName: "Genetic Algorithm" };
}

// Minimax + Alpha-Beta (Adversarial)
function minimaxSearch(graph: GraphData, start: string, goal: string, depth: number): SearchResult {
  const history: HistoryStep[] = [];
  let nodesExpanded = 0;

  // Game state: edge weights (user wants to increase, AI wants to decrease)
  const edgeWeights = new Map(graph.edges.map(e => [e.id, e.weight]));

  function getPathCost(weights: Map<string, number>): number {
    const pq = new PriorityQueue<{ id: string; cost: number }>();
    pq.enqueue({ id: start, cost: 0 }, 0);
    const vis = new Set<string>();

    while (!pq.isEmpty()) {
      const curr = pq.dequeue()!;
      if (vis.has(curr.id)) continue;
      vis.add(curr.id);
      if (curr.id === goal) return curr.cost;

      for (const neighbor of getNeighbors(graph, curr.id)) {
        if (!vis.has(neighbor.id)) {
          const w = weights.get(neighbor.edgeId) ?? neighbor.weight;
          pq.enqueue({ id: neighbor.id, cost: curr.cost + w }, curr.cost + w);
        }
      }
    }
    return Infinity;
  }

  function minimax(weights: Map<string, number>, d: number, isMax: boolean, alpha: number, beta: number): number {
    nodesExpanded++;
    if (d === 0) return getPathCost(weights);

    const edgeIds = graph.edges.map(e => e.id);

    if (isMax) {
      // User: try to increase edge weights (congestion)
      let maxVal = -Infinity;
      for (const edgeId of edgeIds) {
        const newWeights = new Map(weights);
        const current = newWeights.get(edgeId) ?? 1;
        newWeights.set(edgeId, current * 2);
        const val = minimax(newWeights, d - 1, false, alpha, beta);
        maxVal = Math.max(maxVal, val);
        alpha = Math.max(alpha, val);
        if (beta <= alpha) break;
      }
      return maxVal;
    } else {
      // AI: try to reduce edge weights (decongest)
      let minVal = Infinity;
      for (const edgeId of edgeIds) {
        const newWeights = new Map(weights);
        const current = newWeights.get(edgeId) ?? 1;
        newWeights.set(edgeId, Math.max(1, current * 0.5));
        const val = minimax(newWeights, d - 1, true, alpha, beta);
        minVal = Math.min(minVal, val);
        beta = Math.min(beta, val);
        if (beta <= alpha) break;
      }
      return minVal;
    }
  }

  // Run minimax to find best AI action
  const bestWeights = new Map(edgeWeights);
  let bestVal = Infinity;

  for (const edgeId of graph.edges.map(e => e.id)) {
    const newWeights = new Map(edgeWeights);
    const current = newWeights.get(edgeId) ?? 1;
    newWeights.set(edgeId, Math.max(1, current * 0.5));
    const val = minimax(newWeights, Math.min(depth - 1, 2), true, -Infinity, Infinity);
    if (val < bestVal) {
      bestVal = val;
      bestWeights.set(edgeId, Math.max(1, current * 0.5));
    }
  }

  // Run UCS with the resulting weights
  const finalGraph: GraphData = {
    nodes: graph.nodes,
    edges: graph.edges.map(e => ({ ...e, weight: bestWeights.get(e.id) ?? e.weight }))
  };

  const visited = new Set<string>();
  const pq = new PriorityQueue<{ id: string; path: string[]; cost: number }>();
  pq.enqueue({ id: start, path: [start], cost: 0 }, 0);

  while (!pq.isEmpty()) {
    const current = pq.dequeue()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);

    history.push({
      expanded: current.id,
      visited: Array.from(visited),
      frontier: pq.getElements().map(e => e.id),
      pathSoFar: current.path,
      costSoFar: current.cost
    });

    if (current.id === goal) {
      return { path: current.path, cost: current.cost, nodesExpanded, elapsedMs: 0, history, found: true, algorithmName: "Minimax + Alpha-Beta" };
    }

    for (const neighbor of getNeighbors(finalGraph, current.id)) {
      if (!visited.has(neighbor.id)) {
        pq.enqueue({ id: neighbor.id, path: [...current.path, neighbor.id], cost: current.cost + neighbor.weight }, current.cost + neighbor.weight);
      }
    }
  }

  return { path: [], cost: 0, nodesExpanded, elapsedMs: 0, history, found: false, algorithmName: "Minimax + Alpha-Beta" };
}
