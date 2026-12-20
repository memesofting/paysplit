import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireFinancialKyc } from "../../middleware/requireFinancialKyc.js";
import {
  getVirtualAccountController,
  requestVirtualAccountController,
  listBeneficiariesController,
  createBeneficiaryController,
  deleteBeneficiaryController,
  listSplitRulesController,
  createSplitRuleController,
  updateSplitRuleController,
  deleteSplitRuleController,
} from "./payment.controller.js";

const paymentRouter = Router();

paymentRouter.post("/virtual-account", authenticate, requireFinancialKyc, requestVirtualAccountController);
paymentRouter.get("/virtual-account", authenticate, getVirtualAccountController);

paymentRouter.get("/beneficiaries", authenticate, listBeneficiariesController);
paymentRouter.post("/beneficiaries", authenticate, createBeneficiaryController);
paymentRouter.delete("/beneficiaries/:id", authenticate, deleteBeneficiaryController);

paymentRouter.get("/split-rules", authenticate, listSplitRulesController);
paymentRouter.post("/split-rules", authenticate, createSplitRuleController);
paymentRouter.patch("/split-rules/:id", authenticate, updateSplitRuleController);
paymentRouter.delete("/split-rules/:id", authenticate, deleteSplitRuleController);

export default paymentRouter;