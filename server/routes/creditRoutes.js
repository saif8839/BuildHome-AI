import express from "express"
import protect from "../middlewares/authMiddleware.js"
import creditController from "../controllers/creditController.js"

const router = express.Router()

router.get("/package" , protect.forUser , creditController.getCreditPackages)

export default router 