export const PERMISSIONS = {
  WO_CREATE: "wo-create",
  WO_ASSIGN: "wo-assign",
  WO_VIEW_ALL: "wo-view_all",
  WO_EDIT_PRICE: "wo-edit_price",
  WO_VIEW_PRICE: "wo-view_price",
  WO_STATUS_HUTANG: "wo-status_hutang",
  WO_STATUS_LUNAS: "wo-status_lunas",
  WO_BULK_PAYMENT: "wo-bulk_payment",
  WO_DELETE: "wo-delete",
  EXP_CREATE: "exp-create",
  EXP_VIEW_ALL: "exp-view_all",
  REPORT_VIEW_PROFIT: "report-view_profit",
  BRANCH_VIEW_ALL: "branch-view_all",
  LOCATION_VIEW: "location-view",
  CMS_MANAGE_ACCESS: "cms-manage_access",
} as const;

export type PermissionSlug = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
