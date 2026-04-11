import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, savedGraphsTable } from "@workspace/db";
import { SaveGraphBody, GetGraphParams, DeleteGraphParams } from "@workspace/api-zod";
import { requireAuth, type AuthRequest } from "../middlewares/auth";

const router: IRouter = Router();

router.get("/user/graphs", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const graphs = await db
    .select()
    .from(savedGraphsTable)
    .where(eq(savedGraphsTable.userId, req.userId!))
    .orderBy(savedGraphsTable.createdAt);

  res.json(graphs.map(g => ({
    id: g.id,
    graphName: g.graphName,
    graphData: g.graphData,
    createdAt: g.createdAt,
  })));
});

router.post("/user/graphs", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = SaveGraphBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [graph] = await db.insert(savedGraphsTable).values({
    userId: req.userId!,
    graphName: parsed.data.graphName,
    graphData: parsed.data.graphData as Record<string, unknown>,
  }).returning();

  req.log.info({ graphId: graph.id, userId: req.userId }, "Graph saved");
  res.status(201).json({
    id: graph.id,
    graphName: graph.graphName,
    graphData: graph.graphData,
    createdAt: graph.createdAt,
  });
});

router.get("/user/graphs/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetGraphParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [graph] = await db
    .select()
    .from(savedGraphsTable)
    .where(and(
      eq(savedGraphsTable.id, params.data.id),
      eq(savedGraphsTable.userId, req.userId!)
    ));

  if (!graph) {
    res.status(404).json({ error: "Graph not found" });
    return;
  }

  res.json({
    id: graph.id,
    graphName: graph.graphName,
    graphData: graph.graphData,
    createdAt: graph.createdAt,
  });
});

router.delete("/user/graphs/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = DeleteGraphParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [deleted] = await db
    .delete(savedGraphsTable)
    .where(and(
      eq(savedGraphsTable.id, params.data.id),
      eq(savedGraphsTable.userId, req.userId!)
    ))
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "Graph not found" });
    return;
  }

  req.log.info({ graphId: params.data.id, userId: req.userId }, "Graph deleted");
  res.json({ message: "Graph deleted successfully" });
});

export default router;
