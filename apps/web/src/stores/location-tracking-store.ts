import { create } from "zustand";

export type TrackingState =
  | "inactive"
  | "requesting"
  | "active"
  | "denied"
  | "unavailable"
  | "error"
  | "hidden";
type LocationTrackingStore = {
  state: TrackingState;
  setState: (state: TrackingState) => void;
};
export const useLocationTrackingStore = create<LocationTrackingStore>(
  (set) => ({
    state: "inactive",
    setState: (state) => set({ state }),
  }),
);
