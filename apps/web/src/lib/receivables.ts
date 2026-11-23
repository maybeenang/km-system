import type { ReceivableGroup } from "@bengkel/shared";

export function mergeClientGroups(
  pages: ReceivableGroup[][],
): ReceivableGroup[] {
  const groups = new Map<number | null, ReceivableGroup>();
  for (const page of pages) {
    for (const group of page) {
      const existing = groups.get(group.clientId);
      if (existing) {
        existing.workOrders.push(...group.workOrders);
        existing.count = group.count;
        existing.total = group.total;
      } else {
        groups.set(group.clientId, {
          ...group,
          workOrders: [...group.workOrders],
        });
      }
    }
  }
  return [...groups.values()];
}
