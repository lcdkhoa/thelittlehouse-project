import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TrashedMediaProvider, useTrashedMedia } from "./TrashedMediaContext";

function Probe({ src }: { src: string }) {
  return <span>{useTrashedMedia(src)}</span>;
}

describe("TrashedMediaContext", () => {
  it("không có provider ⇒ 'ok' (mặc định an toàn: hiện ảnh)", () => {
    render(<Probe src="a.png" />);
    expect(screen.getByText("ok")).toBeInTheDocument();
  });

  it("mode hide ⇒ 'hide' cho URL trong danh sách", () => {
    render(
      <TrashedMediaProvider urls={["a.png"]} mode="hide">
        <Probe src="a.png" />
      </TrashedMediaProvider>,
    );
    expect(screen.getByText("hide")).toBeInTheDocument();
  });

  it("mode badge ⇒ 'badge' — bề mặt editor giữ ảnh, chỉ dán nhãn", () => {
    render(
      <TrashedMediaProvider urls={["a.png"]} mode="badge">
        <Probe src="a.png" />
      </TrashedMediaProvider>,
    );
    expect(screen.getByText("badge")).toBeInTheDocument();
  });

  it("URL không trong danh sách ⇒ 'ok' ở cả hai mode", () => {
    render(
      <TrashedMediaProvider urls={["a.png"]} mode="hide">
        <Probe src="b.png" />
      </TrashedMediaProvider>,
    );
    expect(screen.getByText("ok")).toBeInTheDocument();
  });

  it("src rỗng ⇒ 'ok' (không có gì để đối chiếu)", () => {
    render(
      <TrashedMediaProvider urls={["a.png"]} mode="hide">
        <Probe src="" />
      </TrashedMediaProvider>,
    );
    expect(screen.getByText("ok")).toBeInTheDocument();
  });

  it("danh sách rỗng ⇒ 'ok' dù có provider", () => {
    render(
      <TrashedMediaProvider urls={[]} mode="hide">
        <Probe src="a.png" />
      </TrashedMediaProvider>,
    );
    expect(screen.getByText("ok")).toBeInTheDocument();
  });
});
