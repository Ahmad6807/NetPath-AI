import { useState, useEffect, useCallback, useRef, type ChangeEvent } from "react";
import { useAuth } from "@/hooks/use-auth";
import GraphCanvas, { type GraphCanvasHandle } from "@/components/GraphCanvas";
import { GraphData, SearchResult, AlgorithmParams, GraphNode, GraphEdge } from "@/lib/types";
import { runAlgorithm } from "@/lib/algorithms";
import { useListGraphs, useSaveGraph, useDeleteGraph, getListGraphsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

const ALGORITHMS = [
  { id: "bfs", name: "BFS", category: "Uninformed", params: [] },
  { id: "dfs", name: "DFS", category: "Uninformed", params: [] },
  { id: "iddfs", name: "IDDFS", category: "Uninformed", params: [] },
  { id: "ucs", name: "UCS (Dijkstra)", category: "Uninformed", params: [] },
  { id: "astar", name: "A* (Admissible)", category: "Informed", params: [] },
  { id: "astar-inadmissible", name: "A* (Non-admissible)", category: "Informed", params: [] },
  { id: "weighted-astar", name: "Weighted A*", category: "Informed", params: [{ name: "w", label: "Weight (w)", min: 1, max: 3, step: 0.1, default: 1.5 }] },
  { id: "greedy-best-first", name: "Greedy Best-First", category: "Informed", params: [] },
  { id: "beam", name: "Beam Search", category: "Informed", params: [{ name: "k", label: "Beam Width (k)", min: 1, max: 10, step: 1, default: 3 }] },
  { id: "biucs", name: "Bidirectional UCS", category: "Bidirectional", params: [] },
  { id: "hill-climbing", name: "Hill Climbing", category: "Local Search", params: [{ name: "threshold", label: "Congestion Threshold", min: 1, max: 100, step: 1, default: 15 }] },
  { id: "simulated-annealing", name: "Simulated Annealing", category: "Local Search", params: [
    { name: "initialTemp", label: "Initial Temperature", min: 10, max: 1000, step: 10, default: 100 },
    { name: "coolingRate", label: "Cooling Rate", min: 0.5, max: 0.99, step: 0.01, default: 0.95 }
  ]},
  { id: "genetic", name: "Genetic Algorithm", category: "Metaheuristic", params: [
    { name: "populationSize", label: "Population Size", min: 20, max: 300, step: 10, default: 100 },
    { name: "generations", label: "Generations", min: 50, max: 300, step: 10, default: 150 },
    { name: "mutationRate", label: "Mutation Rate", min: 0.01, max: 0.5, step: 0.01, default: 0.1 }
  ]},
  { id: "minimax", name: "Minimax + Alpha-Beta", category: "Adversarial", params: [
    { name: "depth", label: "Search Depth", min: 1, max: 5, step: 1, default: 3 }
  ]},
];

const ALGO_DESCRIPTIONS: Record<string, string> = {
  bfs: "Explores all neighbors at the current depth before going deeper. Guarantees the shortest path by hop count.",
  dfs: "Explores as deep as possible before backtracking. Not guaranteed optimal — useful for reachability.",
  iddfs: "Iterative deepening DFS: BFS completeness with DFS memory. Repeats DFS at increasing depth limits.",
  ucs: "Expands the lowest-cost frontier node (Dijkstra's). Guarantees the optimal cost path.",
  astar: "Uses an admissible heuristic (Euclidean/50) guiding search to the goal. Optimal and complete.",
  "astar-inadmissible": "A* with an inflated heuristic (2×). May find suboptimal paths but expands far fewer nodes.",
  "weighted-astar": "A* with heuristic weighted by w. Higher w trades optimality for speed (w=1 is standard A*).",
  "greedy-best-first": "Always expands the node that looks closest to the goal. Fast but not optimal.",
  beam: "Keeps only the k most promising nodes at each frontier level. Incomplete but memory-efficient.",
  biucs: "Runs UCS simultaneously from both start and goal, meeting in the middle. Efficient for large graphs.",
  "hill-climbing": "Treats edges above the congestion threshold as penalized. Finds a load-balanced path via UCS.",
  "simulated-annealing": "Optimizes edge weight distribution stochastically. Uses temperature annealing to escape local minima.",
  genetic: "Evolves a population of random paths using selection, crossover and mutation. Good for complex topologies.",
  minimax: "Adversarial game: AI decongests edges while an adversary congests them. Uses alpha-beta pruning.",
};

export default function AppPage() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canvasRef = useRef<GraphCanvasHandle>(null);

  const [graph, setGraph] = useState<GraphData>({ nodes: [], edges: [] });
  const [mode, setMode] = useState<"edit" | "addNode" | "addEdge" | "setStart" | "setGoal">("edit");
  const [startNode, setStartNode] = useState<string | null>(null);
  const [goalNode, setGoalNode] = useState<string | null>(null);

  const [algorithm, setAlgorithm] = useState("bfs");
  const [params, setParams] = useState<AlgorithmParams>({});
  const [searchResult, setSearchResult] = useState<SearchResult | null>(null);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [showHelp, setShowHelp] = useState(false);
  const [showAlgoDesc, setShowAlgoDesc] = useState(true);

  const currentAlgo = ALGORITHMS.find(a => a.id === algorithm) ?? ALGORITHMS[0];

  useEffect(() => {
    const defaults: AlgorithmParams = {};
    for (const p of currentAlgo.params) {
      (defaults as Record<string, number>)[p.name] = p.default;
    }
    setParams(defaults);
  }, [algorithm]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isPlaying && searchResult && historyIndex < searchResult.history.length - 1) {
      interval = setInterval(() => {
        setHistoryIndex(prev => prev + 1);
      }, 700 / playbackSpeed);
    } else if (isPlaying && searchResult && historyIndex >= searchResult.history.length - 1) {
      setIsPlaying(false);
    }
    return () => clearInterval(interval);
  }, [isPlaying, historyIndex, searchResult, playbackSpeed]);

  const handleReset = useCallback(() => {
    setSearchResult(null);
    setHistoryIndex(-1);
    setIsPlaying(false);
  }, []);

  const handleRun = useCallback(() => {
    if (!startNode || !goalNode) {
      toast({ title: "Set start and goal nodes first", description: "Use 'Set Start' and 'Set Goal' modes or press S / G", variant: "destructive" });
      return;
    }
    if (graph.nodes.length < 2) {
      toast({ title: "Graph needs at least 2 nodes", variant: "destructive" });
      return;
    }
    const result = runAlgorithm(algorithm, graph, startNode, goalNode, params);
    setSearchResult(result);
    setHistoryIndex(0);
    setIsPlaying(true);
    if (!result.found) {
      toast({ title: "No path found", description: `${result.algorithmName} could not reach the goal`, variant: "destructive" });
    } else {
      toast({ title: `Path found — cost ${result.cost.toFixed(1)}`, description: `${result.nodesExpanded} nodes expanded in ${result.elapsedMs.toFixed(1)}ms` });
    }
  }, [algorithm, graph, startNode, goalNode, params, toast]);

  const loadPreset = useCallback(() => {
    setGraph({
      nodes: [
        { id: "A", label: "A", x: 120, y: 100 },
        { id: "B", label: "B", x: 280, y: 75 },
        { id: "C", label: "C", x: 440, y: 110 },
        { id: "D", label: "D", x: 190, y: 210 },
        { id: "E", label: "E", x: 350, y: 205 },
        { id: "F", label: "F", x: 500, y: 200 },
        { id: "G", label: "G", x: 160, y: 330 },
        { id: "H", label: "H", x: 320, y: 315 },
        { id: "I", label: "I", x: 460, y: 305 },
        { id: "J", label: "J", x: 590, y: 210 },
      ],
      edges: [
        { id: "e1", source: "A", target: "B", weight: 4 },
        { id: "e2", source: "A", target: "D", weight: 3 },
        { id: "e3", source: "B", target: "C", weight: 6 },
        { id: "e4", source: "B", target: "E", weight: 5 },
        { id: "e5", source: "C", target: "F", weight: 3 },
        { id: "e6", source: "D", target: "E", weight: 4 },
        { id: "e7", source: "D", target: "G", weight: 5 },
        { id: "e8", source: "E", target: "H", weight: 3 },
        { id: "e9", source: "E", target: "F", weight: 2 },
        { id: "e10", source: "F", target: "I", weight: 4 },
        { id: "e11", source: "F", target: "J", weight: 7 },
        { id: "e12", source: "G", target: "H", weight: 6 },
        { id: "e13", source: "H", target: "I", weight: 2 },
        { id: "e14", source: "I", target: "J", weight: 3 },
      ]
    });
    setStartNode("A");
    setGoalNode("J");
    handleReset();
    toast({ title: "Preset graph loaded", description: "Start: A → Goal: J" });
  }, [handleReset, toast]);

  const generateRandomGraph = useCallback(() => {
    const nodeCount = Math.floor(Math.random() * 5) + 6;
    const labels = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

    const nodes: GraphNode[] = Array.from({ length: nodeCount }, (_, i) => {
      const angle = (2 * Math.PI * i) / nodeCount;
      const r = 170;
      const jitter = () => (Math.random() - 0.5) * 80;
      return { id: `r${i}`, label: labels[i], x: 400 + Math.cos(angle) * r + jitter(), y: 250 + Math.sin(angle) * r + jitter() };
    });

    const edges: GraphEdge[] = [];
    const connected = [0];
    const remaining = Array.from({ length: nodeCount - 1 }, (_, i) => i + 1);

    while (remaining.length > 0) {
      const from = connected[Math.floor(Math.random() * connected.length)];
      const toIdx = Math.floor(Math.random() * remaining.length);
      const to = remaining.splice(toIdx, 1)[0];
      connected.push(to);
      edges.push({ id: `re${edges.length}`, source: `r${from}`, target: `r${to}`, weight: Math.floor(Math.random() * 9) + 1 });
    }

    const extras = Math.floor(nodeCount * 0.6);
    for (let i = 0; i < extras; i++) {
      const a = Math.floor(Math.random() * nodeCount);
      const b = Math.floor(Math.random() * nodeCount);
      if (a !== b && !edges.some(e => (e.source === `r${a}` && e.target === `r${b}`) || (e.source === `r${b}` && e.target === `r${a}`))) {
        edges.push({ id: `re${edges.length}`, source: `r${a}`, target: `r${b}`, weight: Math.floor(Math.random() * 9) + 1 });
      }
    }

    setGraph({ nodes, edges });
    setStartNode("r0");
    setGoalNode(`r${nodeCount - 1}`);
    handleReset();
    toast({ title: "Random graph generated", description: `${nodeCount} nodes, ${edges.length} edges` });
  }, [handleReset, toast]);

  const handleExport = useCallback(() => {
    const blob = new Blob([JSON.stringify(graph, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "netpath-graph.json"; a.click();
    URL.revokeObjectURL(url);
  }, [graph]);

  const handleExportPNG = useCallback(() => {
    const dataUrl = canvasRef.current?.captureImage();
    if (dataUrl) {
      const a = document.createElement("a"); a.href = dataUrl; a.download = "netpath-graph.png"; a.click();
      toast({ title: "Canvas exported as PNG" });
    }
  }, [toast]);

  const handleImport = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target?.result as string) as GraphData;
        setGraph(data); setStartNode(null); setGoalNode(null); handleReset();
        toast({ title: "Graph imported successfully" });
      } catch {
        toast({ title: "Invalid graph file", variant: "destructive" });
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }, [handleReset, toast]);

  const { data: savedGraphs } = useListGraphs({ query: { queryKey: getListGraphsQueryKey() } });

  const saveGraphMutation = useSaveGraph({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListGraphsQueryKey() });
        setShowSaveModal(false); setSaveName("");
        toast({ title: "Graph saved" });
      },
      onError: () => toast({ title: "Failed to save graph", variant: "destructive" })
    }
  });

  const deleteGraphMutation = useDeleteGraph({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListGraphsQueryKey() });
        toast({ title: "Graph deleted" });
      }
    }
  });

  const handleSaveGraph = () => {
    if (!saveName.trim()) return;
    saveGraphMutation.mutate({ data: { graphName: saveName.trim(), graphData: graph as any } });
  };

  const handleLoadGraph = (graphData: GraphData) => {
    setGraph(graphData); setStartNode(null); setGoalNode(null); handleReset();
    toast({ title: "Graph loaded" });
  };

  const handleToggleCongestion = (edgeId: string) => {
    setGraph(prev => ({
      ...prev,
      edges: prev.edges.map(e => e.id === edgeId
        ? { ...e, weight: e.weight >= 15 ? Math.max(1, Math.round(e.weight / 4)) : 20 }
        : e
      )
    }));
  };

  const graphDensity = graph.nodes.length > 1
    ? (graph.edges.length / (graph.nodes.length * (graph.nodes.length - 1) / 2) * 100).toFixed(0)
    : "0";

  const avgEdgeWeight = graph.edges.length > 0
    ? (graph.edges.reduce((s, e) => s + e.weight, 0) / graph.edges.length).toFixed(1)
    : "-";

  return (
    <div className="flex flex-col h-screen w-full bg-background text-foreground overflow-hidden">
      <header className="h-14 border-b border-border flex items-center justify-between px-4 bg-card shrink-0 z-10 gap-2">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-6 h-6 bg-primary rounded flex items-center justify-center shadow-[0_0_10px_rgba(124,58,237,0.6)]">
            <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white">
              <circle cx="5" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/>
              <line x1="5" y1="5" x2="19" y2="5" stroke="white" strokeWidth="1.5"/><line x1="5" y1="5" x2="5" y2="19" stroke="white" strokeWidth="1.5"/>
              <line x1="19" y1="5" x2="19" y2="19" stroke="white" strokeWidth="1.5"/><line x1="5" y1="19" x2="19" y2="19" stroke="white" strokeWidth="1.5"/>
            </svg>
          </div>
          <h1 className="font-bold text-base tracking-tight hidden sm:block">NetPath<span className="text-primary"> AI</span></h1>
        </div>

        <div className="flex items-center gap-1.5 text-xs flex-wrap">
          <button onClick={handleExportPNG} title="Export canvas as PNG" className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 hover:border-primary/50 transition-colors">PNG</button>
          <button onClick={handleExport} className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 hover:border-primary/50 transition-colors">JSON</button>
          <label className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 hover:border-primary/50 transition-colors cursor-pointer">
            Import<input type="file" accept=".json" onChange={handleImport} className="hidden" />
          </label>
          <button onClick={() => setShowSaveModal(true)} className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 hover:border-primary/50 transition-colors">Save</button>
          <button onClick={() => setShowHelp(true)} className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 hover:border-primary/50 transition-colors">?</button>
          <span className="text-muted-foreground hidden md:block ml-1">{user?.name}</span>
          <button onClick={logout} className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 hover:border-destructive/50 transition-colors">Logout</button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar */}
        <aside className="w-60 border-r border-border bg-card/50 flex flex-col z-10 relative overflow-y-auto shrink-0">
          <div className="p-3 border-b border-border">
            <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Algorithm</h2>
            <select
              value={algorithm}
              onChange={e => { setAlgorithm(e.target.value); handleReset(); }}
              className="w-full bg-background border border-border rounded-md px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary mb-2"
            >
              {["Uninformed", "Informed", "Bidirectional", "Local Search", "Metaheuristic", "Adversarial"].map(cat => (
                <optgroup key={cat} label={cat}>
                  {ALGORITHMS.filter(a => a.category === cat).map(a => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>

            {showAlgoDesc && (
              <div className="text-[10px] text-muted-foreground bg-primary/5 border border-primary/10 rounded-md p-2 mb-2 leading-relaxed">
                {ALGO_DESCRIPTIONS[algorithm]}
              </div>
            )}
            <button onClick={() => setShowAlgoDesc(p => !p)} className="text-[10px] text-muted-foreground hover:text-foreground transition-colors w-full text-left">
              {showAlgoDesc ? "▲ Hide description" : "▼ Show description"}
            </button>

            {currentAlgo.params.length > 0 && (
              <div className="space-y-2.5 mt-3">
                {currentAlgo.params.map(param => (
                  <div key={param.name}>
                    <div className="flex justify-between text-[10px] text-muted-foreground mb-1">
                      <label>{param.label}</label>
                      <span className="font-mono text-primary">{(params as Record<string, number>)[param.name] ?? param.default}</span>
                    </div>
                    <input
                      type="range" min={param.min} max={param.max} step={param.step}
                      value={(params as Record<string, number>)[param.name] ?? param.default}
                      onChange={e => setParams(prev => ({ ...prev, [param.name]: parseFloat(e.target.value) }))}
                      className="w-full accent-primary"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-1.5 mt-3">
              <button onClick={handleRun} className="w-full bg-primary text-primary-foreground py-2 rounded-md text-xs font-semibold shadow-[0_0_12px_rgba(124,58,237,0.3)] hover:shadow-[0_0_20px_rgba(124,58,237,0.5)] transition-all">
                ▶ Run Algorithm
              </button>
              <button onClick={handleReset} className="w-full bg-secondary text-secondary-foreground py-1.5 rounded-md text-xs font-medium hover:bg-secondary/80 transition-all">
                Reset Visualization
              </button>
            </div>
          </div>

          <div className="p-3 border-b border-border">
            <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Graph Editor</h2>
            <div className="grid grid-cols-2 gap-1 mb-2">
              {(["edit", "addNode", "addEdge", "setStart", "setGoal"] as const).map(m => (
                <ModeButton key={m} current={mode} type={m} onClick={() => setMode(m)}
                  label={m === "edit" ? "✦ Edit" : m === "addNode" ? "+ Node" : m === "addEdge" ? "∿ Edge" : m === "setStart" ? "◉ Start" : "◎ Goal"}
                  kbd={m === "edit" ? "Esc" : m === "addNode" ? "N" : m === "addEdge" ? "E" : m === "setStart" ? "S" : "G"}
                />
              ))}
            </div>
            <div className="flex flex-col gap-1">
              <button onClick={loadPreset} className="w-full bg-secondary/50 text-secondary-foreground py-1.5 text-[10px] rounded-md hover:bg-secondary/80 transition-all">
                Load Preset Graph
              </button>
              <button onClick={generateRandomGraph} className="w-full bg-secondary/50 text-secondary-foreground py-1.5 text-[10px] rounded-md hover:bg-secondary/80 transition-all">
                Generate Random Graph
              </button>
              <button
                onClick={() => { setGraph({ nodes: [], edges: [] }); setStartNode(null); setGoalNode(null); handleReset(); }}
                className="w-full border border-destructive/30 text-destructive/80 py-1.5 text-[10px] rounded-md hover:bg-destructive/10 transition-all"
              >
                Clear Graph
              </button>
            </div>
          </div>

          <div className="p-3 flex-1">
            <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Saved Graphs</h2>
            {savedGraphs && savedGraphs.length > 0 ? (
              <div className="space-y-1.5">
                {savedGraphs.map((g: any) => (
                  <div key={g.id} className="flex items-center gap-1.5 group">
                    <button
                      onClick={() => handleLoadGraph(g.graphData as GraphData)}
                      className="flex-1 text-left text-[10px] px-2 py-1.5 rounded border border-border hover:border-primary/40 hover:bg-primary/5 transition-all truncate text-muted-foreground hover:text-foreground"
                    >
                      {g.graphName}
                    </button>
                    <button
                      onClick={() => deleteGraphMutation.mutate({ id: g.id })}
                      className="text-[10px] text-destructive/40 hover:text-destructive opacity-0 group-hover:opacity-100 transition-all px-1"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[10px] text-muted-foreground">No saved graphs yet. Build one and click Save.</p>
            )}
          </div>
        </aside>

        <main className="flex-1 relative bg-black overflow-hidden">
          <GraphCanvas
            ref={canvasRef}
            graph={graph}
            setGraph={setGraph}
            mode={mode}
            setMode={setMode}
            startNode={startNode}
            goalNode={goalNode}
            setStartNode={setStartNode}
            setGoalNode={setGoalNode}
            searchResult={searchResult}
            historyIndex={historyIndex}
            onToggleCongestion={handleToggleCongestion}
          />
        </main>

        {/* Right Sidebar */}
        <aside className="w-64 border-l border-border bg-card/50 flex flex-col z-10 relative overflow-y-auto shrink-0">
          <div className="p-3 border-b border-border">
            <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Results</h2>
            <div className="space-y-1.5 text-xs">
              <MetricRow label="Status" value={searchResult ? (searchResult.found ? "✓ Path Found" : "✗ No Path") : "Ready"}
                valueClass={searchResult ? (searchResult.found ? "text-green-400" : "text-red-400") : "text-muted-foreground"} />
              <MetricRow label="Algorithm" value={searchResult?.algorithmName ?? "—"} />
              <MetricRow label="Path Cost" value={searchResult ? searchResult.cost.toFixed(2) : "—"} highlight />
              <MetricRow label="Path Length" value={searchResult?.found ? String(searchResult.path.length) + " nodes" : "—"} />
              <MetricRow label="Nodes Expanded" value={searchResult ? String(searchResult.nodesExpanded) : "—"} highlight />
              <MetricRow label="Runtime" value={searchResult ? `${searchResult.elapsedMs.toFixed(2)}ms` : "—"} highlight />
              {searchResult?.found && (
                <div className="pt-1">
                  <span className="text-[10px] text-muted-foreground">Path</span>
                  <p className="font-mono text-[10px] text-primary mt-1 break-all leading-5">{searchResult.path.join(" → ")}</p>
                </div>
              )}
            </div>
          </div>

          <div className="p-3 border-b border-border">
            <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Playback</h2>
            <div className="flex items-center gap-1 mb-2">
              <button disabled={!searchResult} onClick={() => setHistoryIndex(0)} className="p-1.5 rounded bg-secondary text-[10px] disabled:opacity-30 hover:bg-secondary/80">⏮</button>
              <button disabled={!searchResult} onClick={() => setHistoryIndex(i => Math.max(0, i - 1))} className="p-1.5 rounded bg-secondary text-[10px] disabled:opacity-30 hover:bg-secondary/80">◀</button>
              <button
                disabled={!searchResult}
                onClick={() => setIsPlaying(p => !p)}
                className="flex-1 py-1.5 rounded bg-primary text-white text-[10px] font-medium disabled:opacity-30 hover:bg-primary/90"
              >
                {isPlaying ? "⏸ Pause" : "▶ Play"}
              </button>
              <button disabled={!searchResult} onClick={() => searchResult && setHistoryIndex(i => Math.min(searchResult.history.length - 1, i + 1))} className="p-1.5 rounded bg-secondary text-[10px] disabled:opacity-30 hover:bg-secondary/80">▶</button>
              <button disabled={!searchResult} onClick={() => searchResult && setHistoryIndex(searchResult.history.length - 1)} className="p-1.5 rounded bg-secondary text-[10px] disabled:opacity-30 hover:bg-secondary/80">⏭</button>
            </div>
            <div className="space-y-2">
              <div>
                <div className="flex justify-between text-[10px] text-muted-foreground mb-1">
                  <span>Step</span>
                  <span className="font-mono">{historyIndex >= 0 ? historyIndex + 1 : 0} / {searchResult?.history.length ?? 0}</span>
                </div>
                <input type="range" min={-1} max={searchResult ? searchResult.history.length - 1 : -1}
                  value={historyIndex} onChange={e => { setHistoryIndex(parseInt(e.target.value)); setIsPlaying(false); }}
                  disabled={!searchResult} className="w-full accent-primary" />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-muted-foreground mb-1">
                  <span>Speed</span>
                  <span className="font-mono">{playbackSpeed.toFixed(1)}×</span>
                </div>
                <input type="range" min={0.1} max={5} step={0.1} value={playbackSpeed}
                  onChange={e => setPlaybackSpeed(parseFloat(e.target.value))} className="w-full accent-primary" />
              </div>
            </div>
          </div>

          <div className="p-3 border-b border-border">
            <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Legend</h2>
            <div className="space-y-1 text-xs">
              <LegendItem color="#22c55e" label="Start Node" />
              <LegendItem color="#ef4444" label="Goal Node" />
              <LegendItem color="#60a5fa" label="Edge Start (addEdge)" />
              <LegendItem color="#eab308" label="Frontier" />
              <LegendItem color="#a855f7" label="Visited / Expanded" />
              <LegendItem color="#ffffff" label="Currently Expanding" />
              <LegendItem color="#06b6d4" label="Final Path" />
              <LegendItem color="#f97316" label="Congested Edge (≥15)" />
            </div>
          </div>

          <div className="p-3">
            <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Graph Stats</h2>
            <div className="space-y-1 text-[10px] text-muted-foreground">
              <div className="flex justify-between"><span>Nodes</span><span className="font-mono text-foreground">{graph.nodes.length}</span></div>
              <div className="flex justify-between"><span>Edges</span><span className="font-mono text-foreground">{graph.edges.length}</span></div>
              <div className="flex justify-between"><span>Density</span><span className="font-mono text-foreground">{graphDensity}%</span></div>
              <div className="flex justify-between"><span>Avg Weight</span><span className="font-mono text-foreground">{avgEdgeWeight}</span></div>
              <div className="flex justify-between"><span>Start</span><span className="font-mono text-green-400">{startNode ?? "—"}</span></div>
              <div className="flex justify-between"><span>Goal</span><span className="font-mono text-red-400">{goalNode ?? "—"}</span></div>
              <div className="flex justify-between"><span>Congested</span><span className="font-mono text-orange-400">{graph.edges.filter(e => e.weight >= 15).length}</span></div>
            </div>
          </div>
        </aside>
      </div>

      {showSaveModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="bg-card border border-border rounded-xl p-6 w-80 shadow-xl">
            <h3 className="font-semibold mb-4 text-sm">Save Graph</h3>
            <input
              type="text" value={saveName} onChange={e => setSaveName(e.target.value)}
              placeholder="Graph name..."
              className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-1 focus:ring-primary"
              autoFocus
              onKeyDown={e => { if (e.key === "Enter") handleSaveGraph(); if (e.key === "Escape") setShowSaveModal(false); }}
            />
            <div className="flex gap-2">
              <button onClick={() => setShowSaveModal(false)} className="flex-1 py-2 rounded-md border border-border text-sm hover:bg-secondary/50">Cancel</button>
              <button onClick={handleSaveGraph} disabled={!saveName.trim() || saveGraphMutation.isPending}
                className="flex-1 py-2 rounded-md bg-primary text-white text-sm disabled:opacity-50">
                {saveGraphMutation.isPending ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showHelp && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowHelp(false)}>
          <div className="bg-card border border-border rounded-xl p-6 w-full max-w-md shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-sm">Keyboard Shortcuts & Controls</h3>
              <button onClick={() => setShowHelp(false)} className="text-muted-foreground hover:text-foreground text-lg">×</button>
            </div>
            <div className="space-y-3 text-xs">
              <Section title="Modes">
                <KbdRow kbd="N" label="Add Node mode" />
                <KbdRow kbd="E" label="Add Edge mode" />
                <KbdRow kbd="S" label="Set Start mode" />
                <KbdRow kbd="G" label="Set Goal mode" />
                <KbdRow kbd="Esc" label="Back to Edit / cancel" />
              </Section>
              <Section title="Canvas Navigation">
                <KbdRow kbd="Scroll" label="Zoom in / out" />
                <KbdRow kbd="Drag" label="Pan canvas" />
              </Section>
              <Section title="Editing">
                <KbdRow kbd="Left-click" label="Add node / select / connect" />
                <KbdRow kbd="Right-click node" label="Delete node (Edit mode)" />
                <KbdRow kbd="Right-click edge" label="Toggle congestion / delete" />
                <KbdRow kbd="Del / Bksp" label="Delete hovered node or edge" />
                <KbdRow kbd="Drag node" label="Move node (Edit mode)" />
              </Section>
              <Section title="Congestion">
                <p className="text-muted-foreground">Right-click an edge to toggle congestion. Edges with weight ≥ 15 are considered congested and displayed in orange.</p>
              </Section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ModeButton({ current, type, label, kbd, onClick }: { current: string; type: string; label: string; kbd: string; onClick: () => void }) {
  const active = current === type;
  return (
    <button
      onClick={onClick}
      title={`${label} [${kbd}]`}
      className={`py-1.5 px-2 text-[10px] font-medium rounded-md transition-all border flex items-center justify-between gap-1 ${active ? "bg-primary/20 border-primary text-primary" : "bg-transparent border-border text-muted-foreground hover:border-muted-foreground hover:text-foreground"}`}
    >
      <span>{label}</span>
      <kbd className="font-mono text-[9px] opacity-50 bg-black/20 px-1 rounded">{kbd}</kbd>
    </button>
  );
}

function MetricRow({ label, value, highlight, valueClass }: { label: string; value: string; highlight?: boolean; valueClass?: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-muted-foreground text-[10px]">{label}</span>
      <span className={`font-mono text-[10px] ${valueClass ?? (highlight ? "text-primary" : "text-foreground")}`}>{value}</span>
    </div>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color, boxShadow: `0 0 5px ${color}` }} />
      <span className="text-[10px] text-muted-foreground">{label}</span>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">{title}</div>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function KbdRow({ kbd, label }: { kbd: string; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <kbd className="font-mono text-[10px] bg-secondary border border-border px-1.5 py-0.5 rounded shrink-0 min-w-12 text-center">{kbd}</kbd>
      <span className="text-muted-foreground">{label}</span>
    </div>
  );
}
