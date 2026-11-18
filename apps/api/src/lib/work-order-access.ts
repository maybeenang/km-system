import { PERMISSIONS } from "@bengkel/shared";
import type { JwtUserPayload } from "../types/env";

type WorkOrderScope = {
  branchId: number;
  assignedTo: number | null;
  createdBy: number;
};

export function workOrderAccess(user: JwtUserPayload) {
  const superAdmin = user.roleName === "super-admin";
  const canViewAllBranches =
    superAdmin || user.permissions.includes(PERMISSIONS.BRANCH_VIEW_ALL);
  const canManage =
    superAdmin || user.permissions.includes(PERMISSIONS.WO_ASSIGN);
  const canViewTeam =
    canManage || user.permissions.includes(PERMISSIONS.WO_VIEW_ALL);
  const userId = Number(user.sub);
  const inScope = (workOrder: WorkOrderScope) =>
    canViewAllBranches || user.branchIds.includes(workOrder.branchId);
  const isOwn = (workOrder: WorkOrderScope) =>
    workOrder.assignedTo === userId || workOrder.createdBy === userId;
  return {
    userId,
    canViewAllBranches,
    canManage,
    canViewTeam,
    inScope,
    isOwn,
    canView: (workOrder: WorkOrderScope) =>
      inScope(workOrder) && (canViewTeam || isOwn(workOrder)),
    canEdit: (workOrder: WorkOrderScope) =>
      inScope(workOrder) && (canManage || isOwn(workOrder)),
  };
}
