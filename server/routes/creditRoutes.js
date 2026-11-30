import express from "express"
import protect from "../middlewares/authMiddleware.js"
import creditController from "../controllers/creditController.js"

const router = express.Router()

router.get("/packages" , protect.forUser , creditController.getCreditPackages)
router.get("/balance" , protect.forUser , creditController.getCreditBalance)
router.post("/request" , protect.forUser , creditController.requestCredits)
router.get("/requests" , protect.forUser , creditController.getMyRequests)






export default router 