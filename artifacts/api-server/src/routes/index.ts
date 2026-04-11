import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import graphsRouter from "./graphs";
import algorithmsRouter from "./algorithms";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(graphsRouter);
router.use(algorithmsRouter);

export default router;
