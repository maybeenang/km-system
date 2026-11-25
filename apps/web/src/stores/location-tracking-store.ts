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
  gestureInFlight: boolean;
  setState: (state: TrackingState) => void;
  setGestureInFlight: (inFlight: boolean) => void;
};

export const useLocationTrackingStore = create<LocationTrackingStore>(
  (set) => ({
    state: "inactive",
    gestureInFlight: false,
    setState: (state) => set({ state }),
    setGestureInFlight: (gestureInFlight) => set({ gestureInFlight }),
  }),
);
