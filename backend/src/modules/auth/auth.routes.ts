import { Router } from "express";
import {
    loginController,
    logoutController,
    meController,
    registerController,
    resendVerificationController,
    verifyEmailController,
} from "./auth.controller.js";
import { authenticate } from "../../middleware/authenticate.js";

const authRouter = Router();

authRouter.post("/register", registerController);
authRouter.post("/verify-email", verifyEmailController);
authRouter.post("/resend-verification", resendVerificationController);
authRouter.post("/login", loginController);
authRouter.post("/logout", authenticate, logoutController);
authRouter.get("/me", authenticate, meController);

export default authRouter;
