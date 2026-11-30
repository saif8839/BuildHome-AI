
import express from "express";

import protect from "../middlewares/authMiddleware.js";

import blueprintController from "../controllers/blueprintController.js";

const router = express.Router();


// ==========================================
// CREATE BLUEPRINT
// Cost: Free
// ==========================================

router.post("/create",protect.forUser,blueprintController.createBlueprint);


// ==========================================
// GENERATE 2D BLUEPRINT
// Cost: 3 credits
// ==========================================

router.post("/:id/generate",protect.forUser,blueprintController.generateBlueprint);


// ==========================================
// UNLOCK 3D VISUALIZATION
// Cost: 2 additional credits
// ==========================================

router.post("/:id/unlock-3d",protect.forUser,blueprintController.unlock3DVisualization);


// ==========================================
// GET BLUEPRINT BY ID
// Cost: Free
// ==========================================

router.get("/:id",protect.forUser,blueprintController.getBlueprint);


export default router;
