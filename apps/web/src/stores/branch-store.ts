import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type BranchState = {
  selections: Record<number, number | "all">;
  select: (userId: number, branchId: number | "all") => void;
};

// A blocked or full browser store must not prevent switching branches.
const safeStorage = {
  getItem: (key: string) => { try { return localStorage.getItem(key); } catch { return null; } },
  setItem: (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* in-memory selection still works */ } },
  removeItem: (key: string) => { try { localStorage.removeItem(key); } catch { /* storage may be unavailable */ } },
};

export const useBranchStore = create<BranchState>()(
  persist(
    (set) => ({
      selections: {},
      select: (userId, branchId) =>
        set((state) => ({ selections: { ...state.selections, [userId]: branchId } })),
    }),
    { name: "bengkel-active-branches", storage: createJSONStorage(() => safeStorage), partialize: (state) => ({ selections: state.selections }) },
  ),
);
