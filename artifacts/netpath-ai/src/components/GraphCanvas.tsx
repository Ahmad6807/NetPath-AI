import { useEffect, useRef, useState, useCallback } from "react";
import { GraphData, SearchResult } from "@/lib/types";

interface GraphCanvasProps {
  graph: GraphData;
  setGraph: React.Dispatch<React.SetStateAction<GraphData>>;
  mode: "edit" | "addNode" | "addEdge" | "setStart" | "setGoal";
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
  grid: "rgba(255, 255, 255, 0.05)",
  node: {
    default: "#1a1a2e",
    border: "#4c4c6d",
    start: "#22c55e",
    goal: "#ef4444",
    text: "#ffffff"
  },
  edge: {
    default: "rgba(255, 255, 255, 0.2)",
    frontier: "#eab308",
    visited: "#a855f7",
    path: "#06b6d4",
    congested: "#f97316",
    text: "#a1a1aa"
  }
};

export default function GraphCanvas({
  graph,
  setGraph,
  mode,
  startNode,
  goalNode,
  setStartNode,
  setGoalNode,
  searchResult,
  historyIndex,
  onToggleCongestion
}: GraphCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const [isDraggingCanvas, setIsDraggingCanvas] = useState(false);
  const [draggedNode, setDraggedNode] = useState<string | null>(null);
  const [edgeStart, setEdgeStart] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);

  const getHistoryState = () => {
    if (!searchResult || historyIndex < 0) return null;
    return searchResult.history[Math.min(historyIndex, searchResult.history.length - 1)];
  };

  const draw = useCallback((ctx: CanvasRenderingContext2D, width: number, height: number) => {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(transform.x, transform.y);
    ctx.scale(transform.scale, transform.scale);

    // Draw Grid
    const gridSize = 50;
    const startX = -transform.x / transform.scale;
    const startY = -transform.y / transform.scale;
    const endX = startX + width / transform.scale;
    const endY = startY + height / transform.scale;

    ctx.fillStyle = COLORS.grid;
    for (let x = Math.floor(startX / gridSize) * gridSize; x < endX; x += gridSize) {
      for (let y = Math.floor(startY / gridSize) * gridSize; y < endY; y += gridSize) {
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const historyState = getHistoryState();
    const isFinalPath = searchResult && historyIndex >= searchResult.history.length - 1 && searchResult.found;

    // Draw Edges
    graph.edges.forEach(edge => {
      const source = graph.nodes.find(n => n.id === edge.source);
      const target = graph.nodes.find(n => n.id === edge.target);
      if (!source || !target) return;

      let strokeStyle = COLORS.edge.default;
      let lineWidth = 2;

      if (edge.weight >= 15) {
        strokeStyle = COLORS.edge.congested;
      }

      if (historyState) {
        const isPathEdge = isFinalPath && searchResult.path.includes(source.id) && searchResult.path.includes(target.id) &&
            Math.abs(searchResult.path.indexOf(source.id) - searchResult.path.indexOf(target.id)) === 1;

        if (isPathEdge) {
          strokeStyle = COLORS.edge.path;
          lineWidth = 4;
        }
      }

      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.lineTo(target.x, target.y);
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      if (strokeStyle !== COLORS.edge.default) {
        ctx.shadowColor = strokeStyle;
        ctx.shadowBlur = 10;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Weight label
      const midX = (source.x + target.x) / 2;
      const midY = (source.y + target.y) / 2;
      ctx.fillStyle = COLORS.bg;
      ctx.beginPath();
      ctx.arc(midX, midY, 12, 0, Math.PI * 2);
      ctx.fill();
      
      ctx.fillStyle = COLORS.edge.text;
      ctx.font = "12px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(edge.weight.toString(), midX, midY);
    });

    // Draw temporary edge if adding
    if (mode === "addEdge" && edgeStart) {
      const source = graph.nodes.find(n => n.id === edgeStart);
      if (source) {
        ctx.beginPath();
        ctx.moveTo(source.x, source.y);
        
        // Convert screen to canvas coords
        const canvasX = (mousePos.x - transform.x) / transform.scale;
        const canvasY = (mousePos.y - transform.y) / transform.scale;
        
        ctx.lineTo(canvasX, canvasY);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Draw Nodes
    graph.nodes.forEach(node => {
      ctx.beginPath();
      ctx.arc(node.x, node.y, 20, 0, Math.PI * 2);
      
      let fillStyle = COLORS.node.default;
      let strokeStyle = COLORS.node.border;
      let shadowColor = "transparent";

      if (node.id === startNode) {
        strokeStyle = COLORS.node.start;
        shadowColor = COLORS.node.start;
      } else if (node.id === goalNode) {
        strokeStyle = COLORS.node.goal;
        shadowColor = COLORS.node.goal;
      }

      if (historyState) {
        if (historyState.expanded === node.id) {
          fillStyle = "#ffffff"; // Flashing
          shadowColor = "#ffffff";
        } else if (isFinalPath && searchResult.path.includes(node.id)) {
          strokeStyle = COLORS.edge.path;
          shadowColor = COLORS.edge.path;
        } else if (historyState.visited.includes(node.id)) {
          strokeStyle = COLORS.edge.visited;
          shadowColor = COLORS.edge.visited;
        } else if (historyState.frontier.includes(node.id)) {
          strokeStyle = COLORS.edge.frontier;
          shadowColor = COLORS.edge.frontier;
        }
      }

      if (node.id === hoveredNode) {
        strokeStyle = "#ffffff";
      }

      ctx.fillStyle = fillStyle;
      ctx.fill();

      ctx.lineWidth = 3;
      ctx.strokeStyle = strokeStyle;
      ctx.shadowColor = shadowColor;
      ctx.shadowBlur = shadowColor !== "transparent" ? 15 : 0;
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = COLORS.node.text;
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(node.label, node.x, node.y);
    });

    ctx.restore();
  }, [graph, transform, mode, edgeStart, mousePos, startNode, goalNode, hoveredNode, getHistoryState, searchResult, historyIndex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    
    const render = () => {
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth;
        canvas.height = parent.clientHeight;
        draw(ctx, canvas.width, canvas.height);
      }
      animationFrameId = requestAnimationFrame(render);
    };
    render();

    return () => cancelAnimationFrame(animationFrameId);
  }, [draw]);

  const getCanvasCoords = (e: React.MouseEvent | MouseEvent | React.WheelEvent) => {
    if (!canvasRef.current) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left - transform.x) / transform.scale;
    const y = (e.clientY - rect.top - transform.y) / transform.scale;
    return { x, y };
  };

  const getScreenCoords = (e: React.MouseEvent) => {
    if (!canvasRef.current) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  };

  const findNodeAt = (x: number, y: number) => {
    return graph.nodes.find(n => {
      const dx = n.x - x;
      const dy = n.y - y;
      return Math.sqrt(dx * dx + dy * dy) < 22;
    });
  };

  const findEdgeNear = (x: number, y: number) => {
    return graph.edges.find(edge => {
      const source = graph.nodes.find(n => n.id === edge.source);
      const target = graph.nodes.find(n => n.id === edge.target);
      if (!source || !target) return false;
      const midX = (source.x + target.x) / 2;
      const midY = (source.y + target.y) / 2;
      return Math.sqrt((x - midX) ** 2 + (y - midY) ** 2) < 18;
    });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    const coords = getCanvasCoords(e);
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
        } else if (mode === "setStart") {
          setStartNode(clickedNode.id);
        } else if (mode === "setGoal") {
          setGoalNode(clickedNode.id);
        }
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
          // Create edge
          const weight = parseFloat(prompt("Enter edge weight:", "1") || "1");
          if (!isNaN(weight)) {
            setGraph(prev => ({
              ...prev,
              edges: [...prev.edges, {
                id: `e-${Date.now()}`,
                source: edgeStart,
                target: clickedNode.id,
                weight
              }]
            }));
          }
          setEdgeStart(null);
        }
      } else if (mode === "setStart") {
        setStartNode(clickedNode.id);
      } else if (mode === "setGoal") {
        setGoalNode(clickedNode.id);
      }
    } else {
      if (mode === "addNode") {
        const label = prompt("Enter node label:", String.fromCharCode(65 + graph.nodes.length % 26));
        if (label) {
          setGraph(prev => ({
            ...prev,
            nodes: [...prev.nodes, {
              id: `n-${Date.now()}`,
              x: coords.x,
              y: coords.y,
              label
            }]
          }));
        }
      } else {
        setIsDraggingCanvas(true);
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const coords = getCanvasCoords(e);
    setMousePos(getScreenCoords(e));

    const hover = findNodeAt(coords.x, coords.y);
    setHoveredNode(hover ? hover.id : null);

    if (draggedNode && mode === "edit") {
      setGraph(prev => ({
        ...prev,
        nodes: prev.nodes.map(n => n.id === draggedNode ? { ...n, x: coords.x, y: coords.y } : n)
      }));
    } else if (isDraggingCanvas) {
      setTransform(prev => ({
        ...prev,
        x: prev.x + e.movementX,
        y: prev.y + e.movementY
      }));
    }
  };

  const handleMouseUp = () => {
    setDraggedNode(null);
    setIsDraggingCanvas(false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    const zoomSensitivity = 0.001;
    const delta = e.deltaY * zoomSensitivity;
    
    setTransform(prev => {
      const newScale = Math.max(0.1, Math.min(5, prev.scale - delta));
      // Zoom towards mouse
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return prev;
      
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      
      const newX = mouseX - (mouseX - prev.x) * (newScale / prev.scale);
      const newY = mouseY - (mouseY - prev.y) * (newScale / prev.scale);
      
      return { x: newX, y: newY, scale: newScale };
    });
  };

  return (
    <canvas
      ref={canvasRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
      onContextMenu={(e) => e.preventDefault()}
      className="w-full h-full cursor-crosshair"
    />
  );
}
