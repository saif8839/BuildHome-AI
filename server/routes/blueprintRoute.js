import express from "express";

import protect from "../middlewares/authMiddleware.js";

import blueprintController from "../controllers/blueprintController.js";


const router = express.Router();


// ==========================================
// CREATE BLUEPRINT
// ==========================================

// Creates blueprint requirements, calculates
// geometry and checks preliminary feasibility.
// Does not consume AI credits.

router.post("/create",protect.forUser,blueprintController.createBlueprint);


// ==========================================
// GENERATE BLUEPRINT
// ==========================================

// Generates, validates, corrects and optimizes
// the blueprint before saving it to MongoDB.

router.post("/:id/generate", protect.forUser, blueprintController.generateBlueprint);


// ==========================================
// GET BLUEPRINT BY ID
// ==========================================

// Retrieves an existing blueprint and its
// generation reports without calling AI.

router.get("/:id", protect.forUser, blueprintController.getBlueprint);


export default router;