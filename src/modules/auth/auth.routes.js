
import { Router } from "express";
import { rateLimit } from "express-rate-limit";

import { login } from "./auth.controller.js";
import { loginSchema } from "./auth.validation.js";
import { validate } from "../../middlewares/validate.middleware.js";

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

router.post(
  "/login",
  loginLimiter,
  validate(loginSchema),
  login
);

export default router;
