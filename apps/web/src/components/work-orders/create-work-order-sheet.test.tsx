import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import { CreateWorkOrderSheet } from "./create-work-order-sheet";

const fixture = vi.hoisted(() => ({
  mutate: vi.fn(),
  branches: [{ id: 1, name: "Pusat" }],
  attendanceStatus: "CHECKED_IN" as "CHECKED_IN" | "PAUSED" | "CHECKED_OUT",
}));

vi.mock("@/hooks/use-clients", () => ({
  useClientsInfiniteQuery: () => ({
    data: { pages: [{ data: [{ id: 1, name: "Budi", showroomName: null }] }] },
  }),
  useBranchMembersQuery: () => ({
    data: [{ id: 2, name: "Rendi", isCheckedIn: true }],
    isLoading: false,
    isError: false,
  }),
}));

vi.mock("@/hooks/use-home", () => ({
  useAttendanceMeQuery: () => ({
    data:
      fixture.attendanceStatus === "CHECKED_OUT"
        ? null
        : { status: fixture.attendanceStatus },
  }),
}));

vi.mock("@/hooks/use-settings", () => ({
  useSettingByKeyQuery: () => ({ data: { value: "200000" } }),
}));

vi.mock("@/hooks/use-branches", () => ({
  useAllBranchesQuery: () => ({ data: fixture.branches }),
}));

vi.mock("@/hooks/use-work-orders", () => ({
  useCreateWorkOrderMutation: () => ({
    mutate: fixture.mutate,
    isPending: false,
    isError: false,
  }),
}));

vi.mock("@/components/ui/bottom-sheet", () => ({
  BottomSheet: ({
    open,
    children,
    footer,
  }: {
    open: boolean;
    children: React.ReactNode;
    footer: React.ReactNode;
  }) => (open ? <div>{children}{footer}</div> : null),
  BottomSheetForm: ({
    children,
    ...props
  }: React.ComponentProps<"form">) => <form {...props}>{children}</form>,
  BottomSheetSubmit: (props: React.ComponentProps<"button">) => (
    <button type="submit" {...props} />
  ),
}));

vi.mock("@/components/work-orders/photo-input", () => ({
  PhotoInput: ({
    label,
    error,
    onFileChange,
  }: {
    label: string;
    error?: string | null;
    onFileChange?: (file: File | null) => void;
  }) => (
    <div>
      <button
        type="button"
        onClick={() =>
          onFileChange?.(new File(["img"], `${label}.jpg`, { type: "image/jpeg" }))
        }
      >
        {label}
      </button>
      {error && <span>{error}</span>}
    </div>
  ),
}));

vi.mock("@/components/clients/create-client-sheet", () => ({
  CreateClientSheet: () => null,
}));

vi.mock("@/components/clients/client-select", () => ({
  ClientSelect: ({ value, onChange }: { value?: number; onChange: (id: number) => void }) => (
    <button type="button" onClick={() => onChange(1)}>
      {value ? "Budi" : "Pilih client"}
    </button>
  ),
}));

beforeEach(() => {
  fixture.mutate.mockReset();
  fixture.attendanceStatus = "CHECKED_IN";
});

afterEach(() => {
  cleanup();
});

describe("CreateWorkOrderSheet", () => {
  it("defaults self-report switch off for users with WO_ASSIGN and allows assigning without plateNumber", async () => {
    useAuthStore.setState({
      user: {
        id: 1,
        name: "Owner",
        username: "owner",
        phone: null, email: null,
        roleId: 1,
        roleName: "owner",
        permissions: [PERMISSIONS.WO_CREATE, PERMISSIONS.WO_ASSIGN],
        branchIds: [1],
      },
      isInitialized: true,
    });

    render(<CreateWorkOrderSheet open={true} onOpenChange={() => {}} branchId={1} />);

    const selfSwitch = screen.getByRole("switch", { name: "Untuk diri sendiri" });
    expect(selfSwitch.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("button", { name: "Tugaskan pekerjaan" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Pilih client" }));
    fireEvent.click(screen.getByText("Rendi"));
    fireEvent.click(screen.getByRole("button", { name: "Tugaskan pekerjaan" }));

    await waitFor(() => expect(fixture.mutate).toHaveBeenCalledOnce());
    expect(fixture.mutate.mock.calls[0][0]).toMatchObject({
      payload: {
        branchId: 1,
        clientId: 1,
        assignedTo: 2,
        plateNumber: null,
      },
    });
  });

  it("requires plateNumber when toggled to self-report mode and defaults paymentStatus to HUTANG", async () => {
    useAuthStore.setState({
      user: {
        id: 1,
        name: "Owner",
        username: "owner",
        phone: null, email: null,
        roleId: 1,
        roleName: "owner",
        permissions: [PERMISSIONS.WO_CREATE, PERMISSIONS.WO_ASSIGN, PERMISSIONS.WO_STATUS_LUNAS],
        branchIds: [1],
      },
      isInitialized: true,
    });

    render(<CreateWorkOrderSheet open={true} onOpenChange={() => {}} branchId={1} />);

    const selfSwitch = screen.getByRole("switch", { name: "Untuk diri sendiri" });
    fireEvent.click(selfSwitch);
    expect(selfSwitch.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("button", { name: "Laporkan pekerjaan" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Bukti pembayaran" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Pilih client" }));
    fireEvent.click(screen.getByRole("button", { name: "Laporkan pekerjaan" }));

    await waitFor(() => {
      expect(screen.getByText("Plat nomor wajib diisi")).toBeTruthy();
    });
    expect(fixture.mutate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Plat nomor/), { target: { value: "B 1234 AA" } });
    fireEvent.click(screen.getByRole("button", { name: "Foto after" }));
    fireEvent.click(screen.getByRole("button", { name: "Laporkan pekerjaan" }));

    await waitFor(() => expect(fixture.mutate).toHaveBeenCalledOnce());
    expect(fixture.mutate.mock.calls[0][0]).toMatchObject({
      payload: { paymentStatus: "HUTANG" },
    });
  });

  it("requires Bukti pembayaran only when LUNAS is chosen by a user without WO_ASSIGN", async () => {
    useAuthStore.setState({
      user: {
        id: 2,
        name: "Karyawan",
        username: "karyawan",
        phone: null, email: null,
        roleId: 2,
        roleName: "karyawan",
        permissions: [PERMISSIONS.WO_CREATE, PERMISSIONS.WO_STATUS_LUNAS],
        branchIds: [1],
      },
      isInitialized: true,
    });

    render(<CreateWorkOrderSheet open={true} onOpenChange={() => {}} branchId={1} />);

    expect(screen.queryByRole("switch", { name: "Untuk diri sendiri" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Bukti pembayaran" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Pilih client" }));
    fireEvent.change(screen.getByLabelText(/Plat nomor/), { target: { value: "B 2222 BB" } });
    fireEvent.click(screen.getByRole("button", { name: "Foto after" }));
    fireEvent.click(screen.getByText("Lunas"));

    expect(screen.getByRole("button", { name: "Bukti pembayaran" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Laporkan pekerjaan" }));

    await waitFor(() => {
      expect(screen.getByText("Foto bukti pembayaran wajib diisi saat status Lunas")).toBeTruthy();
    });
    expect(fixture.mutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Bukti pembayaran" }));
    fireEvent.click(screen.getByRole("button", { name: "Laporkan pekerjaan" }));

    await waitFor(() => expect(fixture.mutate).toHaveBeenCalledOnce());
    expect(fixture.mutate.mock.calls[0][0]).toMatchObject({
      payload: { paymentStatus: "LUNAS" },
      files: { before: expect.any(File), after: expect.any(File) },
    });
  });

  it("blocks submission for user without WO_ASSIGN when not checked in", async () => {
    fixture.attendanceStatus = "CHECKED_OUT";
    useAuthStore.setState({
      user: {
        id: 2,
        name: "Karyawan",
        username: "karyawan",
        phone: null, email: null,
        roleId: 2,
        roleName: "karyawan",
        permissions: [PERMISSIONS.WO_CREATE],
        branchIds: [1],
      },
      isInitialized: true,
    });

    render(<CreateWorkOrderSheet open={true} onOpenChange={() => {}} branchId={1} />);

    expect(
      screen.getByText("Anda harus check-in terlebih dahulu di Beranda sebelum membuat pekerjaan."),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Laporkan pekerjaan" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
