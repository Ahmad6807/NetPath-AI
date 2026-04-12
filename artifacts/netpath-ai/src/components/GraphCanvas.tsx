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
  node: { default: "#1a1a2e", border: "#3a3a5e", start: "#22c55e", goal: "#ef4444", text: "#ffffff" },
  edge: { default: "#2a2a4e", hover: "rgba(255,255,255,0.25)", congested: "#f97316", visited: "#a855f7", frontier: "#eab308", path: "#06b6d4", text: "#a1a1aa" }
};

const GraphCanvas = forwardRef<GraphCanvasHandle, GraphCanvasProps>(function GraphCanvas({
  graph, setGraph, mode, setMode, startNode, goalNode, setStartNode, setGoalNode,
  searchResult, historyIndex, onToggleCongestion,
}, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastTouchRef = useRef<{ x: number; y: number; dist?: number } | null>(null);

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

    const gs = 40;
    const sx = Math.floor(-transform.x / transform.scale / gs) * gs - gs;
    const sy = Math.floor(-transform.y / transform.scale / gs) * gs - gs;
    const ex = sx + w / transform.scale + gs * 2;
    const ey = sy + h / transform.scale + gs * 2;
    ctx.strokeStyle = COLORS.grid; ctx.lineWidth = 1;
    for (let x = sx; x < ex; x += gs) { ctx.beginPath(); ctx.moveTo(x, sy); ctx.lineTo(x, ey); ctx.stroke(); }
    for (let y = sy; y < ey; y += gs) { ctx.beginPath(); ctx.moveTo(sx, y); ctx.lineTo(ex, y); ctx.stroke(); }

    const hs = getHistoryState();
    const isFinalPath = searchResult && historyIndex >= searchResult.history.length - 1 && searchResult.found;

    graph.edges.forEach(edge => {
      const src = graph.nodes.find(n => n.id === edge.source);
      const tgt = graph.nodes.find(n => n.id === edge.target);
      if (!src || !tgt) return;

      let stroke = edge.id === hoveredEdge ? COLORS.edge.hover : COLORS.edge.default;
      let lw = edge.id === hoveredEdge ? 3 : 2;
      if (edge.weight >= 15) stroke = COLORS.edge.congested;

      if (hs && isFinalPath) {
        const si = searchResult!.path.indexOf(src.id), ti = searchResult!.path.indexOf(tgt.id);
        if (si !== -1 && ti !== -1 && Math.abs(si - ti) === 1) { stroke = COLORS.edge.path; lw = 4; }
      }

      ctx.beginPath(); ctx.moveTo(src.x, src.y); ctx.lineTo(tgt.x, tgt.y);
      ctx.strokeStyle = stroke; ctx.lineWidth = lw;
      ctx.shadowColor = stroke !== COLORS.edge.default ? stroke : "transparent";
      ctx.shadowBlur = stroke !== COLORS.edge.default ? (edge.id === hoveredEdge ? 15 : 10) : 0;
      ctx.stroke(); ctx.shadowBlur = 0;

      const mx = (src.x + tgt.x) / 2, my = (src.y + tgt.y) / 2;
      const isHov = edge.id === hoveredEdge;
      ctx.fillStyle = isHov ? "rgba(40,40,70,0.95)" : COLORS.bg;
      ctx.beginPath(); ctx.arc(mx, my, isHov ? 14 : 12, 0, Math.PI * 2); ctx.fill();
      if (isHov) { ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 1; ctx.stroke(); }
      ctx.fillStyle = isHov ? "#fff" : COLORS.edge.text;
      ctx.font = `${isHov ? "bold " : ""}12px monospace`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(edge.weight % 1 === 0 ? String(edge.weight) : edge.weight.toFixed(1), mx, my);
    });

    if (mode === "addEdge" && edgeStart) {
      const src = graph.nodes.find(n => n.id === edgeStart);
      if (src) {
        const cx = (mousePos.x - transform.x) / transform.scale;
        const cy = (mousePos.y - transform.y) / transform.scale;
        ctx.beginPath(); ctx.moveTo(src.x, src.y); ctx.lineTo(cx, cy);
        ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
      }
    }

    graph.nodes.forEach(node => {
      ctx.beginPath(); ctx.arc(node.x, node.y, 20, 0, Math.PI * 2);
      let fill = COLORS.node.default;
      let stroke = node.id === hoveredNode ? "#ffffff" : COLORS.node.border;
      let shadow = "transparent";

      if (node.id === startNode) { stroke = COLORS.node.start; shadow = COLORS.node.start; }
      else if (node.id === goalNode) { stroke = COLORS.node.goal; shadow = COLORS.node.goal; }

      if (hs) {
        if (hs.expanded === node.id) { fill = "#fff"; shadow = "#fff"; }
        else if (isFinalPath && searchResult!.path.includes(node.id)) { stroke = COLORS.edge.path; shadow = COLORS.edge.path; }
        else if (hs.visited.includes(node.id)) { stroke = COLORS.edge.visited; shadow = COLORS.edge.visited; }
        else if (hs.frontier.includes(node.id)) { stroke = COLORS.edge.frontier; shadow = COLORS.edge.frontier; }
      }
      if (node.id === edgeStart) { stroke = "#60a5fa"; shadow = "#60a5fa"; }

      ctx.fillStyle = fill; ctx.fill();
      ctx.lineWidth = node.id === hoveredNode ? 3 : 2.5;
      ctx.strokeStyle = stroke; ctx.shadowColor = shadow;
      ctx.shadowBlur = shadow !== "transparent" ? 15 : 0;
      ctx.stroke(); ctx.shadowBlur = 0;

      ctx.fillStyle = COLORS.node.text;
      ctx.font = "bold 13px sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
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
      if (parent) { canvas.width = parent.clientWidth; canvas.height = parent.clientHeight; draw(ctx, canvas.width, canvas.height); }
      animId = requestAnimationFrame(render);
    };
    render();
    return () => cancelAnimationFrame(animId);
  }, [draw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (nodeInput || edgeWeightInput) return;
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "select" || tag === "textarea") return;
      switch (e.key) {
        case "Escape": if (edgeStart) { setEdgeStart(null); return; } setMode("edit"); break;
        case "n": case "N": setMode("addNode"); break;
        case "e": case "E": setMode("addEdge"); break;
        case "s": case "S": setMode("setStart"); break;
        case "g": case "G": setMode("setGoal"); break;
        case "Delete": case "Backspace":
          if (hoveredNode && mode === "edit") {
            setGraph(prev => ({ nodes: prev.nodes.filter(n => n.id !== hoveredNode), edges: prev.edges.filter(ed => ed.source !== hoveredNode && ed.target !== hoveredNode) }));
            if (startNode === hoveredNode) setStartNode(null);
            if (goalNode === hoveredNode) setGoalNode(null);
          } else if (hoveredEdge && mode === "edit") {
            setGraph(prev => ({ ...prev, edges: prev.edges.filter(ed => ed.id !== hoveredEdge) }));
          }
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, edgeStart, hoveredNode, hoveredEdge, startNode, goalNode, nodeInput, edgeWeightInput, setMode, setGraph, setStartNode, setGoalNode]);

  const getCanvasCoords = (clientX: number, clientY: number) => {
    if (!canvasRef.current) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: (clientX - rect.left - transform.x) / transform.scale, y: (clientY - rect.top - transform.y) / transform.scale };
  };

  const getScreenCoords = (clientX: number, clientY: number) => {
    if (!canvasRef.current) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const findNodeAt = (x: number, y: number) => graph.nodes.find(n => Math.sqrt((n.x - x) ** 2 + (n.y - y) ** 2) < 22);
  const findEdgeNear = (x: number, y: number) => graph.edges.find(edge => {
    const s = graph.nodes.find(n => n.id === edge.source), t = graph.nodes.find(n => n.id === edge.target);
    if (!s || !t) return false;
    return Math.sqrt(((s.x + t.x) / 2 - x) ** 2 + ((s.y + t.y) / 2 - y) ** 2) < 18;
  });

  const confirmNodeAdd = () => {
    if (!nodeInput) return;
    const label = nodeInput.label.trim();
    if (label) setGraph(prev => ({ ...prev, nodes: [...prev.nodes, { id: `n-${Date.now()}`, x: nodeInput.canvasX, y: nodeInput.canvasY, label }] }));
    setNodeInput(null);
  };

  const confirmEdgeAdd = () => {
    if (!edgeWeightInput || !edgeStart) return;
    const weight = parseFloat(edgeWeightInput.value);
    if (!isNaN(weight) && weight > 0) {
      setGraph(prev => ({ ...prev, edges: [...prev.edges, { id: `e-${Date.now()}`, source: edgeStart, target: edgeWeightInput.targetId, weight }] }));
    }
    setEdgeStart(null); setEdgeWeightInput(null);
  };

  const handleInteractStart = (clientX: number, clientY: number, isTouch = false) => {
    if (nodeInput || edgeWeightInput) return;
    const coords = getCanvasCoords(clientX, clientY);
    const screen = getScreenCoords(clientX, clientY);
    const clickedNode = findNodeAt(coords.x, coords.y);

    if (clickedNode) {
      if (mode === "edit") setDraggedNode(clickedNode.id);
      else if (mode === "addEdge") {
        if (!edgeStart) { setEdgeStart(clickedNode.id); }
        else if (edgeStart !== clickedNode.id) {
          const exists = graph.edges.some(ed => (ed.source === edgeStart && ed.target === clickedNode.id) || (ed.source === clickedNode.id && ed.target === edgeStart));
          if (!exists) {
            const src = graph.nodes.find(n => n.id === edgeStart);
            const midScreenX = src ? (src.x + clickedNode.x) / 2 * transform.scale + transform.x : screen.x;
            const midScreenY = src ? (src.y + clickedNode.y) / 2 * transform.scale + transform.y : screen.y;
            setEdgeWeightInput({ screenX: midScreenX, screenY: midScreenY, targetId: clickedNode.id, value: "1" });
          } else setEdgeStart(null);
        } else setEdgeStart(null);
      } else if (mode === "setStart") setStartNode(clickedNode.id);
      else if (mode === "setGoal") setGoalNode(clickedNode.id);
    } else {
      if (mode === "addNode") {
        setNodeInput({ screenX: screen.x, screenY: screen.y, canvasX: coords.x, canvasY: coords.y, label: String.fromCharCode(65 + graph.nodes.length % 26) });
      } else {
        setIsDraggingCanvas(true);
      }
    }
  };

  const handleInteractMove = (clientX: number, clientY: number, movementX = 0, movementY = 0) => {
    const coords = getCanvasCoords(clientX, clientY);
    const screen = getScreenCoords(clientX, clientY);
    setMousePos(screen);
    setHoveredNode(findNodeAt(coords.x, coords.y)?.id ?? null);
    setHoveredEdge(findEdgeNear(coords.x, coords.y)?.id ?? null);
    if (draggedNode && mode === "edit") {
      setGraph(prev => ({ ...prev, nodes: prev.nodes.map(n => n.id === draggedNode ? { ...n, x: coords.x, y: coords.y } : n) }));
    } else if (isDraggingCanvas) {
      setTransform(prev => ({ ...prev, x: prev.x + movementX, y: prev.y + movementY }));
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 2) {
      e.preventDefault();
      const coords = getCanvasCoords(e.clientX, e.clientY);
      const node = findNodeAt(coords.x, coords.y);
      if (node) {
        if (mode === "edit") {
          setGraph(prev => ({ nodes: prev.nodes.filter(n => n.id !== node.id), edges: prev.edges.filter(ed => ed.source !== node.id && ed.target !== node.id) }));
          if (startNode === node.id) setStartNode(null);
          if (goalNode === node.id) setGoalNode(null);
        } else if (mode === "setStart") setStartNode(node.id);
        else if (mode === "setGoal") setGoalNode(node.id);
      } else {
        const edge = findEdgeNear(coords.x, coords.y);
        if (edge) {
          if (mode === "edit") setGraph(prev => ({ ...prev, edges: prev.edges.filter(ed => ed.id !== edge.id) }));
          else if (onToggleCongestion) onToggleCongestion(edge.id);
        }
      }
      return;
    }
    handleInteractStart(e.clientX, e.clientY);
  };

  const handleMouseMove = (e: React.MouseEvent) => handleInteractMove(e.clientX, e.clientY, e.movementX, e.movementY);
  const handleMouseUp = () => { setDraggedNode(null); setIsDraggingCanvas(false); };

  const handleWheel = (e: React.WheelEvent) => {
    const delta = e.deltaY * 0.001;
    setTransform(prev => {
      const ns = Math.max(0.1, Math.min(5, prev.scale - delta));
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return prev;
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      return { x: mx - (mx - prev.x) * (ns / prev.scale), y: my - (my - prev.y) * (ns / prev.scale), scale: ns };
    });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    if (e.touches.length === 1) {
      const t = e.touches[0];
      lastTouchRef.current = { x: t.clientX, y: t.clientY };
      handleInteractStart(t.clientX, t.clientY, true);
    } else if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastTouchRef.current = { x: (e.touches[0].clientX + e.touches[1].clientX) / 2, y: (e.touches[0].clientY + e.touches[1].clientY) / 2, dist: Math.sqrt(dx * dx + dy * dy) };
      setDraggedNode(null); setIsDraggingCanvas(false);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    e.preventDefault();
    if (!lastTouchRef.current) return;
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const dx = t.clientX - lastTouchRef.current.x;
      const dy = t.clientY - lastTouchRef.current.y;
      handleInteractMove(t.clientX, t.clientY, dx, dy);
      lastTouchRef.current = { x: t.clientX, y: t.clientY };
    } else if (e.touches.length === 2 && lastTouchRef.current.dist !== undefined) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const newDist = Math.sqrt(dx * dx + dy * dy);
      const scale = newDist / lastTouchRef.current.dist;
      const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const my = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect) {
        const px = mx - rect.left, py = my - rect.top;
        setTransform(prev => {
          const ns = Math.max(0.1, Math.min(5, prev.scale * scale));
          return { x: px - (px - prev.x) * (ns / prev.scale), y: py - (py - prev.y) * (ns / prev.scale), scale: ns };
        });
      }
      lastTouchRef.current = { x: mx, y: my, dist: newDist };
    }
  };

  const handleTouchEnd = () => { setDraggedNode(null); setIsDraggingCanvas(false); lastTouchRef.current = null; };

  const cursorStyle = mode === "addNode" ? "crosshair" : mode === "addEdge" ? (hoveredNode ? "pointer" : "crosshair") : mode === "setStart" || mode === "setGoal" ? "pointer" : draggedNode ? "grabbing" : hoveredNode || hoveredEdge ? "pointer" : "grab";
  const containerW = containerRef.current?.clientWidth ?? 400;

  return (
    <div ref={containerRef} className="w-full h-full relative select-none">
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp}
        onWheel={handleWheel} onContextMenu={e => e.preventDefault()}
        onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}
        style={{ cursor: cursorStyle, touchAction: "none" }}
        className="w-full h-full"
      />

      {nodeInput && (
        <div className="absolute z-20 flex flex-col gap-1" style={{ left: Math.min(nodeInput.screenX - 56, containerW - 130), top: Math.max(nodeInput.screenY - 40, 8) }}>
          <div className="text-xs text-muted-foreground mb-0.5 px-0.5 drop-shadow">Node label</div>
          <input autoFocus value={nodeInput.label} maxLength={4}
            onChange={e => setNodeInput(prev => prev ? { ...prev, label: e.target.value } : null)}
            onKeyDown={e => { e.stopPropagation(); if (e.key === "Enter") confirmNodeAdd(); if (e.key === "Escape") setNodeInput(null); }}
            className="w-28 bg-black/90 border border-primary/60 text-white text-sm px-2 py-1.5 rounded-md outline-none ring-1 ring-primary/50 shadow-[0_0_15px_rgba(124,58,237,0.3)]"
            placeholder="Label..." />
          <div className="flex gap-1">
            <button onClick={confirmNodeAdd} className="flex-1 bg-primary/80 text-white text-xs py-1 rounded hover:bg-primary">Add</button>
            <button onClick={() => setNodeInput(null)} className="flex-1 bg-white/10 text-white text-xs py-1 rounded hover:bg-white/20">Cancel</button>
          </div>
        </div>
      )}

      {edgeWeightInput && (
        <div className="absolute z-20 flex flex-col gap-1" style={{ left: Math.min(edgeWeightInput.screenX - 50, containerW - 120), top: Math.max(edgeWeightInput.screenY - 40, 8) }}>
          <div className="text-xs text-muted-foreground mb-0.5 px-0.5 drop-shadow">Edge weight</div>
          <input autoFocus type="number" min="0.1" step="0.5" value={edgeWeightInput.value}
            onChange={e => setEdgeWeightInput(prev => prev ? { ...prev, value: e.target.value } : null)}
            onKeyDown={e => { e.stopPropagation(); if (e.key === "Enter") confirmEdgeAdd(); if (e.key === "Escape") { setEdgeStart(null); setEdgeWeightInput(null); } }}
            className="w-24 bg-black/90 border border-primary/60 text-white text-sm px-2 py-1.5 rounded-md outline-none ring-1 ring-primary/50 shadow-[0_0_15px_rgba(124,58,237,0.3)]" />
          <div className="flex gap-1">
            <button onClick={confirmEdgeAdd} className="flex-1 bg-primary/80 text-white text-xs py-1 rounded hover:bg-primary">Add</button>
            <button onClick={() => { setEdgeStart(null); setEdgeWeightInput(null); }} className="flex-1 bg-white/10 text-white text-xs py-1 rounded hover:bg-white/20">Cancel</button>
          </div>
        </div>
      )}

      <div className="hidden md:block absolute bottom-3 right-3 text-xs text-white/20 pointer-events-none font-mono space-y-0.5">
        <div>Scroll: zoom  •  Drag: pan</div>
        <div>N/E/S/G: mode  •  Del: delete  •  Esc: cancel</div>
        <div>Right-click node: delete  •  Right-click edge: congestion</div>
      </div>

      {mode === "addEdge" && edgeStart && !edgeWeightInput && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-primary/90 text-white text-xs px-3 py-1.5 rounded-full shadow-lg pointer-events-none">
          Tap a second node to connect — Esc / tap to cancel
        </div>
      )}
    </div>
  );
});

export default GraphCanvas;
