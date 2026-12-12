import { useState, useEffect, useCallback, useRef } from "react";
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
  bfs: "Explores all neighbors at the current depth before going deeper. Guarantees shortest path by hop count.",
  dfs: "Explores as deep as possible before backtracking. Not guaranteed optimal.",
  iddfs: "Iterative deepening DFS: BFS completeness with DFS memory efficiency.",
  ucs: "Expands the lowest-cost frontier node (Dijkstra's). Guarantees optimal cost path.",
  astar: "Uses admissible heuristic guiding search to goal. Optimal and complete.",
  "astar-inadmissible": "A* with inflated heuristic (2×). Faster but may be suboptimal.",
  "weighted-astar": "A* with heuristic weighted by w. Higher w = faster, less optimal.",
  "greedy-best-first": "Always expands node closest to goal. Fast but not optimal.",
  beam: "Keeps only k most promising nodes. Memory-efficient but incomplete.",
  biucs: "UCS from both ends simultaneously. Efficient for large graphs.",
  "hill-climbing": "Penalizes congested edges and finds a load-balanced path.",
  "simulated-annealing": "Stochastic optimization using temperature annealing.",
  genetic: "Evolves paths using selection, crossover, and mutation.",
  minimax: "Adversarial game with alpha-beta pruning: AI decongests, adversary congests.",
};

const MODE_LABELS: Record<string, { icon: string; label: string; color: string }> = {
  edit:     { icon: "✦", label: "Edit",       color: "bg-zinc-600" },
  addNode:  { icon: "+", label: "Add Node",   color: "bg-indigo-600" },
  addEdge:  { icon: "∿", label: "Add Edge",   color: "bg-violet-600" },
  setStart: { icon: "◉", label: "Set Start",  color: "bg-green-600" },
  setGoal:  { icon: "◎", label: "Set Goal",   color: "bg-red-600" },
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

  // Mobile state
  const [mobileTab, setMobileTab] = useState<"edit" | "algo" | "results">("edit");
  const [mobilePanelOpen, setMobilePanelOpen] = useState(true);

  const currentAlgo = ALGORITHMS.find(a => a.id === algorithm) ?? ALGORITHMS[0];

  useEffect(() => {
    const defaults: AlgorithmParams = {};
    for (const p of currentAlgo.params) (defaults as Record<string, number>)[p.name] = p.default;
    setParams(defaults);
  }, [algorithm]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isPlaying && searchResult && historyIndex < searchResult.history.length - 1) {
      interval = setInterval(() => setHistoryIndex(prev => prev + 1), 700 / playbackSpeed);
    } else if (isPlaying) setIsPlaying(false);
    return () => clearInterval(interval);
  }, [isPlaying, historyIndex, searchResult, playbackSpeed]);

  const handleReset = useCallback(() => { setSearchResult(null); setHistoryIndex(-1); setIsPlaying(false); }, []);

  const handleRun = useCallback(() => {
    if (!startNode || !goalNode) {
      toast({ title: "Set start and goal nodes first", variant: "destructive" }); return;
    }
    if (graph.nodes.length < 2) {
      toast({ title: "Graph needs at least 2 nodes", variant: "destructive" }); return;
    }
    const result = runAlgorithm(algorithm, graph, startNode, goalNode, params);
    setSearchResult(result); setHistoryIndex(0); setIsPlaying(true);
    if (result.found) {
      toast({ title: `Path found — cost ${result.cost.toFixed(1)}`, description: `${result.nodesExpanded} nodes expanded` });
      setMobileTab("results"); setMobilePanelOpen(true);
    } else {
      toast({ title: "No path found", variant: "destructive" });
    }
  }, [algorithm, graph, startNode, goalNode, params, toast]);

  const loadPreset = useCallback(() => {
    setGraph({
      nodes: [
        { id: "A", label: "A", x: 120, y: 100 }, { id: "B", label: "B", x: 280, y: 75 },
        { id: "C", label: "C", x: 440, y: 110 }, { id: "D", label: "D", x: 190, y: 210 },
        { id: "E", label: "E", x: 350, y: 205 }, { id: "F", label: "F", x: 500, y: 200 },
        { id: "G", label: "G", x: 160, y: 330 }, { id: "H", label: "H", x: 320, y: 315 },
        { id: "I", label: "I", x: 460, y: 305 }, { id: "J", label: "J", x: 590, y: 210 },
      ],
      edges: [
        { id: "e1", source: "A", target: "B", weight: 4 }, { id: "e2", source: "A", target: "D", weight: 3 },
        { id: "e3", source: "B", target: "C", weight: 6 }, { id: "e4", source: "B", target: "E", weight: 5 },
        { id: "e5", source: "C", target: "F", weight: 3 }, { id: "e6", source: "D", target: "E", weight: 4 },
        { id: "e7", source: "D", target: "G", weight: 5 }, { id: "e8", source: "E", target: "H", weight: 3 },
        { id: "e9", source: "E", target: "F", weight: 2 }, { id: "e10", source: "F", target: "I", weight: 4 },
        { id: "e11", source: "F", target: "J", weight: 7 }, { id: "e12", source: "G", target: "H", weight: 6 },
        { id: "e13", source: "H", target: "I", weight: 2 }, { id: "e14", source: "I", target: "J", weight: 3 },
      ]
    });
    setStartNode("A"); setGoalNode("J"); handleReset();
    toast({ title: "Preset loaded", description: "A → J" });
  }, [handleReset, toast]);

  const generateRandomGraph = useCallback(() => {
    const nodeCount = Math.floor(Math.random() * 5) + 6;
    const labels = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const nodes: GraphNode[] = Array.from({ length: nodeCount }, (_, i) => {
      const angle = (2 * Math.PI * i) / nodeCount;
      return { id: `r${i}`, label: labels[i], x: 400 + Math.cos(angle) * 170 + (Math.random() - 0.5) * 80, y: 250 + Math.sin(angle) * 170 + (Math.random() - 0.5) * 80 };
    });
    const edges: GraphEdge[] = [];
    const connected = [0], remaining = Array.from({ length: nodeCount - 1 }, (_, i) => i + 1);
    while (remaining.length > 0) {
      const from = connected[Math.floor(Math.random() * connected.length)];
      const to = remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0];
      connected.push(to);
      edges.push({ id: `re${edges.length}`, source: `r${from}`, target: `r${to}`, weight: Math.floor(Math.random() * 9) + 1 });
    }
    for (let i = 0; i < Math.floor(nodeCount * 0.6); i++) {
      const a = Math.floor(Math.random() * nodeCount), b = Math.floor(Math.random() * nodeCount);
      if (a !== b && !edges.some(e => (e.source === `r${a}` && e.target === `r${b}`) || (e.source === `r${b}` && e.target === `r${a}`)))
        edges.push({ id: `re${edges.length}`, source: `r${a}`, target: `r${b}`, weight: Math.floor(Math.random() * 9) + 1 });
    }
    setGraph({ nodes, edges }); setStartNode("r0"); setGoalNode(`r${nodeCount - 1}`); handleReset();
    toast({ title: "Random graph generated", description: `${nodeCount} nodes, ${edges.length} edges` });
  }, [handleReset, toast]);

  const handleExport = useCallback(() => {
    const blob = new Blob([JSON.stringify(graph, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "netpath-graph.json"; a.click();
    URL.revokeObjectURL(url);
  }, [graph]);

  const handleExportPNG = useCallback(() => {
    const url = canvasRef.current?.captureImage();
    if (url) { const a = document.createElement("a"); a.href = url; a.download = "netpath-graph.png"; a.click(); toast({ title: "Exported PNG" }); }
  }, [toast]);

  const handleImport = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try { const data = JSON.parse(ev.target?.result as string) as GraphData; setGraph(data); setStartNode(null); setGoalNode(null); handleReset(); toast({ title: "Graph imported" }); }
      catch { toast({ title: "Invalid file", variant: "destructive" }); }
    };
    reader.readAsText(file); e.target.value = "";
  }, [handleReset, toast]);

  const { data: savedGraphs } = useListGraphs({ query: { queryKey: getListGraphsQueryKey() } });
  const saveGraphMutation = useSaveGraph({ mutation: { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListGraphsQueryKey() }); setShowSaveModal(false); setSaveName(""); toast({ title: "Saved" }); }, onError: () => toast({ title: "Save failed", variant: "destructive" }) } });
  const deleteGraphMutation = useDeleteGraph({ mutation: { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListGraphsQueryKey() }); toast({ title: "Deleted" }); } } });

  const handleToggleCongestion = (edgeId: string) => {
    setGraph(prev => ({ ...prev, edges: prev.edges.map(e => e.id === edgeId ? { ...e, weight: e.weight >= 15 ? Math.max(1, Math.round(e.weight / 4)) : 20 } : e) }));
  };

  const graphDensity = graph.nodes.length > 1 ? (graph.edges.length / (graph.nodes.length * (graph.nodes.length - 1) / 2) * 100).toFixed(0) : "0";
  const avgEdgeWeight = graph.edges.length > 0 ? (graph.edges.reduce((s, e) => s + e.weight, 0) / graph.edges.length).toFixed(1) : "—";

  const canvasEl = (
    <GraphCanvas
      ref={canvasRef}
      graph={graph} setGraph={setGraph}
      mode={mode} setMode={setMode}
      startNode={startNode} goalNode={goalNode}
      setStartNode={setStartNode} setGoalNode={setGoalNode}
      searchResult={searchResult} historyIndex={historyIndex}
      onToggleCongestion={handleToggleCongestion}
    />
  );

  return (
    <>
      {/* ─── DESKTOP LAYOUT (md+) ─── */}
      <div className="hidden md:flex flex-col h-screen w-full bg-background text-foreground overflow-hidden">
        <header className="h-14 border-b border-border flex items-center justify-between px-4 bg-card shrink-0 z-10 gap-2">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-6 h-6 bg-primary rounded flex items-center justify-center shadow-[0_0_10px_rgba(124,58,237,0.6)]">
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white">
                <circle cx="5" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/>
                <line x1="5" y1="5" x2="19" y2="5" stroke="white" strokeWidth="1.5"/><line x1="5" y1="5" x2="5" y2="19" stroke="white" strokeWidth="1.5"/>
                <line x1="19" y1="5" x2="19" y2="19" stroke="white" strokeWidth="1.5"/><line x1="5" y1="19" x2="19" y2="19" stroke="white" strokeWidth="1.5"/>
              </svg>
            </div>
            <h1 className="font-bold text-base tracking-tight">NetPath<span className="text-primary"> AI</span></h1>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <button onClick={handleExportPNG} className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 hover:border-primary/50 transition-colors">PNG</button>
            <button onClick={handleExport} className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 hover:border-primary/50 transition-colors">JSON</button>
            <label className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 hover:border-primary/50 transition-colors cursor-pointer">
              Import<input type="file" accept=".json" onChange={handleImport} className="hidden" />
            </label>
            <button onClick={() => setShowSaveModal(true)} className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 hover:border-primary/50 transition-colors">Save</button>
            <button onClick={() => setShowHelp(true)} className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 transition-colors">?</button>
            <span className="text-muted-foreground hidden lg:block ml-1">{user?.name}</span>
            <button onClick={logout} className="text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1 hover:border-destructive/50 transition-colors">Logout</button>
          </div>
        </header>

        <div className="flex flex-1 overflow-hidden">
          <aside className="w-60 border-r border-border bg-card/50 flex flex-col z-10 overflow-y-auto shrink-0">
            <div className="p-3 border-b border-border">
              <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Algorithm</h2>
              <select value={algorithm} onChange={e => { setAlgorithm(e.target.value); handleReset(); }} className="w-full bg-background border border-border rounded-md px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary mb-2">
                {["Uninformed", "Informed", "Bidirectional", "Local Search", "Metaheuristic", "Adversarial"].map(cat => (
                  <optgroup key={cat} label={cat}>{ALGORITHMS.filter(a => a.category === cat).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>
                ))}
              </select>
              {showAlgoDesc && <div className="text-[10px] text-muted-foreground bg-primary/5 border border-primary/10 rounded-md p-2 mb-2 leading-relaxed">{ALGO_DESCRIPTIONS[algorithm]}</div>}
              <button onClick={() => setShowAlgoDesc(p => !p)} className="text-[10px] text-muted-foreground hover:text-foreground w-full text-left">{showAlgoDesc ? "▲ Hide" : "▼ Description"}</button>
              {currentAlgo.params.length > 0 && (
                <div className="space-y-2.5 mt-3">
                  {currentAlgo.params.map(param => (
                    <div key={param.name}>
                      <div className="flex justify-between text-[10px] text-muted-foreground mb-1"><label>{param.label}</label><span className="font-mono text-primary">{(params as Record<string, number>)[param.name] ?? param.default}</span></div>
                      <input type="range" min={param.min} max={param.max} step={param.step} value={(params as Record<string, number>)[param.name] ?? param.default}
                        onChange={e => setParams(prev => ({ ...prev, [param.name]: parseFloat(e.target.value) }))} className="w-full accent-primary" />
                    </div>
                  ))}
                </div>
              )}
              <div className="flex flex-col gap-1.5 mt-3">
                <button onClick={handleRun} className="w-full bg-primary text-primary-foreground py-2 rounded-md text-xs font-semibold shadow-[0_0_12px_rgba(124,58,237,0.3)] hover:shadow-[0_0_20px_rgba(124,58,237,0.5)] transition-all">▶ Run Algorithm</button>
                <button onClick={handleReset} className="w-full bg-secondary text-secondary-foreground py-1.5 rounded-md text-xs hover:bg-secondary/80 transition-all">Reset</button>
              </div>
            </div>
            <div className="p-3 border-b border-border">
              <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Graph Editor</h2>
              <div className="grid grid-cols-2 gap-1 mb-2">
                {(["edit", "addNode", "addEdge", "setStart", "setGoal"] as const).map(m => (
                  <ModeButton key={m} current={mode} type={m} onClick={() => setMode(m)}
                    label={m === "edit" ? "✦ Edit" : m === "addNode" ? "+ Node" : m === "addEdge" ? "∿ Edge" : m === "setStart" ? "◉ Start" : "◎ Goal"}
                    kbd={m === "edit" ? "Esc" : m === "addNode" ? "N" : m === "addEdge" ? "E" : m === "setStart" ? "S" : "G"} />
                ))}
              </div>
              <div className="flex flex-col gap-1">
                <button onClick={loadPreset} className="w-full bg-secondary/50 text-secondary-foreground py-1.5 text-[10px] rounded-md hover:bg-secondary/80">Load Preset</button>
                <button onClick={generateRandomGraph} className="w-full bg-secondary/50 text-secondary-foreground py-1.5 text-[10px] rounded-md hover:bg-secondary/80">Random Graph</button>
                <button onClick={() => { setGraph({ nodes: [], edges: [] }); setStartNode(null); setGoalNode(null); handleReset(); }} className="w-full border border-destructive/30 text-destructive/80 py-1.5 text-[10px] rounded-md hover:bg-destructive/10">Clear</button>
              </div>
            </div>
            <div className="p-3 flex-1">
              <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Saved Graphs</h2>
              {savedGraphs && savedGraphs.length > 0 ? (
                <div className="space-y-1.5">
                  {savedGraphs.map((g: any) => (
                    <div key={g.id} className="flex items-center gap-1.5 group">
                      <button onClick={() => { setGraph(g.graphData as GraphData); setStartNode(null); setGoalNode(null); handleReset(); toast({ title: "Loaded" }); }} className="flex-1 text-left text-[10px] px-2 py-1.5 rounded border border-border hover:border-primary/40 hover:bg-primary/5 truncate text-muted-foreground hover:text-foreground">{g.graphName}</button>
                      <button onClick={() => deleteGraphMutation.mutate({ id: g.id })} className="text-[10px] text-destructive/40 hover:text-destructive opacity-0 group-hover:opacity-100 px-1">×</button>
                    </div>
                  ))}
                </div>
              ) : <p className="text-[10px] text-muted-foreground">No saved graphs yet.</p>}
            </div>
          </aside>

          <main className="flex-1 relative bg-black overflow-hidden">{canvasEl}</main>

          <aside className="w-64 border-l border-border bg-card/50 flex flex-col z-10 overflow-y-auto shrink-0">
            <DesktopResults searchResult={searchResult} historyIndex={historyIndex} setHistoryIndex={setHistoryIndex} isPlaying={isPlaying} setIsPlaying={setIsPlaying} playbackSpeed={playbackSpeed} setPlaybackSpeed={setPlaybackSpeed} graph={graph} startNode={startNode} goalNode={goalNode} graphDensity={graphDensity} avgEdgeWeight={avgEdgeWeight} />
          </aside>
        </div>
      </div>
      {/* ─── MOBILE LAYOUT (< md) ─── */}
      <div className="flex md:hidden flex-col h-screen w-full bg-black text-white overflow-hidden">
        {/* Mobile Header */}
        <header className="h-12 shrink-0 flex items-center justify-between px-4 bg-black/80 border-b border-white/10 z-20">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 bg-primary rounded flex items-center justify-center shadow-[0_0_8px_rgba(124,58,237,0.8)]">
              <svg viewBox="0 0 24 24" className="w-3 h-3 fill-white">
                <circle cx="5" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/>
                <line x1="5" y1="5" x2="19" y2="5" stroke="white" strokeWidth="1.5"/><line x1="5" y1="5" x2="5" y2="19" stroke="white" strokeWidth="1.5"/>
                <line x1="19" y1="5" x2="19" y2="19" stroke="white" strokeWidth="1.5"/><line x1="5" y1="19" x2="19" y2="19" stroke="white" strokeWidth="1.5"/>
              </svg>
            </div>
            <span className="font-bold text-sm">NetPath<span className="text-primary"> AI</span></span>
          </div>
          <div className="flex items-center gap-2">
            {/* Current mode pill */}
            <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full text-white ${MODE_LABELS[mode].color}`}>
              {MODE_LABELS[mode].icon} {MODE_LABELS[mode].label}
            </span>
            <button onClick={logout} className="text-white/40 hover:text-white/70 text-xs">Exit</button>
          </div>
        </header>

        {/* Canvas fills all remaining space */}
        <main className="flex-1 relative overflow-hidden min-h-0">
          {canvasEl}
          {/* Run button: always visible over the canvas */}
          <button
            onClick={handleRun}
            className="absolute right-3 top-3 z-30 h-11 px-4 rounded-full bg-primary shadow-[0_0_25px_rgba(124,58,237,0.7)] flex items-center gap-1.5 text-white text-sm font-semibold active:scale-95 transition-transform"
            style={{ WebkitTapHighlightColor: "transparent" }}
          ><span className="text-base leading-none">▶</span> Run</button>
        </main>

        {/* Mobile Bottom Panel */}
        <div className="shrink-0 z-20 bg-black/95 border-t border-white/10 backdrop-blur-xl">
          {/* Tab Bar */}
          <div className="flex h-12 border-b border-white/10">
            {([["edit", "✏️ Edit"], ["algo", "⚙️ Algo"], ["results", "📊 Results"]] as const).map(([tab, label]) => (
              <button key={tab} onClick={() => { if (mobileTab === tab) setMobilePanelOpen(p => !p); else { setMobileTab(tab); setMobilePanelOpen(true); } }}
                className={`flex-1 text-xs font-medium transition-colors ${mobileTab === tab && mobilePanelOpen ? "text-primary border-t-2 border-primary -mt-px" : "text-white/50 hover:text-white/80"}`}>
                {label}
              </button>
            ))}
          </div>

          {/* Panel Content */}
          {mobilePanelOpen && (
            <div className="overflow-y-auto" style={{ maxHeight: "42vh" }}>
              {mobileTab === "edit" && (
                <div className="p-3 space-y-3">
                  {/* Mode buttons — large tap targets */}
                  <div className="grid grid-cols-5 gap-1.5">
                    {(["edit", "addNode", "addEdge", "setStart", "setGoal"] as const).map(m => (
                      <button key={m} onClick={() => setMode(m)}
                        className={`py-3 rounded-xl text-xs font-semibold transition-all flex flex-col items-center gap-0.5 ${mode === m ? `${MODE_LABELS[m].color} text-white shadow-lg` : "bg-white/8 text-white/60 hover:bg-white/15"}`}
                        style={{ WebkitTapHighlightColor: "transparent" }}>
                        <span className="text-base leading-none">{MODE_LABELS[m].icon}</span>
                        <span className="text-[9px] leading-none">{m === "addNode" ? "Node" : m === "addEdge" ? "Edge" : m === "setStart" ? "Start" : m === "setGoal" ? "Goal" : "Edit"}</span>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button onClick={loadPreset} className="bg-white/8 text-white/70 py-2.5 text-xs rounded-xl hover:bg-white/15 active:scale-95 transition-all">📐 Preset</button>
                    <button onClick={generateRandomGraph} className="bg-white/8 text-white/70 py-2.5 text-xs rounded-xl hover:bg-white/15 active:scale-95 transition-all">🎲 Random</button>
                    <button onClick={() => setShowSaveModal(true)} className="bg-white/8 text-white/70 py-2.5 text-xs rounded-xl hover:bg-white/15 active:scale-95 transition-all">💾 Save</button>
                    <button onClick={() => { setGraph({ nodes: [], edges: [] }); setStartNode(null); setGoalNode(null); handleReset(); }} className="bg-red-900/40 text-red-300 py-2.5 text-xs rounded-xl hover:bg-red-900/60 active:scale-95 transition-all">🗑 Clear</button>
                  </div>

                  <div className="text-[10px] text-white/30 leading-relaxed bg-white/4 rounded-xl p-2.5">
                    <strong className="text-white/50">Tips:</strong> Tap to add nodes/edges. Pinch to zoom. Drag to pan. Tap & hold edge midpoint to toggle congestion.
                  </div>

                  {/* Saved graphs */}
                  {savedGraphs && savedGraphs.length > 0 && (
                    <div>
                      <div className="text-[10px] text-white/40 uppercase tracking-wider mb-1.5">Saved Graphs</div>
                      <div className="space-y-1">
                        {savedGraphs.map((g: any) => (
                          <div key={g.id} className="flex items-center gap-1.5">
                            <button onClick={() => { setGraph(g.graphData as GraphData); setStartNode(null); setGoalNode(null); handleReset(); toast({ title: "Loaded" }); }} className="flex-1 text-left text-xs px-3 py-2 rounded-lg bg-white/6 text-white/70 hover:bg-white/12 truncate">{g.graphName}</button>
                            <button onClick={() => deleteGraphMutation.mutate({ id: g.id })} className="w-7 h-7 flex items-center justify-center rounded-lg bg-red-900/30 text-red-400 text-sm">×</button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {mobileTab === "algo" && (
                <div className="p-3 space-y-3">
                  <select value={algorithm} onChange={e => { setAlgorithm(e.target.value); handleReset(); }}
                    className="w-full bg-white/8 border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-primary">
                    {["Uninformed", "Informed", "Bidirectional", "Local Search", "Metaheuristic", "Adversarial"].map(cat => (
                      <optgroup key={cat} label={cat}>{ALGORITHMS.filter(a => a.category === cat).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>
                    ))}
                  </select>

                  <div className="text-xs text-white/50 bg-primary/8 border border-primary/15 rounded-xl p-3 leading-relaxed">{ALGO_DESCRIPTIONS[algorithm]}</div>

                  {currentAlgo.params.length > 0 && (
                    <div className="space-y-3">
                      {currentAlgo.params.map(param => (
                        <div key={param.name}>
                          <div className="flex justify-between text-xs text-white/60 mb-1.5">
                            <label>{param.label}</label>
                            <span className="font-mono text-primary">{(params as Record<string, number>)[param.name] ?? param.default}</span>
                          </div>
                          <input type="range" min={param.min} max={param.max} step={param.step}
                            value={(params as Record<string, number>)[param.name] ?? param.default}
                            onChange={e => setParams(prev => ({ ...prev, [param.name]: parseFloat(e.target.value) }))}
                            className="w-full accent-primary h-1.5" />
                        </div>
                      ))}
                    </div>
                  )}

                  <button onClick={handleRun} className="w-full bg-primary text-white py-3 rounded-xl text-sm font-semibold shadow-[0_0_15px_rgba(124,58,237,0.5)] hover:brightness-110 active:scale-98 transition-all">▶ Run Algorithm</button>
                  <button onClick={handleReset} className="w-full bg-white/8 text-white/70 py-2.5 rounded-xl text-sm hover:bg-white/15 active:scale-98 transition-all">↺ Reset Visualization</button>
                </div>
              )}

              {mobileTab === "results" && (
                <div className="p-3 space-y-3">
                  {searchResult ? (
                    <>
                      <div className={`rounded-xl p-3 text-center text-sm font-semibold ${searchResult.found ? "bg-green-900/40 text-green-300 border border-green-500/30" : "bg-red-900/40 text-red-300 border border-red-500/30"}`}>
                        {searchResult.found ? `✓ Path Found` : "✗ No Path"}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <Stat label="Algorithm" value={searchResult.algorithmName} small />
                        <Stat label="Cost" value={searchResult.cost.toFixed(2)} primary />
                        <Stat label="Nodes Expanded" value={String(searchResult.nodesExpanded)} primary />
                        <Stat label="Runtime" value={`${searchResult.elapsedMs.toFixed(1)}ms`} />
                        <Stat label="Path Length" value={searchResult.found ? `${searchResult.path.length} nodes` : "—"} />
                        <Stat label="Step" value={`${historyIndex + 1} / ${searchResult.history.length}`} />
                      </div>
                      {searchResult.found && (
                        <div className="bg-white/5 rounded-xl p-2.5">
                          <div className="text-[10px] text-white/40 mb-1">Path</div>
                          <div className="font-mono text-xs text-primary break-all leading-5">{searchResult.path.join(" → ")}</div>
                        </div>
                      )}
                      {/* Compact playback */}
                      <div className="flex items-center gap-2">
                        <button onClick={() => setHistoryIndex(0)} className="w-9 h-9 rounded-xl bg-white/8 text-xs flex items-center justify-center">⏮</button>
                        <button onClick={() => setHistoryIndex(i => Math.max(0, i - 1))} className="w-9 h-9 rounded-xl bg-white/8 text-xs flex items-center justify-center">◀</button>
                        <button onClick={() => setIsPlaying(p => !p)} className="flex-1 h-9 rounded-xl bg-primary text-white text-xs font-semibold">{isPlaying ? "⏸ Pause" : "▶ Play"}</button>
                        <button onClick={() => searchResult && setHistoryIndex(i => Math.min(searchResult.history.length - 1, i + 1))} className="w-9 h-9 rounded-xl bg-white/8 text-xs flex items-center justify-center">▶</button>
                        <button onClick={() => searchResult && setHistoryIndex(searchResult.history.length - 1)} className="w-9 h-9 rounded-xl bg-white/8 text-xs flex items-center justify-center">⏭</button>
                      </div>
                      <input type="range" min={-1} max={searchResult.history.length - 1} value={historyIndex}
                        onChange={e => { setHistoryIndex(parseInt(e.target.value)); setIsPlaying(false); }}
                        className="w-full accent-primary" />
                      <div className="flex items-center gap-2 text-xs text-white/50">
                        <span>Speed</span>
                        <input type="range" min={0.1} max={5} step={0.1} value={playbackSpeed} onChange={e => setPlaybackSpeed(parseFloat(e.target.value))} className="flex-1 accent-primary" />
                        <span className="font-mono w-6">{playbackSpeed.toFixed(1)}×</span>
                      </div>
                    </>
                  ) : (
                    <div className="text-center py-8 text-white/30 text-sm">
                      <div className="text-3xl mb-2">📊</div>
                      <div>Run an algorithm to see results</div>
                    </div>
                  )}

                  {/* Graph stats */}
                  <div className="border-t border-white/10 pt-3">
                    <div className="text-[10px] text-white/40 uppercase tracking-wider mb-2">Graph</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <Stat label="Nodes" value={String(graph.nodes.length)} />
                      <Stat label="Edges" value={String(graph.edges.length)} />
                      <Stat label="Density" value={`${graphDensity}%`} />
                      <Stat label="Avg Wt" value={avgEdgeWeight} />
                      <Stat label="Start" value={startNode ?? "—"} primary />
                      <Stat label="Goal" value={goalNode ?? "—"} primary />
                    </div>
                  </div>

                  {/* Legend */}
                  <div className="border-t border-white/10 pt-3">
                    <div className="text-[10px] text-white/40 uppercase tracking-wider mb-2">Legend</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[["#22c55e","Start"],["#ef4444","Goal"],["#eab308","Frontier"],["#a855f7","Visited"],["#ffffff","Expanding"],["#06b6d4","Path"],["#f97316","Congested"],["#60a5fa","Edge Start"]].map(([c,l]) => (
                        <div key={l} className="flex items-center gap-1.5">
                          <div className="w-2 h-2 rounded-full shrink-0" style={{ background: c, boxShadow: `0 0 4px ${c}` }} />
                          <span className="text-[10px] text-white/50">{l}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {/* ─── SHARED MODALS ─── */}
      {showSaveModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-end md:items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-sm shadow-xl">
            <h3 className="font-semibold mb-4 text-sm">Save Graph</h3>
            <input type="text" value={saveName} onChange={e => setSaveName(e.target.value)} placeholder="Graph name..."
              className="w-full bg-background border border-border rounded-xl px-3 py-3 text-sm mb-4 focus:outline-none focus:ring-1 focus:ring-primary"
              autoFocus onKeyDown={e => { if (e.key === "Enter") saveGraphMutation.mutate({ data: { graphName: saveName.trim(), graphData: graph as any } }); if (e.key === "Escape") setShowSaveModal(false); }} />
            <div className="flex gap-2">
              <button onClick={() => setShowSaveModal(false)} className="flex-1 py-3 rounded-xl border border-border text-sm hover:bg-secondary/50">Cancel</button>
              <button onClick={() => saveGraphMutation.mutate({ data: { graphName: saveName.trim(), graphData: graph as any } })} disabled={!saveName.trim() || saveGraphMutation.isPending}
                className="flex-1 py-3 rounded-xl bg-primary text-white text-sm disabled:opacity-50">
                {saveGraphMutation.isPending ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}
      {showHelp && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-end md:items-center justify-center p-4" onClick={() => setShowHelp(false)}>
          <div className="bg-card border border-border rounded-2xl p-5 w-full max-w-md shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-sm">Controls</h3>
              <button onClick={() => setShowHelp(false)} className="text-muted-foreground hover:text-foreground text-xl">×</button>
            </div>
            <div className="space-y-3 text-xs">
              <div><div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">Desktop</div>
                <div className="space-y-1">
                  {[["N/E/S/G/Esc","Switch mode"],["Scroll","Zoom"],["Drag","Pan / move node"],["Right-click node","Delete"],["Right-click edge","Toggle congestion"],["Del / Backspace","Delete hovered"]].map(([k,v]) => (
                    <div key={k} className="flex gap-2"><kbd className="font-mono bg-secondary border border-border px-1.5 rounded text-[10px] shrink-0 min-w-[70px] text-center">{k}</kbd><span className="text-muted-foreground">{v}</span></div>
                  ))}
                </div>
              </div>
              <div><div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">Mobile</div>
                <div className="space-y-1 text-muted-foreground">
                  <div>• Tap mode buttons in the Edit tab to switch modes</div>
                  <div>• Pinch two fingers to zoom</div>
                  <div>• Drag with one finger to pan (in Edit mode)</div>
                  <div>• Tap ▶ FAB to run the selected algorithm</div>
                  <div>• Right-click edge midpoint (long-press on some devices) to toggle congestion</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function DesktopResults({ searchResult, historyIndex, setHistoryIndex, isPlaying, setIsPlaying, playbackSpeed, setPlaybackSpeed, graph, startNode, goalNode, graphDensity, avgEdgeWeight }: any) {
  return (
    <>
      <div className="p-3 border-b border-border">
        <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Results</h2>
        <div className="space-y-1.5 text-xs">
          <MetricRow label="Status" value={searchResult ? (searchResult.found ? "✓ Path Found" : "✗ No Path") : "Ready"} valueClass={searchResult ? (searchResult.found ? "text-green-400" : "text-red-400") : "text-muted-foreground"} />
          <MetricRow label="Algorithm" value={searchResult?.algorithmName ?? "—"} />
          <MetricRow label="Path Cost" value={searchResult ? searchResult.cost.toFixed(2) : "—"} highlight />
          <MetricRow label="Path Length" value={searchResult?.found ? `${searchResult.path.length} nodes` : "—"} />
          <MetricRow label="Nodes Expanded" value={searchResult ? String(searchResult.nodesExpanded) : "—"} highlight />
          <MetricRow label="Runtime" value={searchResult ? `${searchResult.elapsedMs.toFixed(2)}ms` : "—"} highlight />
          {searchResult?.found && (
            <div className="pt-1"><span className="text-[10px] text-muted-foreground">Path</span>
              <p className="font-mono text-[10px] text-primary mt-1 break-all leading-5">{searchResult.path.join(" → ")}</p>
            </div>
          )}
        </div>
      </div>
      <div className="p-3 border-b border-border">
        <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Playback</h2>
        <div className="flex items-center gap-1 mb-2">
          <button disabled={!searchResult} onClick={() => setHistoryIndex(0)} className="p-1.5 rounded bg-secondary text-[10px] disabled:opacity-30">⏮</button>
          <button disabled={!searchResult} onClick={() => setHistoryIndex((i: number) => Math.max(0, i - 1))} className="p-1.5 rounded bg-secondary text-[10px] disabled:opacity-30">◀</button>
          <button disabled={!searchResult} onClick={() => setIsPlaying((p: boolean) => !p)} className="flex-1 py-1.5 rounded bg-primary text-white text-[10px] font-medium disabled:opacity-30">{isPlaying ? "⏸ Pause" : "▶ Play"}</button>
          <button disabled={!searchResult} onClick={() => searchResult && setHistoryIndex((i: number) => Math.min(searchResult.history.length - 1, i + 1))} className="p-1.5 rounded bg-secondary text-[10px] disabled:opacity-30">▶</button>
          <button disabled={!searchResult} onClick={() => searchResult && setHistoryIndex(searchResult.history.length - 1)} className="p-1.5 rounded bg-secondary text-[10px] disabled:opacity-30">⏭</button>
        </div>
        <div className="space-y-2">
          <div>
            <div className="flex justify-between text-[10px] text-muted-foreground mb-1"><span>Step</span><span className="font-mono">{historyIndex >= 0 ? historyIndex + 1 : 0} / {searchResult?.history.length ?? 0}</span></div>
            <input type="range" min={-1} max={searchResult ? searchResult.history.length - 1 : -1} value={historyIndex}
              onChange={e => { setHistoryIndex(parseInt(e.target.value)); setIsPlaying(false); }} disabled={!searchResult} className="w-full accent-primary" />
          </div>
          <div>
            <div className="flex justify-between text-[10px] text-muted-foreground mb-1"><span>Speed</span><span className="font-mono">{playbackSpeed.toFixed(1)}×</span></div>
            <input type="range" min={0.1} max={5} step={0.1} value={playbackSpeed} onChange={e => setPlaybackSpeed(parseFloat(e.target.value))} className="w-full accent-primary" />
          </div>
        </div>
      </div>
      <div className="p-3 border-b border-border">
        <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Legend</h2>
        <div className="space-y-1">
          {[["#22c55e","Start Node"],["#ef4444","Goal Node"],["#60a5fa","Edge Start"],["#eab308","Frontier"],["#a855f7","Visited"],["#ffffff","Expanding"],["#06b6d4","Final Path"],["#f97316","Congested (≥15)"]].map(([c,l]) => (
            <div key={l} className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c, boxShadow: `0 0 5px ${c}` }} />
              <span className="text-[10px] text-muted-foreground">{l}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="p-3">
        <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Stats</h2>
        <div className="space-y-1 text-[10px] text-muted-foreground">
          {[["Nodes", String(graph.nodes.length)],["Edges", String(graph.edges.length)],["Density", `${graphDensity}%`],["Avg Weight", avgEdgeWeight],["Start", startNode ?? "—"],["Goal", goalNode ?? "—"],["Congested", String(graph.edges.filter((e: any) => e.weight >= 15).length)]].map(([l,v]) => (
            <div key={l} className="flex justify-between"><span>{l}</span><span className="font-mono text-foreground">{v}</span></div>
          ))}
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, primary, small }: { label: string; value: string; primary?: boolean; small?: boolean }) {
  return (
    <div className="bg-white/5 rounded-xl p-2 text-center">
      <div className="text-[9px] text-white/40 mb-0.5">{label}</div>
      <div className={`font-mono font-semibold truncate ${small ? "text-[10px]" : "text-xs"} ${primary ? "text-primary" : "text-white/80"}`}>{value}</div>
    </div>
  );
}

function ModeButton({ current, type, label, kbd, onClick }: { current: string; type: string; label: string; kbd: string; onClick: () => void }) {
  const active = current === type;
  return (
    <button onClick={onClick} title={`${label} [${kbd}]`}
      className={`py-1.5 px-2 text-[10px] font-medium rounded-md transition-all border flex items-center justify-between gap-1 ${active ? "bg-primary/20 border-primary text-primary" : "bg-transparent border-border text-muted-foreground hover:border-muted-foreground hover:text-foreground"}`}>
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
