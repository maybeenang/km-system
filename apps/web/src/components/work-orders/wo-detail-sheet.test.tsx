import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@bengkel/shared";
import { PageRefreshButton, PageRefreshProvider } from "@/components/layout/page-refresh";
import type { WorkOrderItem } from "@/services/work-order-service";
import { useAuthStore, type AuthUser } from "@/stores/auth-store";
import { WoDetailSheet } from "./wo-detail-sheet";

const mocks = vi.hoisted(() => ({
  photos: vi.fn(),
  getMe: vi.fn(),
}));

vi.mock("@/services/work-order-service", () => ({
  workOrderService: {
    photos: mocks.photos,
  },
}));

vi.mock("@/services/auth-service", () => ({
  authService: {
    getMe: mocks.getMe,
  },
}));

vi.mock("@/components/ui/bottom-sheet", () => ({
  BottomSheet: ({
    open,
    children,
  }: {
    open: boolean;
    children: React.ReactNode;
  }) => (
    <div data-open={String(open)}>
      {children}
    </div>
  ),
}));

vi.mock("@/components/work-orders/photo-view", () => ({
  PhotoView: ({ label }: { label: string }) => <div>{label}</div>,
}));

vi.mock("@/components/work-orders/edit-work-order-sheet", () => ({
  EditWorkOrderSheet: () => null,
}));

vi.mock("@/components/work-orders/reassign-work-order-sheet", () => ({
  ReassignWorkOrderSheet: () => null,
}));

const karyawanUser: AuthUser = {
  id: 10,
  name: "Elang",
  username: "elang",
  phone: null,
  email: null,
  roleId: 4,
  roleName: "karyawan",
  permissions: [PERMISSIONS.WO_CREATE],
  branchIds: [4],
};

const sampleWo: WorkOrderItem = {
  id: 6717,
  branchId: 4,
  clientId: 649,
  clientName: "Budi",
  showroomName: null,
  assignedTo: 10,
  assignedToName: "Elang",
  createdBy: 10,
  closingId: null,
  plateNumber: "B 1234 AA",
  vehicleInfo: "Avanza",
  description: "Spidometer mati",
  totalAmount: null,
  paymentStatus: "HUTANG",
  workStatus: "DONE",
  rejectReason: null,
  completedAt: "2026-11-25T11:21:10.656Z",
  createdAt: "2026-11-25T11:20:45.783Z",
  updatedAt: "2026-11-25T11:21:10.656Z",
  beforePhotoCount: 0,
  afterPhotoCount: 1,
};

beforeEach(() => {
  mocks.photos.mockReset();
  mocks.getMe.mockReset();
  mocks.getMe.mockResolvedValue(karyawanUser);
  useAuthStore.setState({
    accessToken: "token",
    user: karyawanUser,
    isInitialized: true,
  });
});

afterEach(() => {
  cleanup();
});

describe("WoDetailSheet", () => {
  it("disables photo query after closing so page refresh does not refetch deleted or inaccessible work orders", async () => {
    mocks.photos.mockResolvedValue([
      {
        id: 1,
        type: "AFTER",
        storageKey: "wo/6717/after.jpg",
        mimeType: "image/jpeg",
        createdAt: "2026-11-25T11:20:45.783Z",
      },
    ]);

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    const renderView = (workOrder: WorkOrderItem | null) => (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <PageRefreshProvider>
            <PageRefreshButton />
            <WoDetailSheet workOrder={workOrder} onClose={() => {}} />
          </PageRefreshProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const { rerender } = render(renderView(sampleWo));

    await waitFor(() => expect(mocks.photos).toHaveBeenCalledTimes(1));
    expect(mocks.photos).toHaveBeenCalledWith(6717);

    // Closing the sheet retains cachedWo for closing animations, while disabling refetch.
    rerender(renderView(null));
    expect(screen.getByText("Foto after")).toBeTruthy();

    // Simulate WO deleted/inaccessible on server if refetched.
    mocks.photos.mockRejectedValue(new Error("404 Not Found"));

    fireEvent.click(
      screen.getByRole("button", { name: "Perbarui data halaman" }),
    );

    await waitFor(() => expect(mocks.getMe).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      const btn = screen.getByRole("button", {
        name: "Perbarui data halaman",
      }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });

    expect(mocks.photos).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Gagal memperbarui data")).toBeNull();
  });
});
