import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireFinancialKyc } from "../../middleware/requireFinancialKyc.js";
import { getVirtualAccountController, requestVirtualAccountController } from "./payment.controller.js";

const paymentRouter = Router();

paymentRouter.post("/virtual-account", authenticate, requireFinancialKyc, requestVirtualAccountController);
paymentRouter.get("/virtual-account", authenticate, getVirtualAccountController);

export default paymentRouter;
