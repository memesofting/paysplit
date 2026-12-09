import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import {
  getKycStatusController,
  startKycController,
} from "./kyc.controller.js";

const kycRouter = Router();

kycRouter.post("/start", authenticate, startKycController);
kycRouter.get("/status", authenticate, getKycStatusController);

export default kycRouter;
