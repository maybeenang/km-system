import { api } from "@/lib/api";

export type Attendance = {
  id: number;
  userId: number;
  branchId: number;
  status: "CHECKED_IN" | "PAUSED" | "CHECKED_OUT";
  checkedInAt: string;
  checkedOutAt: string | null;
};

export const attendanceService = {
  getMe: () =>
    api
      .get<{ data: Attendance | null }>("/api/attendances/me")
      .then((r) => r.data.data),
  checkIn: (branchId: number) =>
    api
      .post<{ data: Attendance }>("/api/attendances/check-in", { branchId })
      .then((r) => r.data.data),
  pause: () =>
    api
      .post<{ data: Attendance }>("/api/attendances/pause")
      .then((r) => r.data.data),
  checkOut: () =>
    api
      .post<{ data: Attendance }>("/api/attendances/check-out")
      .then((r) => r.data.data),
};
