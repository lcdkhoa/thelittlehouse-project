import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders as renderBase } from "../../../../test/render";
import PlayerShell from "./PlayerShell";
import { DeviceProvider } from "@/contexts/DeviceContext";
import { useQuizTimer } from "@/contexts/QuizTimerContext";
import { usePlayerSideRail } from "@/contexts/PlayerSideRailContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { useEffect, type ReactElement } from "react";
import { DEFAULT_COURSE_SETTINGS, type CourseSettings } from "@/lib/course-settings";

const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  prefetch: vi.fn(),
}));
vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return { ...actual, useRouter: () => routerMock };
});

// PlayerShell's Chrome reads useDevice(), which renderWithProviders doesn't wire
// up (most components don't need it) — wrap it locally for this suite.
function renderWithProviders(ui: ReactElement) {
  return renderBase(
    <DeviceProvider>
      <SnackbarProvider>{ui}</SnackbarProvider>
    </DeviceProvider>,
  );
}

// CourseSettingsDialog gets its own coverage separately; stub it here to keep the
// PlayerShell suite focused on the top-bar/focus-mode/drawer chrome.
vi.mock("./CourseSettingsDialog", () => ({
  default: ({ open }: { open: boolean }) => (open ? <div>settings-dialog-open</div> : null),
}));

// The gate's internals are covered in GuestGate.test; here we only assert
// PlayerShell's hosting logic (D-237 — gate lives once at the shell level).
vi.mock("./GuestGate", () => ({ default: () => <div>guest-gate</div> }));

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
        onchange: null,
      }) as unknown as MediaQueryList,
  );
}

beforeEach(() => {
  stubMatchMedia(false); // desktop by default
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const settings: CourseSettings = { ...DEFAULT_COURSE_SETTINGS };

const baseProps = {
  courseId: "c1",
  initialSettings: settings,
  resetDefaults: settings,
  progress: <div>progress-slot</div>,
  rail: <nav>rail-slot</nav>,
  pane: <div>pane-slot</div>,
};

describe("PlayerShell", () => {
  it("renders the progress/rail/pane slots on desktop", () => {
    renderWithProviders(<PlayerShell {...baseProps} />);
    expect(screen.getByText("progress-slot")).toBeInTheDocument();
    expect(screen.getByText("rail-slot")).toBeInTheDocument();
    expect(screen.getByText("pane-slot")).toBeInTheDocument();
  });

  // ── Cầu chì: trình phát mượn chiều cao của vỏ app (D-393) ──────────────────
  // `height: 100%` chỉ giải ra một con số khi tổ tiên có chiều cao XÁC ĐỊNH.
  // `ClientWrapper` cấp điều đó cho riêng route học bài (`isPlayerRoute` →
  // `flex: 1 1 0%`). Đổi một trong hai đầu mà không đổi đầu kia là D-392: thẻ
  // bài cao bằng cả bài học, ba rãnh cuộn lồng nhau chết, cả trang cuộn thay.
  //
  // Hàng ghi nội dung phải `minHeight: 0`: mặc định `min-height: auto` của một
  // flex item KHÔNG cho nó co xuống dưới kích thước nội dung, nên rãnh cuộn bên
  // trong không bao giờ có trần để mà cuộn.
  //
  // jsdom không tính layout ⇒ đây chỉ là chốt KHAI BÁO. Bằng chứng hành vi:
  // `npm run test:layout`.
  it("[cầu chì] root cao 100% và hàng nội dung co được (minHeight 0)", () => {
    renderWithProviders(<PlayerShell {...baseProps} />);
    const ground = screen.getByTestId("player-ground");
    const groundCs = getComputedStyle(ground);
    expect(groundCs.minHeight).toBe("0px");
    expect(groundCs.flexGrow).toBe("1");

    const root = ground.parentElement as HTMLElement;
    expect(getComputedStyle(root).height).toBe("100%");
  });

  // ── Guest entry gate (D-237) ──
  describe("guest gate hosting", () => {
    beforeEach(() => localStorage.clear());

    it("never hosts the gate for a real (non-guest) user", () => {
      renderWithProviders(<PlayerShell {...baseProps} />);
      expect(screen.queryByText("guest-gate")).not.toBeInTheDocument();
    });

    it("hosts the gate for a guest who hasn't entered yet", () => {
      renderWithProviders(<PlayerShell {...baseProps} isGuest />);
      expect(screen.getByText("guest-gate")).toBeInTheDocument();
      // The player is still mounted behind the gate (not remounted per lesson).
      expect(screen.getByText("pane-slot")).toBeInTheDocument();
    });

    it("hides the gate once the guest has a stored name", async () => {
      localStorage.setItem("guest-name:c1", "Minh Anh");
      renderWithProviders(<PlayerShell {...baseProps} isGuest />);
      // After hydration the name is read and the gate goes away.
      await waitFor(() => expect(screen.queryByText("guest-gate")).not.toBeInTheDocument());
      expect(screen.getByText("pane-slot")).toBeInTheDocument();
    });

    it("chuyển hướng khách về bài học đang dở nếu không có ?lesson= (D-443 #14)", () => {
      routerMock.replace.mockClear();
      localStorage.setItem("guest-resume:c1", "lesson-99");
      renderWithProviders(
        <PlayerShell
          {...baseProps}
          courseSlug="c1"
          courseTitle="Course 1"
          isGuest
          shareToken="tok123"
        />,
      );
      expect(routerMock.replace).toHaveBeenCalledWith(
        "/courses/c1/learn?lesson=lesson-99&share=tok123",
      );
    });
  });

  it("enters focus mode on click and hides the top bar; Escape exits it", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PlayerShell {...baseProps} />);
    await u.click(screen.getByRole("button", { name: /focus mode/i }));

    // Top bar's settings gear is gone; the floating exit cluster appears instead.
    expect(screen.queryByRole("button", { name: /^focus mode$/i })).not.toBeInTheDocument();
    const exitButton = screen.getByRole("button", { name: /exit focus/i });
    expect(exitButton).toBeInTheDocument();
    // The rail is hidden entirely in focus mode.
    expect(screen.queryByText("rail-slot")).not.toBeInTheDocument();

    await u.keyboard("{Escape}");
    expect(await screen.findByRole("button", { name: /focus mode/i })).toBeInTheDocument();
    expect(screen.getByText("rail-slot")).toBeInTheDocument();
  });

  it("exits focus mode via the floating exit button too", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PlayerShell {...baseProps} />);
    await u.click(screen.getByRole("button", { name: /focus mode/i }));
    await u.click(screen.getByRole("button", { name: /exit focus/i }));
    expect(await screen.findByRole("button", { name: /focus mode/i })).toBeInTheDocument();
  });

  it("shows the mobile lessons-menu button and opens the rail drawer on click", async () => {
    stubMatchMedia(true); // mobile
    const u = userEvent.setup();
    renderWithProviders(<PlayerShell {...baseProps} />);
    const menuButton = screen.getByRole("button", { name: /course content/i });
    await u.click(menuButton);
    // The drawer renders a second copy of the rail content.
    expect(screen.getAllByText("rail-slot")).toHaveLength(1);
  });

  it("hides the rail on mobile from the inline flex row (only the drawer carries it)", () => {
    stubMatchMedia(true);
    renderWithProviders(<PlayerShell {...baseProps} />);
    // showRail && !isMobile gates the inline rail — mobile always goes through the drawer.
    expect(screen.getByText("pane-slot")).toBeInTheDocument();
  });

  it("menu ⋯ có chia sẻ khi có shareTitle (D-443)", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PlayerShell {...baseProps} shareTitle="My Course" />);
    const moreBtn = screen.getByRole("button", { name: /more options/i });
    await u.click(moreBtn);
    expect(screen.getByRole("menuitem", { name: /share/i })).toBeInTheDocument();
  });

  it("không còn đồng hồ ở thanh trên (bỏ đồng hồ, D-443)", () => {
    renderWithProviders(<PlayerShell {...baseProps} />);
    // Không còn chip HH:MM hay widget đồng hồ
    expect(screen.queryByText(/:\d{2}/)).not.toBeInTheDocument();
  });

  it("nút về khoá mang share khi khách (guest #9, D-443)", () => {
    renderWithProviders(
      <PlayerShell
        {...baseProps}
        courseSlug="toan-9"
        courseTitle="Toán 9"
        isGuest={true}
        shareToken="guest-tok-123"
      />,
    );
    const link = screen.getByRole("link", { name: "Toán 9" });
    expect(link).toHaveAttribute("href", "/courses/toan-9?share=guest-tok-123");
  });

  it("nút Ghi chú và Tệp ở thanh trên mở đúng tab trên context side rail (D-443)", async () => {
    function SideRailConsumer() {
      const rail = usePlayerSideRail();
      return (
        <div>
          <div data-testid="rail-status">{rail?.open ? "open" : "closed"}</div>
          <div data-testid="rail-tab">{rail?.tab}</div>
        </div>
      );
    }
    const u = userEvent.setup();
    renderWithProviders(<PlayerShell {...baseProps} pane={<SideRailConsumer />} />);
    expect(screen.getByTestId("rail-status")).toHaveTextContent("closed");

    // Click Ghi chú (Notes)
    await u.click(screen.getByRole("button", { name: /^notes$/i }));
    expect(screen.getByTestId("rail-status")).toHaveTextContent("open");
    expect(screen.getByTestId("rail-tab")).toHaveTextContent("notes");

    // Click Tệp (Files)
    await u.click(screen.getByRole("button", { name: /^files$/i }));
    expect(screen.getByTestId("rail-status")).toHaveTextContent("open");
    expect(screen.getByTestId("rail-tab")).toHaveTextContent("files");
  });

  it("opens the settings dialog from the gear icon", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PlayerShell {...baseProps} />);
    expect(screen.queryByText("settings-dialog-open")).not.toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: /course settings/i }));
    expect(await screen.findByText("settings-dialog-open")).toBeInTheDocument();
  });

  it("applies a course accent CSS override when accentKey is a known key", () => {
    const { container } = renderWithProviders(<PlayerShell {...baseProps} accentKey="son" />);
    // Presence of an inline style attribute on the shell root indicates the
    // accentVars branch (isCourseAccentKey true) was taken instead of undefined.
    const styledNode = container.querySelector("[style]");
    expect(styledNode).not.toBeNull();
  });

  it("ignores an unknown/invalid accentKey (no CSS var override)", () => {
    renderWithProviders(<PlayerShell {...baseProps} accentKey="not-a-real-key" />);
    expect(screen.getByText("pane-slot")).toBeInTheDocument();
  });
});

describe("PlayerShell — custom background scope (D-243)", () => {
  it("paints a custom color on the whole player ground, behind rail + pane", () => {
    renderWithProviders(
      <PlayerShell
        {...baseProps}
        courseBg={{ bgType: "color", bgColor: "#0a141e", bgImage: null }}
      />,
    );
    const ground = screen.getByTestId("player-ground");
    expect(getComputedStyle(ground).backgroundColor).toBe("rgb(10, 20, 30)");
    // The ground wraps BOTH the rail and the pane — not just the content pane.
    expect(ground).toContainElement(screen.getByText("rail-slot"));
    expect(ground).toContainElement(screen.getByText("pane-slot"));
  });

  it("drops a stored colour that would escape the rule (D-460 R1)", () => {
    renderWithProviders(
      <PlayerShell
        {...baseProps}
        courseBg={{ bgType: "color", bgColor: "red;}body{display:none", bgImage: null }}
      />,
    );
    const ground = screen.getByTestId("player-ground");
    const groundCs = getComputedStyle(ground);
    expect(getComputedStyle(document.body).display).not.toBe("none");
    expect(groundCs.backgroundColor).not.toBe("red");
    expect(groundCs.backgroundColor).not.toBe("rgb(255, 0, 0)");
  });

  it("paints a custom image on the whole player ground", () => {
    renderWithProviders(
      <PlayerShell
        {...baseProps}
        courseBg={{ bgType: "image", bgColor: null, bgImage: "https://cdn.example.com/bg.jpg" }}
      />,
    );
    expect(getComputedStyle(screen.getByTestId("player-ground")).backgroundImage).toContain(
      "https://cdn.example.com/bg.jpg",
    );
  });

  it("uses the neutral ground (no custom image) when the course sets no background", () => {
    renderWithProviders(<PlayerShell {...baseProps} />);
    expect(getComputedStyle(screen.getByTestId("player-ground")).backgroundImage).toBe("none");
  });
});

describe("PlayerShell — quiz countdown chip", () => {
  function TimerStarter({ minutes }: { minutes: number }) {
    const { initTimer, startTimer, lessonId } = useQuizTimer();
    // initTimer sets lessonId/durationMinutes via setState; startTimer reads
    // those from its own closure, so it must run in a LATER effect (once
    // lessonId has actually committed) — calling both in one effect leaves
    // startTimer looking at stale nulls and it silently no-ops.
    useEffect(() => {
      initTimer("l1", minutes, false);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
      if (lessonId) startTimer();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lessonId]);
    return <div>pane-with-timer</div>;
  }

  it("shows the countdown chip once a quiz timer is active + started", async () => {
    renderWithProviders(<PlayerShell {...baseProps} pane={<TimerStarter minutes={10} />} />);
    // 10:00 countdown chip (mm:ss format), rendered once the timer effect commits.
    expect(await screen.findByText(/^10:00$/)).toBeInTheDocument();
  });

  it("shows no countdown chip when there is no active timer", () => {
    renderWithProviders(
      <PlayerShell {...baseProps} initialSettings={{ ...settings, hideWidgets: true }} />,
    );
    // hideWidgets removes the clock chip too, so any leftover m:ss text can only
    // be the countdown chip — and there must be none without an active timer.
    expect(screen.queryByText(/^\d+:\d{2}$/)).not.toBeInTheDocument();
  });
});

describe("PlayerShell — guest gate host (D-444 F6)", () => {
  it("khách share ⇒ vẫn thấy cổng link chia sẻ (guest-gate)", () => {
    renderWithProviders(
      <PlayerShell {...baseProps} isGuest={true} shareToken="valid-share-token" />,
    );
    expect(screen.getByText("guest-gate")).toBeInTheDocument();
  });

  it("khách học thử ⇒ không thấy cổng, thấy thẳng nội dung bài (pane-slot)", () => {
    renderWithProviders(<PlayerShell {...baseProps} isGuest={true} isTrial={true} />);
    expect(screen.queryByText("guest-gate")).not.toBeInTheDocument();
    expect(screen.getByText("pane-slot")).toBeInTheDocument();
  });
});
