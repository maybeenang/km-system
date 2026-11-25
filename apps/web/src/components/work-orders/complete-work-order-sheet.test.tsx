import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@bengkel/shared";
import type { WorkOrderItem } from "@/services/work-order-service";
import { useAuthStore } from "@/stores/auth-store";
import { CompleteWorkOrderSheet } from "./complete-work-order-sheet";

const fixture = vi.hoisted(() => ({ mutate: vi.fn(), reset: vi.fn() }));
vi.mock("@/hooks/use-work-orders", () => ({
  useUpdateWorkOrderMutation: () => ({ mutate: fixture.mutate, reset: fixture.reset, isPending: false, isError: false }),
  useUploadWorkOrderPhotoMutation: () => ({ reset: fixture.reset, isPending: false, isError: false }),
  useWorkOrderPhotosQuery: () => ({ data: [{ id: 10, type: "AFTER", storageKey: "after" }] }),
}));
vi.mock("@/components/ui/bottom-sheet", () => ({
  BottomSheet: ({ open, children, footer }: { open: boolean; children: React.ReactNode; footer: React.ReactNode }) => open ? <div>{children}{footer}</div> : null,
  BottomSheetForm: ({ children, ...props }: React.ComponentProps<"form">) => <form {...props}>{children}</form>,
  BottomSheetSubmit: (props: React.ComponentProps<"button">) => <button type="submit" {...props} />,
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
afterEach(() => { cleanup(); fixture.mutate.mockReset(); });

describe("work completion sheet", () => {
  it("defaults paymentStatus to HUTANG and hides Bukti pembayaran unless LUNAS", async () => {
    useAuthStore.setState({ user: { id: 1, name: "Tester", username: "test", phone: null, email: null, roleId: 2, roleName: "karyawan", permissions: [PERMISSIONS.WO_STATUS_LUNAS], branchIds: [1] }, isInitialized: true });
    const wo = { id: 1, plateNumber: "B 123", vehicleInfo: "Mobil", description: "Servis", totalAmount: 200000, paymentStatus: "NA", workStatus: "DOING", clientName: "Client", showroomName: null } as WorkOrderItem;
    render(<CompleteWorkOrderSheet workOrder={wo} onClose={() => {}} />);
    expect(screen.queryByRole("button", { name: "Bukti pembayaran" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tandai selesai" }));
    await waitFor(() => expect(fixture.mutate).toHaveBeenCalledOnce());
    expect(fixture.mutate.mock.calls[0][0]).toMatchObject({ id: 1, payload: { workStatus: "DONE", paymentStatus: "HUTANG" } });
  });

  it("allows WO_ASSIGN user to mark LUNAS without Bukti pembayaran", async () => {
    useAuthStore.setState({ user: { id: 1, name: "Tester", username: "test", phone: null, email: null, roleId: 1, roleName: "owner", permissions: [PERMISSIONS.WO_STATUS_LUNAS, PERMISSIONS.WO_ASSIGN], branchIds: [1] }, isInitialized: true });
    const wo = { id: 1, plateNumber: "B 123", vehicleInfo: "Mobil", description: "Servis", totalAmount: 200000, paymentStatus: "NA", workStatus: "DOING", clientName: "Client", showroomName: null } as WorkOrderItem;
    render(<CompleteWorkOrderSheet workOrder={wo} onClose={() => {}} />);
    fireEvent.click(screen.getByText("Lunas"));
    expect(screen.getByRole("button", { name: "Bukti pembayaran" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tandai selesai" }));
    await waitFor(() => expect(fixture.mutate).toHaveBeenCalledOnce());
    expect(fixture.mutate.mock.calls[0][0]).toMatchObject({ id: 1, payload: { workStatus: "DONE", paymentStatus: "LUNAS" } });
  });

  it("requires Bukti pembayaran when non-WO_ASSIGN user marks LUNAS", async () => {
    useAuthStore.setState({ user: { id: 1, name: "Tester", username: "test", phone: null, email: null, roleId: 2, roleName: "karyawan", permissions: [PERMISSIONS.WO_STATUS_LUNAS], branchIds: [1] }, isInitialized: true });
    const wo = { id: 1, plateNumber: "B 123", vehicleInfo: "Mobil", description: "Servis", totalAmount: 200000, paymentStatus: "NA", workStatus: "DOING", clientName: "Client", showroomName: null } as WorkOrderItem;
    render(<CompleteWorkOrderSheet workOrder={wo} onClose={() => {}} />);
    fireEvent.click(screen.getByText("Lunas"));
    fireEvent.click(screen.getByRole("button", { name: "Tandai selesai" }));
    await waitFor(() => {
      expect(screen.getByText("Foto bukti pembayaran wajib diisi saat status Lunas")).toBeTruthy();
    });
    expect(fixture.mutate).not.toHaveBeenCalled();
  });
});
