import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExpenseDetail, FinanceFeedItem } from "@bengkel/shared";
import {
  PageRefreshButton,
  PageRefreshProvider,
} from "@/components/layout/page-refresh";
import { useAuthStore, type AuthUser } from "@/stores/auth-store";
import { ExpenseDetailSheet } from "./expense-detail-sheet";

const mocks = vi.hoisted(() => ({
  detail: vi.fn(),
  getMe: vi.fn(),
}));

vi.mock("@/services/expense-service", () => ({
  expenseService: {
    detail: mocks.detail,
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
    title,
    description,
    headerAction,
    children,
    footer,
  }: {
    open: boolean;
    title: React.ReactNode;
    description?: React.ReactNode;
    headerAction?: React.ReactNode;
    children: React.ReactNode;
    footer?: React.ReactNode;
  }) => (
    <div data-open={String(open)}>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {headerAction}
      {children}
      {footer}
    </div>
  ),
}));

vi.mock("@/components/work-orders/photo-view", () => ({
  PhotoView: ({ label }: { label: string }) => <div>{label}</div>,
}));

vi.mock("@/components/expenses/edit-expense-sheet", () => ({
  EditExpenseSheet: () => null,
}));

const sampleUser: AuthUser = {
  id: 1,
  name: "Owner",
  username: "owner",
  phone: null,
  email: null,
  roleId: 2,
  roleName: "owner",
  permissions: ["exp-view_all", "exp-create"],
  branchIds: [1],
};

const sampleFeedExpense: FinanceFeedItem = {
  id: 55,
  source: "expense",
  branchId: 1,
  workOrderId: null,
  closingId: null,
  type: "EXPENSE",
  paymentStatus: null,
  title: "Beli Kunci Pas",
  amount: 120000,
  notes: "Satu set kunci",
  category: "Operasional",
  receiptKey: "expenses/55/struk.jpg",
  clientName: null,
  showroomName: null,
  plateNumber: null,
  vehicleInfo: null,
  createdAt: "2026-11-25T10:00:00.000Z",
  transactionDate: "2026-11-25",
};

const sampleDetail: ExpenseDetail = {
  id: 55,
  branchId: 1,
  branchName: "Cabang Pusat",
  createdBy: 1,
  createdByName: "Budi Admin",
  workOrderId: null,
  closingId: null,
  type: "EXPENSE",
  title: "Beli Kunci Pas",
  amount: 120000,
  notes: "Satu set kunci",
  category: "Operasional",
  transactionDate: "2026-11-25",
  receiptKey: "expenses/55/struk.jpg",
  clientName: null,
  showroomName: null,
  plateNumber: null,
  vehicleInfo: null,
  createdAt: "2026-11-25T10:00:00.000Z",
};

beforeEach(() => {
  mocks.detail.mockReset();
  mocks.getMe.mockReset();
  mocks.getMe.mockResolvedValue(sampleUser);
  useAuthStore.setState({
    accessToken: "token",
    user: sampleUser,
    isInitialized: true,
  });
});

afterEach(() => {
  cleanup();
});

describe("ExpenseDetailSheet", () => {
  it("renders manual expense details and hides edit controls when closed or read-only", async () => {
    mocks.detail.mockResolvedValue(sampleDetail);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <ExpenseDetailSheet
          expense={sampleFeedExpense}
          branches={[{ id: 1, name: "Cabang Pusat", sortOrder: 1, createdAt: "" }]}
          canEdit
          onClose={() => {}}
        />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(mocks.detail).toHaveBeenCalledWith(55));
    expect(await screen.findByText("Budi Admin")).toBeTruthy();
    expect(screen.getByText("Foto struk")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Ubah pengeluaran" }),
    ).toBeTruthy();

    // Read-only when closingId is set
    const closedDetail: ExpenseDetail = {
      ...sampleDetail,
      id: 56,
      closingId: 9,
    };
    mocks.detail.mockResolvedValue(closedDetail);
    rerender(
      <QueryClientProvider client={queryClient}>
        <ExpenseDetailSheet
          expense={{ ...sampleFeedExpense, id: 56, closingId: 9 }}
          branches={[{ id: 1, name: "Cabang Pusat", sortOrder: 1, createdAt: "" }]}
          canEdit
          onClose={() => {}}
        />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText(/Periode sudah ditutup\. Transaksi terkunci/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ubah pengeluaran" })).toBeNull();
  });

  it("disables detail query after closing so page refresh does not refetch deleted items", async () => {
    mocks.detail.mockResolvedValue(sampleDetail);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const renderView = (expense: FinanceFeedItem | null) => (
      <QueryClientProvider client={queryClient}>
        <PageRefreshProvider>
          <PageRefreshButton />
          <ExpenseDetailSheet
            expense={expense}
            branches={[{ id: 1, name: "Cabang Pusat", sortOrder: 1, createdAt: "" }]}
            canEdit
            onClose={() => {}}
          />
        </PageRefreshProvider>
      </QueryClientProvider>
    );

    const { rerender } = render(renderView(sampleFeedExpense));
    await waitFor(() => expect(mocks.detail).toHaveBeenCalledTimes(1));

    rerender(renderView(null));
    mocks.detail.mockRejectedValue(new Error("404 Not Found"));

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

    expect(mocks.detail).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Gagal memperbarui data")).toBeNull();
  });
});
