import { forwardRef, useEffect, useRef, useState, useCallback, useImperativeHandle } from "react";
import { GraphData, SearchResult } from "@/lib/types";

export interface GraphCanvasHandle {
  captureImage: () => string | null;
}

interface GraphCanvasProps {
  graph: GraphData;
  setGraph: React.Dispatch<React.SetStateAction<GraphData>>;
  mode: "edit" | "addNode" | "addEdge" | "setStart" | "setGoal";
  setMode: (mode: "edit" | "addNode" | "addEdge" | "setStart" | "setGoal") => void;
  startNode: string | null;
  goalNode: string | null;
  setStartNode: (id: string | null) => void;
  setGoalNode: (id: string | null) => void;
  searchResult: SearchResult | null;
  historyIndex: number;
  onToggleCongestion?: (edgeId: string) => void;
}

const COLORS = {
  bg: "#0a0a0f",
  grid: "rgba(255, 255, 255, 0.04)",
  node: {
    default: "#1a1a2e",
    border: "#3a3a5e",
    start: "#22c55e",
    goal: "#ef4444",
    text: "#ffffff",
  },
  edge: {
    default: "#2a2a4e",
    hover: "rgba(255,255,255,0.25)",
    congested: "#f97316",
    visited: "#a855f7",
    frontier: "#eab308",
    path: "#06b6d4",
    text: "#a1a1aa"
  }
};

const GraphCanvas = forwardRef<GraphCanvasHandle, GraphCanvasProps>(function GraphCanvas({
  graph,
  setGraph,
  mode,
  setMode,
  startNode,
  goalNode,
  setStartNode,
  setGoalNode,
  searchResult,
  historyIndex,
  onToggleCongestion,
}, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const [isDraggingCanvas, setIsDraggingCanvas] = useState(false);
  const [draggedNode, setDraggedNode] = useState<string | null>(null);
  const [edgeStart, setEdgeStart] = useState<string | null>(null);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  const [nodeInput, setNodeInput] = useState<{ screenX: number; screenY: number; canvasX: number; canvasY: number; label: string } | null>(null);
  const [edgeWeightInput, setEdgeWeightInput] = useState<{ screenX: number; screenY: number; targetId: string; value: string } | null>(null);

  useImperativeHandle(ref, () => ({
    captureImage: () => canvasRef.current?.toDataURL("image/png") ?? null
  }));

  const getHistoryState = useCallback(() => {
    if (!searchResult || historyIndex < 0 || historyIndex >= searchResult.history.length) return null;
    return searchResult.history[historyIndex];
  }, [searchResult, historyIndex]);

  const draw = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(transform.x, transform.y);
    ctx.scale(transform.scale, transform.scale);

    const gridSize = 40;
    const startX = Math.floor(-transform.x / transform.scale / gridSize) * gridSize - gridSize;
    const startY = Math.floor(-transform.y / transform.scale / gridSize) * gridSize - gridSize;
    const endX = startX + (w / transform.scale) + gridSize * 2;
    const endY = startY + (h / transform.scale) + gridSize * 2;

    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    for (let x = startX; x < endX; x += gridSize) {
      ctx.beginPath(); ctx.moveTo(x, startY); ctx.lineTo(x, endY); ctx.stroke();
    }
    for (let y = startY; y < endY; y += gridSize) {
      ctx.beginPath(); ctx.moveTo(startX, y); ctx.lineTo(endX, y); ctx.stroke();
    }

    const historyState = getHistoryState();
    const isFinalPath = searchResult && historyIndex >= searchResult.history.length - 1 && searchResult.found;

    graph.edges.forEach(edge => {
      const source = graph.nodes.find(n => n.id === edge.source);
      const target = graph.nodes.find(n => n.id === edge.target);
      if (!source || !target) return;

      let strokeStyle = edge.id === hoveredEdge ? COLORS.edge.hover : COLORS.edge.default;
      let lineWidth = edge.id === hoveredEdge ? 3 : 2;

      if (edge.weight >= 15) strokeStyle = COLORS.edge.congested;

      if (historyState) {
        const pathIncludes = (id: string) => searchResult!.path.includes(id);
        const srcIdx = searchResult!.path.indexOf(source.id);
        const tgtIdx = searchResult!.path.indexOf(target.id);
        const isPathEdge = isFinalPath && pathIncludes(source.id) && pathIncludes(target.id) && Math.abs(srcIdx - tgtIdx) === 1;
        if (isPathEdge) { strokeStyle = COLORS.edge.path; lineWidth = 4; }
      }

      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.lineTo(target.x, target.y);
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      if (strokeStyle !== COLORS.edge.default) {
        ctx.shadowColor = strokeStyle;
        ctx.shadowBlur = edge.id === hoveredEdge ? 15 : 10;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      const midX = (source.x + target.x) / 2;
      const midY = (source.y + target.y) / 2;
      const isHovered = edge.id === hoveredEdge;

      ctx.fillStyle = isHovered ? "rgba(40,40,70,0.95)" : COLORS.bg;
      ctx.beginPath();
      ctx.arc(midX, midY, isHovered ? 14 : 12, 0, Math.PI * 2);
      ctx.fill();
      if (isHovered) {
        ctx.strokeStyle = "rgba(255,255,255,0.3)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.fillStyle = isHovered ? "#ffffff" : COLORS.edge.text;
      ctx.font = `${isHovered ? "bold " : ""}12px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(edge.weight % 1 === 0 ? String(edge.weight) : edge.weight.toFixed(1), midX, midY);
    });

    if (mode === "addEdge" && edgeStart) {
      const source = graph.nodes.find(n => n.id === edgeStart);
      if (source) {
        const canvasX = (mousePos.x - transform.x) / transform.scale;
        const canvasY = (mousePos.y - transform.y) / transform.scale;
        ctx.beginPath();
        ctx.moveTo(source.x, source.y);
        ctx.lineTo(canvasX, canvasY);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    graph.nodes.forEach(node => {
      ctx.beginPath();
      ctx.arc(node.x, node.y, 20, 0, Math.PI * 2);

      let fillStyle = COLORS.node.default;
      let strokeStyle = node.id === hoveredNode ? "#ffffff" : COLORS.node.border;
      let shadowColor = "transparent";

      if (node.id === startNode) { strokeStyle = COLORS.node.start; shadowColor = COLORS.node.start; }
      else if (node.id === goalNode) { strokeStyle = COLORS.node.goal; shadowColor = COLORS.node.goal; }

      if (historyState) {
        if (historyState.expanded === node.id) { fillStyle = "#ffffff"; shadowColor = "#ffffff"; }
        else if (isFinalPath && searchResult!.path.includes(node.id)) { strokeStyle = COLORS.edge.path; shadowColor = COLORS.edge.path; }
        else if (historyState.visited.includes(node.id)) { strokeStyle = COLORS.edge.visited; shadowColor = COLORS.edge.visited; }
        else if (historyState.frontier.includes(node.id)) { strokeStyle = COLORS.edge.frontier; shadowColor = COLORS.edge.frontier; }
      }

      if (node.id === edgeStart) { strokeStyle = "#60a5fa"; shadowColor = "#60a5fa"; }

      ctx.fillStyle = fillStyle;
      ctx.fill();
      ctx.lineWidth = node.id === hoveredNode ? 3 : 2.5;
      ctx.strokeStyle = strokeStyle;
      ctx.shadowColor = shadowColor;
      ctx.shadowBlur = shadowColor !== "transparent" ? 15 : 0;
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = COLORS.node.text;
      ctx.font = "bold 13px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(node.label, node.x, node.y);
    });

    ctx.restore();
  }, [graph, transform, mode, edgeStart, mousePos, startNode, goalNode, hoveredNode, hoveredEdge, getHistoryState, searchResult, historyIndex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let animId: number;
    const render = () => {
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth;
        canvas.height = parent.clientHeight;
        draw(ctx, canvas.width, canvas.height);
      }
      animId = requestAnimationFrame(render);
    };
    render();
    return () => cancelAnimationFrame(animId);
  }, [draw]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (nodeInput || edgeWeightInput) return;
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "select" || tag === "textarea") return;

      switch (e.key) {
        case "Escape":
          if (edgeStart) { setEdgeStart(null); return; }
          setMode("edit");
          break;
        case "n": case "N": setMode("addNode"); break;
        case "e": case "E": setMode("addEdge"); break;
        case "s": case "S": setMode("setStart"); break;
        case "g": case "G": setMode("setGoal"); break;
        case "Delete": case "Backspace":
          if (hoveredNode && mode === "edit") {
            setGraph(prev => ({
              nodes: prev.nodes.filter(n => n.id !== hoveredNode),
              edges: prev.edges.filter(ed => ed.source !== hoveredNode && ed.target !== hoveredNode)
            }));
            if (startNode === hoveredNode) setStartNode(null);
            if (goalNode === hoveredNode) setGoalNode(null);
          } else if (hoveredEdge && mode === "edit") {
            setGraph(prev => ({ ...prev, edges: prev.edges.filter(ed => ed.id !== hoveredEdge) }));
          }
          break;
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mode, edgeStart, hoveredNode, hoveredEdge, startNode, goalNode, nodeInput, edgeWeightInput, setMode, setGraph, setStartNode, setGoalNode]);

  const getCanvasCoords = (e: React.MouseEvent | MouseEvent | React.WheelEvent) => {
    if (!canvasRef.current) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left - transform.x) / transform.scale,
      y: (e.clientY - rect.top - transform.y) / transform.scale
    };
  };

  const getScreenCoords = (e: React.MouseEvent) => {
    if (!canvasRef.current) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const findNodeAt = (x: number, y: number) =>
    graph.nodes.find(n => Math.sqrt((n.x - x) ** 2 + (n.y - y) ** 2) < 22);

  const findEdgeNear = (x: number, y: number) =>
    graph.edges.find(edge => {
      const source = graph.nodes.find(n => n.id === edge.source);
      const target = graph.nodes.find(n => n.id === edge.target);
      if (!source || !target) return false;
      const midX = (source.x + target.x) / 2;
      const midY = (source.y + target.y) / 2;
      return Math.sqrt((x - midX) ** 2 + (y - midY) ** 2) < 18;
    });

  const confirmNodeAdd = () => {
    if (!nodeInput) return;
    const label = nodeInput.label.trim();
    if (label) {
      setGraph(prev => ({
        ...prev,
        nodes: [...prev.nodes, { id: `n-${Date.now()}`, x: nodeInput.canvasX, y: nodeInput.canvasY, label }]
      }));
    }
    setNodeInput(null);
  };

  const confirmEdgeAdd = () => {
    if (!edgeWeightInput || !edgeStart) return;
    const weight = parseFloat(edgeWeightInput.value);
    if (!isNaN(weight) && weight > 0) {
      setGraph(prev => ({
        ...prev,
        edges: [...prev.edges, { id: `e-${Date.now()}`, source: edgeStart, target: edgeWeightInput.targetId, weight }]
      }));
    }
    setEdgeStart(null);
    setEdgeWeightInput(null);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (nodeInput || edgeWeightInput) return;
    const coords = getCanvasCoords(e);
    const screen = getScreenCoords(e);
    const clickedNode = findNodeAt(coords.x, coords.y);

    if (e.button === 2) {
      e.preventDefault();
      if (clickedNode) {
        if (mode === "edit") {
          setGraph(prev => ({
            nodes: prev.nodes.filter(n => n.id !== clickedNode.id),
            edges: prev.edges.filter(ed => ed.source !== clickedNode.id && ed.target !== clickedNode.id)
          }));
          if (startNode === clickedNode.id) setStartNode(null);
          if (goalNode === clickedNode.id) setGoalNode(null);
        } else if (mode === "setStart") setStartNode(clickedNode.id);
        else if (mode === "setGoal") setGoalNode(clickedNode.id);
      } else {
        const clickedEdge = findEdgeNear(coords.x, coords.y);
        if (clickedEdge) {
          if (mode === "edit") {
            setGraph(prev => ({ ...prev, edges: prev.edges.filter(ed => ed.id !== clickedEdge.id) }));
          } else if (onToggleCongestion) {
            onToggleCongestion(clickedEdge.id);
          }
        }
      }
      return;
    }

    if (clickedNode) {
      if (mode === "edit") {
        setDraggedNode(clickedNode.id);
      } else if (mode === "addEdge") {
        if (!edgeStart) {
          setEdgeStart(clickedNode.id);
        } else if (edgeStart !== clickedNode.id) {
          const existingEdge = graph.edges.find(ed =>
            (ed.source === edgeStart && ed.target === clickedNode.id) ||
            (ed.source === clickedNode.id && ed.target === edgeStart)
          );
          if (!existingEdge) {
            const src = graph.nodes.find(n => n.id === edgeStart);
            const tgt = clickedNode;
            const midScreenX = src ? (src.x + tgt.x) / 2 * transform.scale + transform.x : screen.x;
            const midScreenY = src ? (src.y + tgt.y) / 2 * transform.scale + transform.y : screen.y;
            setEdgeWeightInput({ screenX: midScreenX, screenY: midScreenY, targetId: clickedNode.id, value: "1" });
          } else {
            setEdgeStart(null);
          }
        } else {
          setEdgeStart(null);
        }
      } else if (mode === "setStart") setStartNode(clickedNode.id);
      else if (mode === "setGoal") setGoalNode(clickedNode.id);
    } else {
      if (mode === "addNode") {
        const nextLabel = String.fromCharCode(65 + graph.nodes.length % 26);
        setNodeInput({ screenX: screen.x, screenY: screen.y, canvasX: coords.x, canvasY: coords.y, label: nextLabel });
      } else {
        setIsDraggingCanvas(true);
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const coords = getCanvasCoords(e);
    setMousePos(getScreenCoords(e));
    setHoveredNode(findNodeAt(coords.x, coords.y)?.id ?? null);
    setHoveredEdge(findEdgeNear(coords.x, coords.y)?.id ?? null);

    if (draggedNode && mode === "edit") {
      setGraph(prev => ({
        ...prev,
        nodes: prev.nodes.map(n => n.id === draggedNode ? { ...n, x: coords.x, y: coords.y } : n)
      }));
    } else if (isDraggingCanvas) {
      setTransform(prev => ({ ...prev, x: prev.x + e.movementX, y: prev.y + e.movementY }));
    }
  };

  const handleMouseUp = () => {
    setDraggedNode(null);
    setIsDraggingCanvas(false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    const delta = e.deltaY * 0.001;
    setTransform(prev => {
      const newScale = Math.max(0.1, Math.min(5, prev.scale - delta));
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return prev;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      return {
        x: mouseX - (mouseX - prev.x) * (newScale / prev.scale),
        y: mouseY - (mouseY - prev.y) * (newScale / prev.scale),
        scale: newScale
      };
    });
  };

  const cursorStyle =
    mode === "addNode" ? "crosshair" :
    mode === "addEdge" ? (hoveredNode ? "pointer" : "crosshair") :
    mode === "setStart" || mode === "setGoal" ? "pointer" :
    draggedNode ? "grabbing" :
    hoveredNode || hoveredEdge ? "pointer" :
    "grab";

  return (
    <div ref={containerRef} className="w-full h-full relative select-none">
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        onContextMenu={e => e.preventDefault()}
        style={{ cursor: cursorStyle }}
        className="w-full h-full"
      />

      {nodeInput && (
        <div
          className="absolute z-20 flex flex-col gap-1"
          style={{ left: Math.min(nodeInput.screenX - 56, (containerRef.current?.clientWidth ?? 400) - 130), top: Math.max(nodeInput.screenY - 40, 8) }}
        >
          <div className="text-xs text-muted-foreground mb-0.5 px-0.5">Node label</div>
          <input
            autoFocus
            value={nodeInput.label}
            onChange={e => setNodeInput(prev => prev ? { ...prev, label: e.target.value } : null)}
            onKeyDown={e => {
              e.stopPropagation();
              if (e.key === "Enter") confirmNodeAdd();
              if (e.key === "Escape") setNodeInput(null);
            }}
            maxLength={4}
            className="w-28 bg-black/90 border border-primary/60 text-white text-sm px-2 py-1.5 rounded-md outline-none ring-1 ring-primary/50 shadow-[0_0_15px_rgba(124,58,237,0.3)]"
            placeholder="Label..."
          />
          <div className="flex gap-1">
            <button onClick={confirmNodeAdd} className="flex-1 bg-primary/80 text-white text-xs py-1 rounded hover:bg-primary transition-colors">Add</button>
            <button onClick={() => setNodeInput(null)} className="flex-1 bg-white/10 text-white text-xs py-1 rounded hover:bg-white/20 transition-colors">Cancel</button>
          </div>
        </div>
      )}

      {edgeWeightInput && (
        <div
          className="absolute z-20 flex flex-col gap-1"
          style={{ left: Math.min(edgeWeightInput.screenX - 50, (containerRef.current?.clientWidth ?? 400) - 120), top: Math.max(edgeWeightInput.screenY - 40, 8) }}
        >
          <div className="text-xs text-muted-foreground mb-0.5 px-0.5">Edge weight</div>
          <input
            autoFocus
            type="number"
            min="0.1"
            step="0.5"
            value={edgeWeightInput.value}
            onChange={e => setEdgeWeightInput(prev => prev ? { ...prev, value: e.target.value } : null)}
            onKeyDown={e => {
              e.stopPropagation();
              if (e.key === "Enter") confirmEdgeAdd();
              if (e.key === "Escape") { setEdgeStart(null); setEdgeWeightInput(null); }
            }}
            className="w-24 bg-black/90 border border-primary/60 text-white text-sm px-2 py-1.5 rounded-md outline-none ring-1 ring-primary/50 shadow-[0_0_15px_rgba(124,58,237,0.3)]"
          />
          <div className="flex gap-1">
            <button onClick={confirmEdgeAdd} className="flex-1 bg-primary/80 text-white text-xs py-1 rounded hover:bg-primary transition-colors">Add</button>
            <button onClick={() => { setEdgeStart(null); setEdgeWeightInput(null); }} className="flex-1 bg-white/10 text-white text-xs py-1 rounded hover:bg-white/20 transition-colors">Cancel</button>
          </div>
        </div>
      )}

      <div className="absolute bottom-3 right-3 text-xs text-white/20 pointer-events-none select-none font-mono space-y-0.5">
        <div>Scroll: zoom  •  Drag: pan</div>
        <div>N/E/S/G: mode  •  Del: delete  •  Esc: cancel</div>
        <div>Right-click node: delete  •  Right-click edge: congestion</div>
      </div>

      {mode === "addEdge" && edgeStart && !edgeWeightInput && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-primary/90 text-white text-xs px-3 py-1.5 rounded-full shadow-lg pointer-events-none">
          Click a second node to connect — Esc to cancel
        </div>
      )}
    </div>
  );
});

export default GraphCanvas;
