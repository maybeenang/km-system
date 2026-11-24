import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const branches = sqliteTable("branches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
});

/** Each row starts a branch configuration for a calendar month. */
export const allocationConfigs = sqliteTable(
  "allocation_configs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    period: text("period").notNull(),
    definition: text("definition").notNull(),
    revision: integer("revision").notNull().default(1),
    updatedBy: integer("updated_by")
      .notNull()
      .references(() => users.id),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("allocation_configs_branch_period_idx").on(
      t.branchId,
      t.period,
    ),
  ],
);

export const allocationSnapshots = sqliteTable("allocation_snapshots", {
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

export const clients = sqliteTable("clients", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  showroomName: text("showroom_name"),
  phone: text("phone"),
  address: text("address"),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
});

export const roles = sqliteTable("roles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  description: text("description"),
});

export const permissions = sqliteTable("permissions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  description: text("description"),
});

export const rolePermissions = sqliteTable(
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

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  username: text("username").notNull().unique(),
  phone: text("phone"),
  passwordHash: text("password_hash").notNull(),
  email: text("email"),
  tokenVersion: integer("token_version").notNull().default(0),
  roleId: integer("role_id")
    .notNull()
    .references(() => roles.id),
  isActive: integer("is_active", { mode: "boolean" }).default(true).notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
});

export const passwordChangeChallenges = sqliteTable(
  "password_change_challenges",
  {
    userId: integer("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    passwordHashAtIssue: text("password_hash_at_issue"),
    expiresAt: integer("expires_at").notNull(),
    sentAt: integer("sent_at").notNull(),
    attempts: integer("attempts").notNull().default(0),
  },
);

export const authSessions = sqliteTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("auth_sessions_expires_at_idx").on(t.expiresAt)],
);

export const passwordRecoveryRateLimits = sqliteTable(
  "password_recovery_rate_limits",
  {
    key: text("key").primaryKey(),
    windowStart: integer("window_start").notNull(),
    attempts: integer("attempts").notNull(),
  },
);

export const userPermissions = sqliteTable(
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

export const userBranches = sqliteTable(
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

export const workOrders = sqliteTable(
  "work_orders",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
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
    totalAmount: integer("total_amount").default(0).notNull(),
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
    completedAt: text("completed_at"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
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

export const storageBlobs = sqliteTable("storage_blobs", {
  key: text("key").primaryKey(),
  mimeType: text("mime_type").notNull(),
  data: text("data").notNull(), // base64
  sizeBytes: integer("size_bytes").default(0).notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
});

export const closingWorkOrderSnapshots = sqliteTable(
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
    completedAt: text("completed_at"),
    amount: integer("amount").notNull(),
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

export const workOrderPhotos = sqliteTable(
  "work_order_photos",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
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
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (t) => [
    index("work_order_photos_wo_type_idx").on(t.workOrderId, t.type),
    index("work_order_photos_storage_key_idx").on(t.storageKey),
  ],
);

export const expenses = sqliteTable(
  "expenses",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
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
    amount: integer("amount").notNull(),
    notes: text("notes"),
    category: text("category"),
    transactionDate: text("transaction_date"),
    receiptKey: text("receipt_key"),
    closingClientName: text("closing_client_name"),
    closingShowroomName: text("closing_showroom_name"),
    closingPlateNumber: text("closing_plate_number"),
    closingVehicleInfo: text("closing_vehicle_info"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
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

export const settingKeys = sqliteTable("setting_keys", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull().unique(),
  label: text("label").notNull(),
  type: text("type", { enum: ["boolean", "string", "number", "json"] })
    .default("string")
    .notNull(),
  group: text("group").default("general").notNull(),
  defaultValue: text("default_value"),
  description: text("description"),
  isSystem: integer("is_system", { mode: "boolean" }).default(false).notNull(),
  isLocked: integer("is_locked", { mode: "boolean" }).default(false).notNull(),
});

export const settingValues = sqliteTable(
  "setting_values",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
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
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (t) => [
    uniqueIndex("setting_values_key_branch_idx").on(t.settingKeyId, t.branchId),
  ],
);

export const monthlyClosings = sqliteTable(
  "monthly_closings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    branchNameSnapshot: text("branch_name_snapshot"),
    detailSnapshotVersion: integer("detail_snapshot_version")
      .notNull()
      .default(0),
    period: text("period").notNull(),
    totalJobs: integer("total_jobs").default(0).notNull(),
    totalIncome: integer("total_income").default(0).notNull(),
    totalExpense: integer("total_expense").default(0).notNull(),
    netProfit: integer("net_profit").default(0).notNull(),
    closedBy: integer("closed_by")
      .notNull()
      .references(() => users.id),
    closedAt: text("closed_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (t) => [
    uniqueIndex("monthly_closings_branch_period_idx").on(t.branchId, t.period),
  ],
);

export const automaticClosingJobs = sqliteTable(
  "automatic_closing_jobs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    period: text("period").notNull(),
    status: text("status", { enum: ["PENDING", "DONE"] })
      .notNull()
      .default("PENDING"),
    lastError: text("last_error"),
    lastAttemptAt: text("last_attempt_at"),
  },
  (t) => [
    uniqueIndex("automatic_closing_jobs_branch_period_idx").on(
      t.branchId,
      t.period,
    ),
  ],
);

export const automaticClosingConfig = sqliteTable("automatic_closing_config", {
  id: integer("id").primaryKey(),
  startPeriod: text("start_period").notNull(),
});

export const attendances = sqliteTable(
  "attendances",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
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
    checkedInAt: text("checked_in_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    checkedOutAt: text("checked_out_at"),
  },
  (t) => [
    index("attendances_user_status_id_idx").on(t.userId, t.status, t.id),
    index("attendances_branch_user_id_idx").on(t.branchId, t.userId, t.id),
  ],
);

export const locationLogs = sqliteTable(
  "location_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    attendanceId: integer("attendance_id")
      .notNull()
      .references(() => attendances.id, { onDelete: "cascade" }),
    lat: text("lat").notNull(),
    lng: text("lng").notNull(),
    recordedAt: text("recorded_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (t) => [
    index("location_logs_attendance_id_idx").on(t.attendanceId, t.id),
    index("location_logs_user_recorded_idx").on(t.userId, t.recordedAt),
  ],
);

export const auditLogs = sqliteTable("audit_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").references(() => users.id),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: integer("entity_id"),
  payload: text("payload"),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
});
