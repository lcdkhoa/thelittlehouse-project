import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import QuizFieldMedia from "./QuizFieldMedia";

describe("QuizFieldMedia", () => {
  it("renders <audio> for an AUDIO attachment", () => {
    const { container } = render(
      <QuizFieldMedia media={{ url: "https://x.com/a.mp3", kind: "AUDIO" }} />,
    );
    expect(container.querySelector("audio")).toBeTruthy();
  });

  it("renders <img> for an IMAGE attachment", () => {
    const { container } = render(
      <QuizFieldMedia media={{ url: "https://x.com/a.png", kind: "IMAGE" }} />,
    );
    expect(container.querySelector("img")).toBeTruthy();
  });

  it("renders nothing for an unknown kind", () => {
    const { container } = render(
      <QuizFieldMedia media={{ url: "https://x.com/a.bin", kind: "OTHER" }} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing when media is null", () => {
    const { container } = render(<QuizFieldMedia media={null} />);
    expect(container.firstChild).toBeNull();
  });
});
