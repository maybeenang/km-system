import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import { CreateWorkOrderSheet } from "./create-work-order-sheet";

const fixture = vi.hoisted(() => ({
  mutate: vi.fn(),
  branches: [{ id: 1, name: "Pusat" }],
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
  PhotoInput: ({ label }: { label: string }) => <div>{label}</div>,
}));

vi.mock("@/components/clients/create-client-sheet", () => ({
  CreateClientSheet: () => null,
}));

vi.mock("@/components/ui/combobox", () => ({
  Combobox: ({
    value,
    onValueChange,
    items,
  }: {
    value: { id: number; name: string } | null;
    onValueChange: (item: { id: number; name: string } | null) => void;
    items: Array<{ id: number; name: string }>;
  }) => (
    <button
      type="button"
      onClick={() => onValueChange(items[0] ?? null)}
    >
      {value ? value.name : "Pilih client"}
    </button>
  ),
  ComboboxContent: () => null,
  ComboboxEmpty: () => null,
  ComboboxInput: () => null,
  ComboboxItem: () => null,
  ComboboxList: () => null,
}));

beforeEach(() => {
  fixture.mutate.mockReset();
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

  it("requires plateNumber when toggled to self-report mode", async () => {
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
    fireEvent.click(selfSwitch);
    expect(selfSwitch.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("button", { name: "Laporkan pekerjaan" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Pilih client" }));
    fireEvent.click(screen.getByRole("button", { name: "Laporkan pekerjaan" }));

    await waitFor(() => {
      expect(screen.getByText("Plat nomor wajib diisi")).toBeTruthy();
    });
    expect(fixture.mutate).not.toHaveBeenCalled();
  });

  it("hides switch and requires plateNumber when user lacks WO_ASSIGN", async () => {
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

    expect(screen.queryByRole("switch", { name: "Untuk diri sendiri" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pilih client" }));
    fireEvent.click(screen.getByRole("button", { name: "Laporkan pekerjaan" }));

    await waitFor(() => {
      expect(screen.getByText("Plat nomor wajib diisi")).toBeTruthy();
    });
    expect(fixture.mutate).not.toHaveBeenCalled();
  });
});
