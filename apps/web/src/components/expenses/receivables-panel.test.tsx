import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import { ReceivablesPanel } from "./receivables-panel";

const fixture = vi.hoisted(() => ({
  groups: [
    {
      clientId: 10,
      clientName: "Budi",
      showroomName: "Maju Motor",
      count: 2,
      total: 350000,
      workOrders: [
        {
          id: 101,
          clientId: 10,
          clientName: "Budi",
          showroomName: "Maju Motor",
          plateNumber: "B 101 AA",
          vehicleInfo: "Beat",
          paymentStatus: "HUTANG" as const,
          closingId: null,
          completedAt: "2026-11-20T05:00:00.000Z",
          totalAmount: 150000,
        },
        {
          id: 102,
          clientId: 10,
          clientName: "Budi",
          showroomName: "Maju Motor",
          plateNumber: "B 102 BB",
          vehicleInfo: "Vario",
          paymentStatus: "NA" as const,
          closingId: null,
          completedAt: "2026-11-21T05:00:00.000Z",
          totalAmount: 200000,
        },
      ],
    },
    {
      clientId: null,
      clientName: null,
      showroomName: null,
      count: 1,
      total: 100000,
      workOrders: [
        {
          id: 103,
          clientId: null,
          clientName: null,
          showroomName: null,
          plateNumber: null,
          vehicleInfo: null,
          paymentStatus: "HUTANG" as const,
          closingId: null,
          completedAt: null,
          totalAmount: 100000,
        },
      ],
    },
  ],
  summary: { count: 3, total: 450000 },
  bulkMutate: vi.fn(),
  bulkPaymentMutate: vi.fn(),
  bulkDeleteMutate: vi.fn(),
  deleteWorkOrderMutate: vi.fn(),
  updateWorkOrderMutate: vi.fn(),
}));

vi.mock("@/hooks/use-work-orders", () => ({
  useReceivablesInfiniteQuery: () => ({
    data: { pages: [{ data: fixture.groups }] },
    isLoading: false,
    isError: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
    isFetching: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
  }),
  useReceivablesSummary: () => ({
    data: fixture.summary,
    isError: false,
  }),
  useSettleWorkOrderMutation: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    isPending: false,
    isError: false,
  }),
  useUpdateWorkOrderMutation: () => ({
    mutate: fixture.updateWorkOrderMutate,
    reset: vi.fn(),
    isPending: false,
    isError: false,
  }),
  useDeleteWorkOrderMutation: () => ({
    mutate: fixture.deleteWorkOrderMutate,
    reset: vi.fn(),
    isPending: false,
    isError: false,
  }),
  useBulkSettleMutation: () => ({
    mutate: fixture.bulkMutate,
    reset: vi.fn(),
    isPending: false,
    isError: false,
  }),
  useBulkMarkReceivablesHutangMutation: () => ({
    mutate: fixture.bulkPaymentMutate,
    reset: vi.fn(),
    isPending: false,
    isError: false,
  }),
  useBulkDeleteReceivablesMutation: () => ({
    mutate: fixture.bulkDeleteMutate,
    reset: vi.fn(),
    isPending: false,
    isError: false,
  }),
}));

beforeEach(() => {
  fixture.bulkMutate.mockReset();
  fixture.bulkPaymentMutate.mockReset();
  fixture.bulkDeleteMutate.mockReset();
  fixture.deleteWorkOrderMutate.mockReset();
  fixture.updateWorkOrderMutate.mockReset();
  useAuthStore.setState({
    user: {
      id: 1,
      name: "Owner",
      username: "owner",
      phone: null,
      email: null,
      roleId: 1,
      roleName: "owner",
      permissions: [
        PERMISSIONS.WO_STATUS_LUNAS,
        PERMISSIONS.WO_STATUS_HUTANG,
        PERMISSIONS.EXP_VIEW_ALL,
      ],
      branchIds: [1],
    },
    isInitialized: true,
  });
});

afterEach(cleanup);

describe("ReceivablesPanel", () => {
  it("toggles selection only via the client checkbox while the header container controls the accordion in bulk select mode", () => {
    render(
      <MemoryRouter>
        <ReceivablesPanel selecting={true} onSelectingChange={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("link", { name: "Budi" })).toBeNull();
    const clientCheckbox = screen.getByRole("checkbox", {
      name: "Pilih semua piutang Budi",
    });
    const accordionButton = screen.getByRole("button", {
      name: "Buka daftar piutang Budi",
    });

    // Starts collapsed by default.
    expect(accordionButton.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("B 101 AA")).toBeNull();

    // Clicking the checkbox while collapsed selects all client work orders without expanding the accordion.
    fireEvent.click(clientCheckbox);
    expect(clientCheckbox.getAttribute("aria-checked")).toBe("true");
    expect(accordionButton.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("2 piutang dipilih")).toBeTruthy();

    // Clicking the header container expands the accordion while preserving selection.
    fireEvent.click(accordionButton);
    expect(accordionButton.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("B 101 AA")).toBeTruthy();

    // Unchecking one child sets client checkbox to mixed/indeterminate.
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Pilih piutang.*B 101 AA/ }),
    );
    expect(clientCheckbox.getAttribute("aria-checked")).toBe("mixed");
    expect(screen.getByText("1 piutang dipilih")).toBeTruthy();

    // Collapsing again hides child items without losing selection.
    fireEvent.click(accordionButton);
    expect(accordionButton.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("B 101 AA")).toBeNull();
    expect(screen.getByText("1 piutang dipilih")).toBeTruthy();

    // Re-checking group selects all items of that client.
    fireEvent.click(clientCheckbox);
    expect(clientCheckbox.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("2 piutang dipilih")).toBeTruthy();

    const noClientCheckbox = screen.getByRole("checkbox", {
      name: "Pilih semua piutang Tanpa client",
    });
    fireEvent.click(noClientCheckbox);
    expect(screen.getByText("3 piutang dipilih")).toBeTruthy();
  });

  it("supports accordion expand and collapse in normal mode and hides totals when hideTotals is true", () => {
    render(
      <MemoryRouter>
        <ReceivablesPanel
          hideTotals={true}
          selecting={false}
          onSelectingChange={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.queryByText("Piutang aktif")).toBeNull();
    expect(screen.queryByText(/3 pekerjaan belum lunas/)).toBeNull();
    expect(screen.queryByText(/2 pekerjaan/)).toBeNull();
    expect(screen.getByRole("link", { name: "Budi" })).toBeTruthy();

    const accordionButton = screen.getByRole("button", {
      name: "Buka daftar piutang Budi",
    });
    expect(accordionButton.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("B 101 AA")).toBeNull();

    fireEvent.click(accordionButton);
    expect(accordionButton.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("B 101 AA")).toBeTruthy();

    fireEvent.click(accordionButton);
    expect(accordionButton.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("B 101 AA")).toBeNull();
  });

  it("allows converting an N/A item to HUTANG individually", () => {
    render(
      <MemoryRouter>
        <ReceivablesPanel selecting={false} onSelectingChange={vi.fn()} />
      </MemoryRouter>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Buka daftar piutang Budi" }),
    );
    const markDebtButtons = screen.getAllByRole("button", {
      name: "Jadikan piutang",
    });
    expect(markDebtButtons).toHaveLength(1);
    fireEvent.click(markDebtButtons[0]);
    fireEvent.click(
      screen.getByRole("button", { name: "Konfirmasi piutang" }),
    );
    expect(fixture.updateWorkOrderMutate).toHaveBeenCalledWith({
      id: 102,
      payload: { paymentStatus: "HUTANG" },
    });
  });

  it("allows converting selected N/A items to HUTANG in bulk", () => {
    render(
      <MemoryRouter>
        <ReceivablesPanel selecting={true} onSelectingChange={vi.fn()} />
      </MemoryRouter>,
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Pilih semua piutang Budi" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Jadikan piutang" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Konfirmasi piutang" }),
    );
    expect(fixture.bulkPaymentMutate).toHaveBeenCalledWith({
      ids: [102],
    });
  });

  it("allows deleting a closed-period receivable individually when user has WO_DELETE", () => {
    const originalClosingId = fixture.groups[0].workOrders[0].closingId;
    (fixture.groups[0].workOrders[0] as { closingId: number | null }).closingId =
      99;
    useAuthStore.setState((state) => ({
      ...state,
      user: state.user
        ? {
            ...state.user,
            permissions: [...state.user.permissions, PERMISSIONS.WO_DELETE],
          }
        : null,
    }));

    try {
      render(
        <MemoryRouter>
          <ReceivablesPanel selecting={false} onSelectingChange={vi.fn()} />
        </MemoryRouter>,
      );

      fireEvent.click(
        screen.getByRole("button", { name: "Buka daftar piutang Budi" }),
      );
      const deleteButtons = screen.getAllByRole("button", { name: "Hapus" });
      expect(deleteButtons).toHaveLength(2);
      fireEvent.click(deleteButtons[0]);
      expect(
        screen.getByText(/Piutang ini berasal dari periode yang sudah tutup buku/),
      ).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Konfirmasi hapus" }));
      expect(fixture.bulkDeleteMutate).toHaveBeenCalledWith({
        ids: [101],
      });
    } finally {
      (
        fixture.groups[0].workOrders[0] as { closingId: number | null }
      ).closingId = originalClosingId;
    }
  });

  it("bulk deletes receivables including closed-period items with notice", () => {
    const originalClosingId = fixture.groups[0].workOrders[0].closingId;
    (fixture.groups[0].workOrders[0] as { closingId: number | null }).closingId =
      99;
    useAuthStore.setState((state) => ({
      ...state,
      user: state.user
        ? {
            ...state.user,
            permissions: [...state.user.permissions, PERMISSIONS.WO_DELETE],
          }
        : null,
    }));

    try {
      render(
        <MemoryRouter>
          <ReceivablesPanel selecting={true} onSelectingChange={vi.fn()} />
        </MemoryRouter>,
      );

      fireEvent.click(
        screen.getByRole("checkbox", { name: "Pilih semua piutang Budi" }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
      expect(
        screen.getByText(
          /1 piutang berasal dari periode yang sudah tutup buku/,
        ),
      ).toBeTruthy();
      fireEvent.click(
        screen.getByRole("button", { name: "Konfirmasi hapus" }),
      );
      expect(fixture.bulkDeleteMutate).toHaveBeenCalledWith({
        ids: [101, 102],
      });
    } finally {
      (
        fixture.groups[0].workOrders[0] as { closingId: number | null }
      ).closingId = originalClosingId;
    }
  });
});
