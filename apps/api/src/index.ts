import { Hono } from "hono";
import { cors } from "hono/cors";
import { createRequestDb, getPgErrorCode } from "./db/client";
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
import allocationRoutes from "./routes/allocations";
import filesRoutes from "./routes/files";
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

app.use("*", async (c, next) => {
  if (c.env.__TEST_DB) {
    c.set("db", c.env.__TEST_DB);
    await next();
    return;
  }
  const { db, close } = createRequestDb(c.env);
  c.set("db", db);
  try {
    await next();
  } finally {
    await close();
  }
});

app.get("/api/health", async (c) => {
  const rows = await c.get("db").select().from(permissions);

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

app.onError((err, c) => {
  console.error(err);
  const code = getPgErrorCode(err);
  if (
    code &&
    ["53300", "57P01", "57P02", "57P03", "08001", "08006"].includes(code)
  ) {
    return c.json(
      {
        error:
          "Koneksi database sedang sibuk atau terputus. Coba lagi sesaat.",
      },
      503,
    );
  }
  return c.json({ error: "Terjadi kesalahan pada server." }, 500);
});

export default app;
