import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import AssignmentAnswerKey from "./AssignmentAnswerKey";

describe("AssignmentAnswerKey", () => {
  it("không có entry hoặc cả hai trường rỗng ⇒ không render gì", () => {
    const a = renderWithProviders(<AssignmentAnswerKey entry={undefined} />, { locale: "en" });
    expect(a.container).toBeEmptyDOMElement();
    a.unmount();
    const b = renderWithProviders(
      <AssignmentAnswerKey entry={{ sample: null, explanation: "  " }} />,
      { locale: "en" },
    );
    expect(b.container).toBeEmptyDOMElement();
  });

  it("hiện bài mẫu + giải thích dưới tiêu đề đáp án", () => {
    renderWithProviders(
      <AssignmentAnswerKey entry={{ sample: "Cách 2.", explanation: "Tăng dần an toàn hơn." }} />,
      { locale: "en" },
    );
    expect(screen.getByRole("heading", { name: "Teacher's reference answer" })).toBeInTheDocument();
    expect(screen.getByText("Cách 2.")).toBeInTheDocument();
    expect(screen.getByText("Tăng dần an toàn hơn.")).toBeInTheDocument();
  });

  it("chỉ có giải thích ⇒ không có nhãn bài mẫu", () => {
    renderWithProviders(<AssignmentAnswerKey entry={{ sample: null, explanation: "Vì…" }} />, {
      locale: "en",
    });
    expect(screen.queryByText("Sample answer")).toBeNull();
    expect(screen.getByText("Vì…")).toBeInTheDocument();
  });
});
