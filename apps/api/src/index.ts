import { Hono } from "hono";
import { cors } from "hono/cors";
import { drizzle } from "drizzle-orm/d1";
import { permissions } from "./db/schema";
import authRoutes from "./routes/auth";
import branchesRoutes from "./routes/branches";
import clientsRoutes from "./routes/clients";
import rbacRoutes from "./routes/rbac";
import usersRoutes from "./routes/users";
import settingsRoutes from "./routes/settings";
import workOrdersRoutes from "./routes/work-orders";
import expensesRoutes from "./routes/expenses";
import auditLogsRoutes from "./routes/audit-logs";
import attendancesRoutes from "./routes/attendances";
import locationsRoutes from "./routes/locations";
import closingsRoutes from "./routes/closings";
import filesRoutes from "./routes/files";
import allocationRoutes from "./routes/allocations";
import type { AppEnv } from "./types/env";

export const app = new Hono<AppEnv>();

app.use(
  "*",
  cors({
    origin: (origin, c) => {
      const configured = (c.env as AppEnv["Bindings"]).ALLOWED_ORIGINS;
      const allowed = configured
        ? configured
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean)
        : ["http://localhost:5173"];
      return allowed.includes(origin) ? origin : null;
    },
    credentials: true,
  }),
);

app.get("/api/health", async (c) => {
  const db = drizzle(c.env.DB);
  const rows = await db.select().from(permissions);

  return c.json({
    ok: true,
    service: "@bengkel/api",
    permissionsCount: rows.length,
  });
});

app.route("/api/auth", authRoutes);
app.route("/api/branches", branchesRoutes);
app.route("/api/clients", clientsRoutes);
app.route("/api/rbac", rbacRoutes);
app.route("/api/users", usersRoutes);
app.route("/api/settings", settingsRoutes);
app.route("/api/work-orders", workOrdersRoutes);
app.route("/api/expenses", expensesRoutes);
app.route("/api/audit-logs", auditLogsRoutes);
app.route("/api/attendances", attendancesRoutes);
app.route("/api/locations", locationsRoutes);
app.route("/api/closings", closingsRoutes);
app.route("/api/allocations", allocationRoutes);
app.route("/api/files", filesRoutes);

export default app;
