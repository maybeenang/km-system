import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const branches = pgTable("branches", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .defaultNow()
    .notNull(),
});

/** Each row starts a branch configuration for a calendar month. */
export const allocationConfigs = pgTable(
  "allocation_configs",
  {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    period: text("period").notNull(),
    definition: text("definition").notNull(),
    revision: integer("revision").notNull().default(1),
    updatedBy: integer("updated_by")
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("allocation_configs_branch_period_idx").on(
      t.branchId,
      t.period,
    ),
  ],
);

export const allocationSnapshots = pgTable("allocation_snapshots", {
  closingId: integer("closing_id")
    .primaryKey()
    .references(() => monthlyClosings.id),
  definition: text("definition").notNull(),
  result: text("result").notNull(),
  version: integer("version").notNull().default(1),
  configId: integer("config_id"),
  configPeriod: text("config_period"),
  configRevision: integer("config_revision"),
});

export const clients = pgTable("clients", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  showroomName: text("showroom_name"),
  phone: text("phone"),
  address: text("address"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .defaultNow()
    .notNull(),
});

export const roles = pgTable("roles", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
});

export const permissions = pgTable("permissions", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: integer("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: integer("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })],
);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  username: text("username").notNull().unique(),
  phone: text("phone"),
  passwordHash: text("password_hash").notNull(),
  email: text("email"),
  tokenVersion: integer("token_version").notNull().default(0),
  roleId: integer("role_id")
    .notNull()
    .references(() => roles.id),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .defaultNow()
    .notNull(),
});

export const passwordChangeChallenges = pgTable(
  "password_change_challenges",
  {
    userId: integer("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    passwordHashAtIssue: text("password_hash_at_issue"),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
    sentAt: bigint("sent_at", { mode: "number" }).notNull(),
    attempts: integer("attempts").notNull().default(0),
  },
);

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
  },
  (t) => [index("auth_sessions_expires_at_idx").on(t.expiresAt)],
);

export const passwordRecoveryRateLimits = pgTable(
  "password_recovery_rate_limits",
  {
    key: text("key").primaryKey(),
    windowStart: bigint("window_start", { mode: "number" }).notNull(),
    attempts: integer("attempts").notNull(),
  },
);

export const userPermissions = pgTable(
  "user_permissions",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    permissionId: integer("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.permissionId] })],
);

export const userBranches = pgTable(
  "user_branches",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.branchId] })],
);

export const workOrders = pgTable(
  "work_orders",
  {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    clientId: integer("client_id").references(() => clients.id),
    createdBy: integer("created_by")
      .notNull()
      .references(() => users.id),
    requestKey: text("request_key"),
    requestHash: text("request_hash"),
    assignedTo: integer("assigned_to").references(() => users.id, {
      onDelete: "set null",
    }),
    closingId: integer("closing_id").references(() => monthlyClosings.id, {
      onDelete: "set null",
    }),
    plateNumber: text("plate_number"),
    vehicleInfo: text("vehicle_info"),
    description: text("description"),
    totalAmount: bigint("total_amount", { mode: "number" })
      .default(0)
      .notNull(),
    paymentStatus: text("payment_status", { enum: ["NA", "HUTANG", "LUNAS"] })
      .default("NA")
      .notNull(),
    closingPaymentStatus: text("closing_payment_status", {
      enum: ["NA", "HUTANG", "LUNAS"],
    }),
    workStatus: text("work_status", {
      enum: ["PENDING", "ASSIGNED", "DOING", "REJECTED", "DONE"],
    })
      .default("PENDING")
      .notNull(),
    rejectReason: text("reject_reason"),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "string",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("work_orders_creator_request_key_idx").on(
      t.createdBy,
      t.requestKey,
    ),
    index("work_orders_branch_status_payment_idx").on(
      t.branchId,
      t.workStatus,
      t.paymentStatus,
      t.totalAmount,
    ),
    index("work_orders_branch_status_id_idx").on(
      t.branchId,
      t.workStatus,
      t.id,
    ),
    index("work_orders_branch_status_completed_idx").on(
      t.branchId,
      t.workStatus,
      t.completedAt,
    ),
    index("work_orders_branch_id_idx").on(t.branchId, t.id),
    index("work_orders_assigned_status_completed_idx").on(
      t.assignedTo,
      t.workStatus,
      t.completedAt,
    ),
    index("work_orders_client_id_idx").on(t.clientId, t.id),
    index("work_orders_closing_id_idx").on(t.closingId),
  ],
);

export const storageBlobs = pgTable("storage_blobs", {
  key: text("key").primaryKey(),
  mimeType: text("mime_type").notNull(),
  data: text("data").notNull(),
  sizeBytes: integer("size_bytes").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .defaultNow()
    .notNull(),
});

export const closingWorkOrderSnapshots = pgTable(
  "closing_work_order_snapshots",
  {
    workOrderId: integer("work_order_id")
      .primaryKey()
      .references(() => workOrders.id),
    closingId: integer("closing_id")
      .notNull()
      .references(() => monthlyClosings.id),
    clientId: integer("client_id"),
    clientName: text("client_name"),
    showroomName: text("showroom_name"),
    plateNumber: text("plate_number"),
    vehicleInfo: text("vehicle_info"),
    description: text("description"),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "string",
    }),
    amount: bigint("amount", { mode: "number" }).notNull(),
    paymentStatus: text("payment_status", {
      enum: ["NA", "HUTANG", "LUNAS"],
    }).notNull(),
  },
  (t) => [
    index("closing_wo_snapshots_closing_payment_idx").on(
      t.closingId,
      t.paymentStatus,
    ),
  ],
);

export const workOrderPhotos = pgTable(
  "work_order_photos",
  {
    id: serial("id").primaryKey(),
    workOrderId: integer("work_order_id")
      .notNull()
      .references(() => workOrders.id, { onDelete: "cascade" }),
    type: text("type", { enum: ["BEFORE", "AFTER"] }).notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").default("image/jpeg").notNull(),
    sizeBytes: integer("size_bytes").default(0).notNull(),
    uploadedBy: integer("uploaded_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("work_order_photos_wo_type_idx").on(t.workOrderId, t.type),
    index("work_order_photos_storage_key_idx").on(t.storageKey),
  ],
);

export const expenses = pgTable(
  "expenses",
  {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    createdBy: integer("created_by")
      .notNull()
      .references(() => users.id),
    requestKey: text("request_key"),
    requestHash: text("request_hash"),
    workOrderId: integer("work_order_id").references(() => workOrders.id, {
      onDelete: "set null",
    }),
    closingId: integer("closing_id").references(() => monthlyClosings.id, {
      onDelete: "set null",
    }),
    type: text("type", { enum: ["INCOME", "EXPENSE"] })
      .default("EXPENSE")
      .notNull(),
    title: text("title").notNull(),
    amount: bigint("amount", { mode: "number" }).notNull(),
    notes: text("notes"),
    category: text("category"),
    transactionDate: text("transaction_date"),
    receiptKey: text("receipt_key"),
    closingClientName: text("closing_client_name"),
    closingShowroomName: text("closing_showroom_name"),
    closingPlateNumber: text("closing_plate_number"),
    closingVehicleInfo: text("closing_vehicle_info"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("expenses_creator_request_key_idx").on(
      t.createdBy,
      t.requestKey,
    ),
    uniqueIndex("expenses_wo_income_unique_idx")
      .on(t.workOrderId)
      .where(sql`${t.workOrderId} IS NOT NULL AND ${t.type} = 'INCOME'`),
    index("expenses_branch_date_idx").on(
      t.branchId,
      t.transactionDate,
      t.createdAt,
    ),
    index("expenses_closing_branch_idx").on(t.closingId, t.branchId),
    index("expenses_work_order_id_idx").on(t.workOrderId),
  ],
);

export const settingKeys = pgTable("setting_keys", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  label: text("label").notNull(),
  type: text("type", { enum: ["boolean", "string", "number", "json"] })
    .default("string")
    .notNull(),
  group: text("group").default("general").notNull(),
  defaultValue: text("default_value"),
  description: text("description"),
  isSystem: boolean("is_system").default(false).notNull(),
  isLocked: boolean("is_locked").default(false).notNull(),
});

export const settingValues = pgTable(
  "setting_values",
  {
    id: serial("id").primaryKey(),
    settingKeyId: integer("setting_key_id")
      .notNull()
      .references(() => settingKeys.id, { onDelete: "cascade" }),
    branchId: integer("branch_id").references(() => branches.id, {
      onDelete: "cascade",
    }),
    value: text("value").notNull(),
    updatedBy: integer("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("setting_values_key_branch_idx").on(t.settingKeyId, t.branchId),
    uniqueIndex("setting_values_key_global_idx")
      .on(t.settingKeyId)
      .where(sql`${t.branchId} IS NULL`),
  ],
);

export const monthlyClosings = pgTable(
  "monthly_closings",
  {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    branchNameSnapshot: text("branch_name_snapshot"),
    detailSnapshotVersion: integer("detail_snapshot_version")
      .notNull()
      .default(0),
    period: text("period").notNull(),
    totalJobs: integer("total_jobs").default(0).notNull(),
    totalIncome: bigint("total_income", { mode: "number" })
      .default(0)
      .notNull(),
    totalExpense: bigint("total_expense", { mode: "number" })
      .default(0)
      .notNull(),
    netProfit: bigint("net_profit", { mode: "number" }).default(0).notNull(),
    closedBy: integer("closed_by")
      .notNull()
      .references(() => users.id),
    closedAt: timestamp("closed_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("monthly_closings_branch_period_idx").on(t.branchId, t.period),
  ],
);

export const automaticClosingJobs = pgTable(
  "automatic_closing_jobs",
  {
    id: serial("id").primaryKey(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    period: text("period").notNull(),
    status: text("status", { enum: ["PENDING", "DONE"] })
      .notNull()
      .default("PENDING"),
    lastError: text("last_error"),
    lastAttemptAt: timestamp("last_attempt_at", {
      withTimezone: true,
      mode: "string",
    }),
  },
  (t) => [
    uniqueIndex("automatic_closing_jobs_branch_period_idx").on(
      t.branchId,
      t.period,
    ),
  ],
);

export const automaticClosingConfig = pgTable("automatic_closing_config", {
  id: integer("id").primaryKey(),
  startPeriod: text("start_period").notNull(),
});

export const attendances = pgTable(
  "attendances",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    status: text("status", {
      enum: ["CHECKED_IN", "PAUSED", "CHECKED_OUT"],
    })
      .default("CHECKED_IN")
      .notNull(),
    checkedInAt: timestamp("checked_in_at", {
      withTimezone: true,
      mode: "string",
    })
      .defaultNow()
      .notNull(),
    checkedOutAt: timestamp("checked_out_at", {
      withTimezone: true,
      mode: "string",
    }),
  },
  (t) => [
    index("attendances_user_status_id_idx").on(t.userId, t.status, t.id),
    index("attendances_branch_user_id_idx").on(t.branchId, t.userId, t.id),
  ],
);

export const locationLogs = pgTable(
  "location_logs",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    attendanceId: integer("attendance_id")
      .notNull()
      .references(() => attendances.id, { onDelete: "cascade" }),
    lat: text("lat").notNull(),
    lng: text("lng").notNull(),
    recordedAt: timestamp("recorded_at", {
      withTimezone: true,
      mode: "string",
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("location_logs_attendance_id_idx").on(t.attendanceId, t.id),
    index("location_logs_user_recorded_idx").on(t.userId, t.recordedAt),
  ],
);

export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: integer("entity_id"),
  payload: text("payload"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .defaultNow()
    .notNull(),
});
