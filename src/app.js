
import express from "express";
import cookieParser from "cookie-parser";

import authRoutes from "./modules/auth/auth.routes.js";
import { errorHandler } from "./middlewares/error.middleware.js";

const app = express();

app.use(express.json());
app.use(cookieParser());

app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Salary Management API is running",
  });
});

app.use("/api/v1/auth", authRoutes);

// Keep error handler after all routes
app.use(errorHandler);

export default app;
