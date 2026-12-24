import express from "express";
import cors from "cors";
import helmet from "helmet";
import env from "./config/env.js";
import { databaseMiddleware } from "./middleware/databaseMiddleware.js";
import { apiLimiter } from "./middleware/rateLimiters.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { stripeWebhook } from "./module/payment/controller.js";
import { uploadsDir } from "./module/upload/service.js";

import userRoutes from "./module/user/route.js";
import categoryRoutes from "./module/category/route.js";
import areaRoutes from "./module/area/route.js";
import operatorRoutes from "./module/operator/route.js";
import requestRoutes from "./module/request/route.js";
import paymentRoutes from "./module/payment/route.js";
import recyclingRoutes from "./module/recycling/route.js";
import recyclingCenterRoutes from "./module/recyclingCenter/route.js";
import notificationRoutes from "./module/notification/route.js";
import aiRoutes from "./module/ai/route.js";
import dashboardRoutes from "./module/dashboard/route.js";
import uploadRoutes from "./module/upload/route.js";

const app = express();

app.disable("x-powered-by");
if (env.isProduction) {
  app.set("trust proxy", 1);
}

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

app.use(
  cors({
    origin(origin, callback) {
      // Allow same-origin / server-to-server requests without an Origin header.
      if (!origin || env.corsOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Stripe webhooks need the raw request body for signature verification, so
// this route is registered before the JSON body parser.
app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  stripeWebhook
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));

// Locally stored uploads (last-resort fallback when Cloudinary/ImgBB cannot be used).
// helmet's crossOriginResourcePolicy is set to "cross-origin" above so the
// Next.js frontend on another port can display these images.
app.use(
  "/uploads",
  express.static(uploadsDir, {
    index: false,
    dotfiles: "deny",
    maxAge: "7d",
    fallthrough: true,
  })
);

// Health check does not require the database.
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "EcoCollect Smart Waste Collection & Recycling API",
    data: { status: "ok", version: "1.0.0" },
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "API is healthy",
    data: { status: "ok", uptime: Math.round(process.uptime()) },
  });
});

// Every business route requires a live database connection.
app.use("/api", apiLimiter, databaseMiddleware);

app.use("/api/users", userRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/areas", areaRoutes);
app.use("/api/operators", operatorRoutes);
app.use("/api/requests", requestRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/recycling", recyclingRoutes);
app.use("/api/recycling-centers", recyclingCenterRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/upload", uploadRoutes);

// Unknown API routes -> JSON 404.
app.use("/api", notFoundHandler);

// Centralized error handling.
app.use(errorHandler);

export default app;
