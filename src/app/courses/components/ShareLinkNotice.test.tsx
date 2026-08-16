import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// Khung phủ toàn màn hình đã có test riêng — ở đây chỉ quan tâm NỘI DUNG thẻ.
vi.mock("./ShareEntryShell", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
// t trả về chính key ⇒ assertion không phụ thuộc bản dịch.
vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "vi", setLocale: () => {} }),
}));

import ShareLinkNotice from "./ShareLinkNotice";

describe("ShareLinkNotice", () => {
  it("kind=invalid: nói link hết hiệu lực", () => {
    render(<ShareLinkNotice kind="invalid" />);
    expect(screen.getByText("shareLink.invalid.heading")).toBeInTheDocument();
    expect(screen.getByText("shareLink.invalid.body")).toBeInTheDocument();
  });

  it("kind=draft: nói khoá chưa xuất bản", () => {
    render(<ShareLinkNotice kind="draft" />);
    expect(screen.getByText("shareLink.draft.heading")).toBeInTheDocument();
    expect(screen.getByText("shareLink.draft.body")).toBeInTheDocument();
  });

  it("luôn có đường thoát về danh sách khoá học", () => {
    render(<ShareLinkNotice kind="invalid" />);
    expect(screen.getByRole("link", { name: "shareLink.backToCourses" })).toHaveAttribute(
      "href",
      "/courses",
    );
  });

  // KHÔNG dẫn tới `/courses/<slug>` ở BẤT KỲ ca nào:
  //  - `invalid`: ta không biết slug có thật hay không (token sai và slug sai cho
  //    ra cùng một thứ), mời bấm là mời vào 404.
  //  - `draft`: `canViewOverview` (course-access.ts:46) trả **false** cho DRAFT
  //    với mọi người không phải chủ/admin ⇒ trang giới thiệu cũng 404. Người
  //    thấy màn hình này chính là nhóm bị 404 đó.
  it.each([["invalid"], ["draft"]])("kind=%s KHÔNG có link tới trang giới thiệu khoá", (kind) => {
    const { container } = render(<ShareLinkNotice kind={kind as "invalid" | "draft"} />);
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/courses"]);
  });
});
