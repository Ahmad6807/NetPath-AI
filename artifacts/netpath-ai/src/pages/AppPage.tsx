import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/hooks/use-auth";
import GraphCanvas from "@/components/GraphCanvas";
import { GraphData, SearchResult, AlgorithmParams } from "@/lib/types";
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

export default function AppPage() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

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

  const handleRun = useCallback(() => {
    if (!startNode || !goalNode) {
      toast({ title: "Please set start and goal nodes first", variant: "destructive" });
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
    }
  }, [algorithm, graph, startNode, goalNode, params, toast]);

  const handleReset = useCallback(() => {
    setSearchResult(null);
    setHistoryIndex(-1);
    setIsPlaying(false);
  }, []);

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
    toast({ title: "Preset graph loaded", description: "Start: A, Goal: J" });
  }, [handleReset, toast]);

  const handleExport = useCallback(() => {
    const blob = new Blob([JSON.stringify(graph, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "netpath-graph.json";
    a.click();
    URL.revokeObjectURL(url);
  }, [graph]);

  const handleImport = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target?.result as string) as GraphData;
        setGraph(data);
        setStartNode(null);
        setGoalNode(null);
        handleReset();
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
        setShowSaveModal(false);
        setSaveName("");
        toast({ title: "Graph saved successfully" });
      },
      onError: () => {
        toast({ title: "Failed to save graph", variant: "destructive" });
      }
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
    setGraph(graphData);
    setStartNode(null);
    setGoalNode(null);
    handleReset();
    toast({ title: "Graph loaded" });
  };

  const handleToggleCongestion = (edgeId: string) => {
    setGraph(prev => ({
      ...prev,
      edges: prev.edges.map(e => e.id === edgeId ? { ...e, weight: e.weight * 2 } : e)
    }));
  };

  return (
    <div className="flex flex-col h-screen w-full bg-background text-foreground overflow-hidden">
      {/* Top Navbar */}
      <header className="h-14 border-b border-border flex items-center justify-between px-6 bg-card shrink-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-6 h-6 bg-primary rounded flex items-center justify-center shadow-[0_0_10px_rgba(124,58,237,0.6)]">
            <svg viewBox="0 0 24 24" className="w-4 h-4 text-white fill-current">
              <circle cx="5" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/>
              <line x1="5" y1="5" x2="19" y2="5" stroke="white" strokeWidth="1.5"/><line x1="5" y1="5" x2="5" y2="19" stroke="white" strokeWidth="1.5"/>
              <line x1="19" y1="5" x2="19" y2="19" stroke="white" strokeWidth="1.5"/><line x1="5" y1="19" x2="19" y2="19" stroke="white" strokeWidth="1.5"/>
            </svg>
          </div>
          <h1 className="font-bold text-lg tracking-tight text-foreground">NetPath<span className="text-primary"> AI</span></h1>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <button onClick={handleExport} title="Export graph as JSON" className="text-muted-foreground hover:text-foreground transition-colors border border-border rounded px-3 py-1 text-xs">
            Export
          </button>
          <label className="text-muted-foreground hover:text-foreground transition-colors border border-border rounded px-3 py-1 text-xs cursor-pointer">
            Import
            <input type="file" accept=".json" onChange={handleImport} className="hidden" />
          </label>
          <button onClick={() => setShowSaveModal(true)} className="text-muted-foreground hover:text-foreground transition-colors border border-border rounded px-3 py-1 text-xs">
            Save Graph
          </button>
          <span className="text-muted-foreground text-xs hidden sm:block">{user?.name}</span>
          <button onClick={logout} className="text-muted-foreground hover:text-foreground transition-colors text-xs">
            Logout
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar */}
        <aside className="w-64 border-r border-border bg-card/50 flex flex-col z-10 relative overflow-y-auto shrink-0">
          {/* Algorithm Selector */}
          <div className="p-4 border-b border-border">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Algorithm</h2>
            <select
              value={algorithm}
              onChange={e => setAlgorithm(e.target.value)}
              className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary mb-3"
            >
              {["Uninformed", "Informed", "Bidirectional", "Local Search", "Metaheuristic", "Adversarial"].map(cat => (
                <optgroup key={cat} label={cat}>
                  {ALGORITHMS.filter(a => a.category === cat).map(a => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>

            {/* Dynamic Params */}
            {currentAlgo.params.length > 0 && (
              <div className="space-y-3 mb-3">
                {currentAlgo.params.map(param => (
                  <div key={param.name}>
                    <div className="flex justify-between text-xs text-muted-foreground mb-1">
                      <label>{param.label}</label>
                      <span className="font-mono text-primary">{(params as Record<string, number>)[param.name] ?? param.default}</span>
                    </div>
                    <input
                      type="range"
                      min={param.min}
                      max={param.max}
                      step={param.step}
                      value={(params as Record<string, number>)[param.name] ?? param.default}
                      onChange={e => setParams(prev => ({ ...prev, [param.name]: parseFloat(e.target.value) }))}
                      className="w-full accent-primary"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <button
                onClick={handleRun}
                className="w-full bg-primary text-primary-foreground py-2 rounded-md text-sm font-semibold shadow-[0_0_15px_rgba(124,58,237,0.3)] hover:shadow-[0_0_22px_rgba(124,58,237,0.5)] transition-all"
              >
                Run Algorithm
              </button>
              <button
                onClick={handleReset}
                className="w-full bg-secondary text-secondary-foreground py-1.5 rounded-md text-sm font-medium hover:bg-secondary/80 transition-all"
              >
                Reset
              </button>
            </div>
          </div>

          {/* Mode Controls */}
          <div className="p-4 border-b border-border">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Graph Editor</h2>
            <div className="grid grid-cols-2 gap-1.5 mb-3">
              {(["edit", "addNode", "addEdge", "setStart", "setGoal"] as const).map(m => (
                <ModeButton key={m} current={mode} type={m} onClick={() => setMode(m)}
                  label={m === "edit" ? "Edit/Move" : m === "addNode" ? "Add Node" : m === "addEdge" ? "Add Edge" : m === "setStart" ? "Set Start" : "Set Goal"}
                />
              ))}
            </div>
            <div className="flex flex-col gap-1.5">
              <button onClick={loadPreset} className="w-full bg-secondary/50 text-secondary-foreground py-1.5 text-xs rounded-md hover:bg-secondary/80 transition-all">
                Load Preset
              </button>
              <button
                onClick={() => { setGraph({ nodes: [], edges: [] }); setStartNode(null); setGoalNode(null); handleReset(); }}
                className="w-full border border-destructive/30 text-destructive/80 py-1.5 text-xs rounded-md hover:bg-destructive/10 transition-all"
              >
                Clear Graph
              </button>
            </div>
          </div>

          {/* Saved Graphs */}
          <div className="p-4 flex-1">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Saved Graphs</h2>
            {savedGraphs && savedGraphs.length > 0 ? (
              <div className="space-y-2">
                {savedGraphs.map((g: any) => (
                  <div key={g.id} className="flex items-center gap-2 group">
                    <button
                      onClick={() => handleLoadGraph(g.graphData as GraphData)}
                      className="flex-1 text-left text-xs px-2 py-1.5 rounded border border-border hover:border-primary/50 hover:bg-primary/5 transition-all truncate text-muted-foreground hover:text-foreground"
                    >
                      {g.graphName}
                    </button>
                    <button
                      onClick={() => deleteGraphMutation.mutate({ id: g.id })}
                      className="text-xs text-destructive/50 hover:text-destructive opacity-0 group-hover:opacity-100 transition-all"
                    >
                      x
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No saved graphs yet</p>
            )}
          </div>
        </aside>

        {/* Main Canvas */}
        <main className="flex-1 relative bg-black">
          <GraphCanvas
            graph={graph}
            setGraph={setGraph}
            mode={mode}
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
        <aside className="w-72 border-l border-border bg-card/50 flex flex-col z-10 relative overflow-y-auto shrink-0">
          {/* Metrics */}
          <div className="p-4 border-b border-border">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Metrics</h2>
            <div className="space-y-2 text-sm">
              <MetricRow label="Status" value={searchResult ? (searchResult.found ? "Path Found" : "No Path") : "Ready"}
                valueClass={searchResult ? (searchResult.found ? "text-green-500" : "text-red-500") : ""} />
              <MetricRow label="Algorithm" value={searchResult?.algorithmName ?? "-"} />
              <MetricRow label="Path Cost" value={searchResult ? searchResult.cost.toFixed(2) : "-"} highlight />
              <MetricRow label="Nodes Expanded" value={searchResult ? String(searchResult.nodesExpanded) : "-"} highlight />
              <MetricRow label="Runtime" value={searchResult ? `${searchResult.elapsedMs.toFixed(2)}ms` : "-"} highlight />
              {searchResult?.found && (
                <div>
                  <span className="text-xs text-muted-foreground">Path</span>
                  <p className="font-mono text-xs text-primary mt-1 break-all leading-5">{searchResult.path.join(" → ")}</p>
                </div>
              )}
            </div>
          </div>

          {/* Playback */}
          <div className="p-4 border-b border-border">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Playback</h2>
            <div className="flex items-center justify-between gap-2 mb-3">
              <button
                disabled={!searchResult}
                onClick={() => setHistoryIndex(0)}
                className="p-1.5 rounded bg-secondary text-xs disabled:opacity-40"
              >
                |◀
              </button>
              <button
                disabled={!searchResult}
                onClick={() => setHistoryIndex(i => Math.max(0, i - 1))}
                className="p-1.5 rounded bg-secondary text-xs disabled:opacity-40"
              >
                ◀
              </button>
              <button
                disabled={!searchResult}
                onClick={() => setIsPlaying(p => !p)}
                className="flex-1 py-1.5 rounded bg-primary text-white text-xs font-medium disabled:opacity-40"
              >
                {isPlaying ? "Pause" : "Play"}
              </button>
              <button
                disabled={!searchResult}
                onClick={() => searchResult && setHistoryIndex(i => Math.min(searchResult.history.length - 1, i + 1))}
                className="p-1.5 rounded bg-secondary text-xs disabled:opacity-40"
              >
                ▶
              </button>
              <button
                disabled={!searchResult}
                onClick={() => searchResult && setHistoryIndex(searchResult.history.length - 1)}
                className="p-1.5 rounded bg-secondary text-xs disabled:opacity-40"
              >
                ▶|
              </button>
            </div>

            <div className="space-y-2">
              <div>
                <div className="flex justify-between text-xs text-muted-foreground mb-1">
                  <span>Step</span>
                  <span>{historyIndex >= 0 ? historyIndex + 1 : 0} / {searchResult?.history.length ?? 0}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={searchResult ? searchResult.history.length - 1 : -1}
                  value={historyIndex}
                  onChange={e => { setHistoryIndex(parseInt(e.target.value)); setIsPlaying(false); }}
                  disabled={!searchResult}
                  className="w-full accent-primary"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs text-muted-foreground mb-1">
                  <span>Speed</span>
                  <span>{playbackSpeed.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={5}
                  step={0.1}
                  value={playbackSpeed}
                  onChange={e => setPlaybackSpeed(parseFloat(e.target.value))}
                  className="w-full accent-primary"
                />
              </div>
            </div>
          </div>

          {/* Legend */}
          <div className="p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Color Legend</h2>
            <div className="space-y-1.5 text-sm">
              <LegendItem color="#22c55e" label="Start Node" />
              <LegendItem color="#ef4444" label="Goal Node" />
              <LegendItem color="#eab308" label="Frontier" />
              <LegendItem color="#a855f7" label="Visited / Expanded" />
              <LegendItem color="#ffffff" label="Currently Expanding" />
              <LegendItem color="#06b6d4" label="Final Path" />
              <LegendItem color="#f97316" label="Congested Edge" />
            </div>
          </div>

          {/* Graph Info */}
          <div className="p-4 border-t border-border">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Graph Info</h2>
            <div className="space-y-1.5 text-xs text-muted-foreground">
              <div className="flex justify-between">
                <span>Nodes</span><span className="font-mono text-foreground">{graph.nodes.length}</span>
              </div>
              <div className="flex justify-between">
                <span>Edges</span><span className="font-mono text-foreground">{graph.edges.length}</span>
              </div>
              <div className="flex justify-between">
                <span>Start</span><span className="font-mono text-green-500">{startNode ?? "—"}</span>
              </div>
              <div className="flex justify-between">
                <span>Goal</span><span className="font-mono text-red-500">{goalNode ?? "—"}</span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Save Modal */}
      {showSaveModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="bg-card border border-border rounded-xl p-6 w-80 shadow-xl">
            <h3 className="font-semibold mb-4">Save Graph</h3>
            <input
              type="text"
              value={saveName}
              onChange={e => setSaveName(e.target.value)}
              placeholder="Graph name..."
              className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-1 focus:ring-primary"
              autoFocus
              onKeyDown={e => { if (e.key === "Enter") handleSaveGraph(); if (e.key === "Escape") setShowSaveModal(false); }}
            />
            <div className="flex gap-2">
              <button onClick={() => setShowSaveModal(false)} className="flex-1 py-2 rounded-md border border-border text-sm hover:bg-secondary/50">Cancel</button>
              <button onClick={handleSaveGraph} disabled={!saveName.trim()} className="flex-1 py-2 rounded-md bg-primary text-white text-sm disabled:opacity-50">Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ModeButton({ current, type, label, onClick }: { current: string; type: string; label: string; onClick: () => void }) {
  const active = current === type;
  return (
    <button
      onClick={onClick}
      className={`py-1.5 px-2 text-xs font-medium rounded-md transition-all border ${active ? "bg-primary/20 border-primary text-primary" : "bg-transparent border-border text-muted-foreground hover:border-muted-foreground hover:text-foreground"}`}
    >
      {label}
    </button>
  );
}

function MetricRow({ label, value, highlight, valueClass }: { label: string; value: string; highlight?: boolean; valueClass?: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className={`font-mono text-xs ${valueClass ?? (highlight ? "text-primary" : "text-foreground")}`}>{value}</span>
    </div>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: color, boxShadow: `0 0 6px ${color}` }}></div>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}
