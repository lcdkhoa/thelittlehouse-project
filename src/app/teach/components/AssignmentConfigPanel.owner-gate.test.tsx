import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { EntitlementProvider } from "@/contexts/EntitlementContext";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";
import { FEATURES } from "@/configs/features";
import AssignmentConfigPanel from "./AssignmentConfigPanel";

/**
 * D-219 ở `AssignmentConfigPanel`: cổng rubric được server giải trên tier CHỦ
 * KHOÁ — `src/app/api/lessons/[id]/assignment/route.ts:62` gọi
 * `requireFeatureForTier(ctx.ownerTier, FEATURES.GRADING_RUBRIC)` — nên client
 * PHẢI dùng `useOwnerFeature`, không phải `useFeature` (tier actor).
 *
 * Dùng provider THẬT cho cả hai tầng với snapshot **lệch nhau có chủ đích**, như
 * `CourseEditor.owner-gate.test.tsx`. Mock `useFeature` sẽ che đúng cái bug này:
 * nó làm hai tầng trở thành một.
 */

function snapshot(values: Record<string, boolean | number | string>): EntitlementSnapshot {
  return {
    planKey: "premium",
    isAdmin: false,
    values,
    catalog: Object.keys(values).map((key) => ({
      key,
      name: key,
      valueType: "boolean",
      requiredPlanKey: "premium",
      requiredPlanName: "Premium",
    })),
  };
}

function renderPanel({ actorHas, ownerHas }: { actorHas: boolean; ownerHas: boolean }) {
  const node: ReactNode = (
    <SnackbarProvider>
      <EntitlementProvider snapshot={snapshot({ [FEATURES.GRADING_RUBRIC]: actorHas })}>
        <OwnerEntitlementProvider snapshot={snapshot({ [FEATURES.GRADING_RUBRIC]: ownerHas })}>
          <AssignmentConfigPanel lessonId="l1" />
        </OwnerEntitlementProvider>
      </EntitlementProvider>
    </SnackbarProvider>
  );
  return renderWithProviders(node);
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: null }) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("AssignmentConfigPanel — cổng rubric giải trên tier CHỦ KHOÁ (D-219)", () => {
  it("co-teacher tier CAO hơn chủ khoá vẫn thấy rubric KHOÁ — nếu không thì mở rồi 403 khi lưu", async () => {
    renderPanel({ actorHas: true, ownerHas: false });
    await screen.findByText("Assignment settings");

    // Nhánh khoá dựng nút nâng cấp; nhánh mở dựng ô bật rubric.
    expect(screen.getByRole("button", { name: /upgrade/i })).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /rubric/i })).not.toBeInTheDocument();
  });

  it("co-teacher tier THẤP hơn chủ khoá vẫn thấy rubric MỞ — server sẽ nhận", async () => {
    renderPanel({ actorHas: false, ownerHas: true });
    await screen.findByText("Assignment settings");

    expect(screen.getByRole("switch", { name: /rubric/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /upgrade/i })).not.toBeInTheDocument();
  });

  it("hai tier trùng nhau thì hành vi không đổi (chốt là bản vá không lật ca thường)", async () => {
    renderPanel({ actorHas: true, ownerHas: true });
    await screen.findByText("Assignment settings");
    expect(screen.getByRole("switch", { name: /rubric/i })).toBeInTheDocument();
  });
});

/**
 * Đ-7 — 12 `FieldLabel` + 1 `ModernDateTimePicker` trong file này. Bảy ô nằm
 * trong `.map((q, i) => …)` nên chúng là HÀNG LẶP: `id` phải mang chỉ số (id
 * trùng là HTML sai, và `<label htmlFor>` sẽ nối mọi nhãn vào ô ĐẦU TIÊN), còn
 * ngữ cảnh "câu nào" đến từ `role="group"` trên Paper, lấy tên từ tiêu đề
 * "Question N" đã có sẵn — không thêm chữ nhìn thấy nào.
 */
describe("AssignmentConfigPanel — tên khả truy cập của các ô (Đ-7)", () => {
  it("ô điểm tối đa và hạn nộp có tên", async () => {
    renderPanel({ actorHas: false, ownerHas: false });
    await screen.findByText("Assignment settings");
    expect(screen.getByLabelText(/^Max points/)).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByRole("button", { name: /^Due date/ })).toBeInTheDocument();
  });

  it("nhóm kiểu bài nộp là group CÓ TÊN", async () => {
    renderPanel({ actorHas: false, ownerHas: false });
    await screen.findByText("Assignment settings");
    expect(screen.getByRole("group", { name: /^Submission types/ })).toBeInTheDocument();
  });

  it("ba ô rubric có tên, và mỗi hàng là một group có chỉ số", async () => {
    renderPanel({ actorHas: false, ownerHas: true });
    await screen.findByText("Assignment settings");
    await userEvent.click(screen.getByRole("switch", { name: /rubric/i }));

    const row = screen.getByRole("group", { name: "Criterion 1" });
    expect(within(row).getByLabelText("Criterion title")).toBeInstanceOf(HTMLInputElement);
    expect(within(row).getByLabelText("Description (optional)")).toBeInTheDocument();
    expect(within(row).getByLabelText("Points")).toBeInTheDocument();
  });

  it('nút xoá tiêu chí có nhãn đã i18n kèm chỉ số, không còn chuỗi "remove" cứng', async () => {
    renderPanel({ actorHas: false, ownerHas: true });
    await screen.findByText("Assignment settings");
    await userEvent.click(screen.getByRole("switch", { name: /rubric/i }));

    expect(screen.queryByRole("button", { name: "remove" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove criterion 1" })).toBeInTheDocument();
  });
});
