import { Router } from "express";
// ↓ copy these two imports from validationRoutes.ts so the paths match yours
import { requireAuth } from "../middleware/authMiddleware";
import { requireQuestlineOwnership } from "../middleware/questlineOwnership";
import {
  runAnalysis,
  runDeadlockSearch,
} from "../controllers/analysisController";

const router = Router({ mergeParams: true });

router.use(requireAuth);
router.use(requireQuestlineOwnership);
router.get("/deadlocks", runDeadlockSearch);
router.get("/", runAnalysis);

export default router;
