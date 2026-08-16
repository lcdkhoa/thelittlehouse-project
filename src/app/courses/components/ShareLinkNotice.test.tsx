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
    render(<ShareLinkNotice kind="invalid" slug="he-tieu-hoa" />);
    expect(screen.getByText("shareLink.invalid.heading")).toBeInTheDocument();
    expect(screen.getByText("shareLink.invalid.body")).toBeInTheDocument();
  });

  it("kind=draft: nói khoá chưa xuất bản", () => {
    render(<ShareLinkNotice kind="draft" slug="he-tieu-hoa" />);
    expect(screen.getByText("shareLink.draft.heading")).toBeInTheDocument();
    expect(screen.getByText("shareLink.draft.body")).toBeInTheDocument();
  });

  it("luôn có đường thoát về danh sách khoá học", () => {
    render(<ShareLinkNotice kind="invalid" slug="he-tieu-hoa" />);
    expect(screen.getByRole("link", { name: "shareLink.backToCourses" })).toHaveAttribute(
      "href",
      "/courses",
    );
  });

  // Với kind=invalid ta KHÔNG biết khoá có tồn tại hay không (token sai và slug
  // sai trả về cùng một thứ), nên không được mời người ta bấm vào trang giới
  // thiệu của một slug có thể không có thật.
  it("kind=invalid KHÔNG dẫn tới trang giới thiệu khoá", () => {
    render(<ShareLinkNotice kind="invalid" slug="he-tieu-hoa" />);
    expect(screen.queryByRole("link", { name: "shareLink.claim.overview" })).toBeNull();
  });

  it("kind=draft có dẫn tới trang giới thiệu khoá (khoá chắc chắn tồn tại)", () => {
    render(<ShareLinkNotice kind="draft" slug="he-tieu-hoa" />);
    expect(screen.getByRole("link", { name: "shareLink.claim.overview" })).toHaveAttribute(
      "href",
      "/courses/he-tieu-hoa",
    );
  });
});
