import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  ShellLeaveGuardProvider,
  useShellLeaveGuard,
  GuardedLink,
  type LeaveHandler,
} from "./leave-guard";

// Mock next/link as a plain <a> so jsdom doesn't complain about Next router
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    ...rest
  }: {
    href: string | { pathname?: string; search?: string; hash?: string };
    children: React.ReactNode;
    onClick?: React.MouseEventHandler<HTMLAnchorElement>;
  }) => {
    const hrefStr =
      typeof href === "string"
        ? href
        : `${href.pathname ?? ""}${href.search ?? ""}${href.hash ?? ""}`;
    return (
      <a href={hrefStr} onClick={onClick} {...rest}>
        {children}
      </a>
    );
  },
}));

function GuardRegistrar({ handler }: { handler: LeaveHandler | null }) {
  useShellLeaveGuard(handler);
  return null;
}

describe("leave-guard", () => {
  afterEach(() => {
    cleanup();
  });

  it("works like a normal Link when no provider is present", () => {
    render(<GuardedLink href="/teach/courses">Courses</GuardedLink>);
    const link = screen.getByRole("link", { name: "Courses" });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("does not preventDefault when provider has no handler", () => {
    render(
      <ShellLeaveGuardProvider>
        <GuardedLink href="/teach/courses">Courses</GuardedLink>
      </ShellLeaveGuardProvider>,
    );
    const link = screen.getByRole("link", { name: "Courses" });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("prevents default and passes href when handler returns true", () => {
    const handler = vi.fn(() => true);
    render(
      <ShellLeaveGuardProvider>
        <GuardRegistrar handler={handler} />
        <GuardedLink href="/teach/classroom">Classroom</GuardedLink>
      </ShellLeaveGuardProvider>,
    );
    const link = screen.getByRole("link", { name: "Classroom" });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(handler).toHaveBeenCalledWith("/teach/classroom");
    expect(event.defaultPrevented).toBe(true);
  });

  it("does not preventDefault when handler returns false", () => {
    const handler = vi.fn(() => false);
    render(
      <ShellLeaveGuardProvider>
        <GuardRegistrar handler={handler} />
        <GuardedLink href="/teach/classroom">Classroom</GuardedLink>
      </ShellLeaveGuardProvider>,
    );
    const link = screen.getByRole("link", { name: "Classroom" });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(handler).toHaveBeenCalledWith("/teach/classroom");
    expect(event.defaultPrevented).toBe(false);
  });

  it("converts object href to string before passing to handler", () => {
    const handler = vi.fn(() => true);
    render(
      <ShellLeaveGuardProvider>
        <GuardRegistrar handler={handler} />
        <GuardedLink href={{ pathname: "/teach/courses", search: "?tab=1", hash: "#top" }}>
          Courses
        </GuardedLink>
      </ShellLeaveGuardProvider>,
    );
    const link = screen.getByRole("link", { name: "Courses" });
    fireEvent.click(link);
    expect(handler).toHaveBeenCalledWith("/teach/courses?tab=1#top");
  });

  it("calls props.onClick first and skips handler if defaultPrevented", () => {
    const handler = vi.fn(() => true);
    const onClick = vi.fn((e: React.MouseEvent) => e.preventDefault());
    render(
      <ShellLeaveGuardProvider>
        <GuardRegistrar handler={handler} />
        <GuardedLink href="/teach/classroom" onClick={onClick}>
          Classroom
        </GuardedLink>
      </ShellLeaveGuardProvider>,
    );
    const link = screen.getByRole("link", { name: "Classroom" });
    fireEvent.click(link);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(handler).not.toHaveBeenCalled();
  });

  it.each([
    { name: "ctrlKey", init: { ctrlKey: true } },
    { name: "metaKey", init: { metaKey: true } },
    { name: "shiftKey", init: { shiftKey: true } },
    { name: "altKey", init: { altKey: true } },
    { name: "middle click (button=1)", init: { button: 1 } },
  ])("does not call handler on $name", ({ init }) => {
    const handler = vi.fn(() => true);
    render(
      <ShellLeaveGuardProvider>
        <GuardRegistrar handler={handler} />
        <GuardedLink href="/teach/classroom">Classroom</GuardedLink>
      </ShellLeaveGuardProvider>,
    );
    const link = screen.getByRole("link", { name: "Classroom" });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
    link.dispatchEvent(event);
    expect(handler).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("unregisters handler when registering component unmounts", () => {
    const handler = vi.fn(() => true);
    const { rerender } = render(
      <ShellLeaveGuardProvider>
        <GuardRegistrar handler={handler} />
        <GuardedLink href="/teach/classroom">Classroom</GuardedLink>
      </ShellLeaveGuardProvider>,
    );

    rerender(
      <ShellLeaveGuardProvider>
        <GuardedLink href="/teach/classroom">Classroom</GuardedLink>
      </ShellLeaveGuardProvider>,
    );

    const link = screen.getByRole("link", { name: "Classroom" });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(handler).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});
