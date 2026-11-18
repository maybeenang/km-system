import { z } from "zod";

const coordinate = (min: number, max: number) =>
  z
    .union([z.number(), z.string().trim().min(1)])
    .pipe(z.coerce.number().finite().min(min).max(max));
export const locationInputSchema = z.object({
  lat: coordinate(-90, 90),
  lng: coordinate(-180, 180),
});

export type EmployeeLocation = {
  id: number;
  userId: number;
  userName: string;
  branchId: number;
  status: "CHECKED_IN" | "PAUSED" | "CHECKED_OUT";
  lat: string | null;
  lng: string | null;
  recordedAt: string | null;
};

export type LocationPoint = {
  id: number;
  lat: string;
  lng: string;
  recordedAt: string;
};
