import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Điều phối của trang player khi có `?share=` (bug 2026-08-16). Mọi thứ nặng
 * (PlayerShell, rail, pane) được mock — file này chỉ chốt xem trang CHỌN ĐÚNG
 * NHÁNH nào, và quan trọng nhất: khi người dùng chưa có quyền thì **không nạp
 * nội dung bài học**.
 */

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/share-access", () => ({ resolveSharedCourse: vi.fn() }));
vi.mock("@/lib/course-access", () => ({
  getCourseViewAccess: vi.fn(),
  canEnrollByRole: (v: { role: string } | null) => !!v && v.role !== "teacher",
}));
vi.mock("@/utils/get-course-player", () => ({ getCoursePlayerData: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Map()),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn((url: string) => {
    const err = new Error("NEXT_REDIRECT");
    (err as unknown as { digest: string; url: string }).url = url;
    throw err;
  }),
}));

// Bề mặt nặng — thay bằng dấu hiệu nhận biết.
const mockPlayerShell = vi.fn();
vi.mock("../../components/PlayerShell", () => ({
  default: (props: { rail?: React.ReactNode; pane?: React.ReactNode }) => {
    mockPlayerShell(props);
    return (
      <div>
        PLAYER
        {props.rail}
        {props.pane}
      </div>
    );
  },
}));
vi.mock("../../components/ShareClaimGate", () => ({ default: () => <div>CLAIM</div> }));
vi.mock("../../components/ShareLinkNotice", () => ({
  default: ({ kind }: { kind: string }) => <div>{`NOTICE:${kind}`}</div>,
}));
vi.mock("@/themes/SkinThemeProvider", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../components/GuestAwareProgressBar", () => ({ default: () => null }));
const mockRail = vi.fn();
vi.mock("../../components/GuestAwareRail", () => ({
  default: (props: unknown) => {
    mockRail(props);
    return <div>RAIL</div>;
  },
}));
const mockPane = vi.fn();
vi.mock("../../components/LessonPane", () => ({
  default: (props: unknown) => {
    mockPane(props);
    return <div>PANE</div>;
  },
}));
vi.mock("../../components/notes/CourseNotes", () => ({ default: () => null }));
vi.mock("@/components/content/TrashedMediaContext", () => ({
  TrashedMediaProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../components/player-chrome", () => ({
  resolvePlayerChrome: vi.fn(async () => ({
    skinId: "nha-nho",
    initialSettings: {},
    resetDefaults: {},
  })),
}));
vi.mock("@/utils/lesson-content", () => ({ readLessonContent: vi.fn(async () => null) }));
vi.mock("@/lib/trashed-media", () => ({ findTrashedImageUrls: vi.fn(async () => []) }));
vi.mock("@/lib/course-settings", () => ({
  normalizeCourseBackground: () => ({ type: "none" }),
  PLAYER_GUTTER: 0,
}));
vi.mock("@/lib/prisma", () => ({ prisma: { course: { findUnique: vi.fn() } } }));

import { getCurrentUser } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { resolveSharedCourse } from "@/lib/share-access";
import { getCoursePlayerData } from "@/utils/get-course-player";
import { readLessonContent } from "@/utils/lesson-content";
import { redirect } from "next/navigation";
import CoursePlayerPage from "./page";

const mockUser = vi.mocked(getCurrentUser);
const mockShared = vi.mocked(resolveSharedCourse);
const mockAccess = vi.mocked(getCourseViewAccess);
const mockLoader = vi.mocked(getCoursePlayerData);
const mockRedirect = vi.mocked(redirect);

const student = { id: "u-s", role: "student", email: "s@x.com" };
const teacher = { id: "u-t", role: "teacher", email: "t@x.com" };
const owner = { id: "o1", role: "teacher", email: "o@x.com" };

/** Dữ liệu tối thiểu để PlayerShell (đã mock) nhận được props mà không nổ. */
function playerData() {
  return {
    course: {
      id: "c1",
      slug: "he-tieu-hoa",
      title: "Hệ tiêu hoá",
      visibility: "PRIVATE",
      ownerId: "o1",
      accentKey: null,
      bgType: "none",
      bgColor: null,
      bgImage: null,
      excerpt: "",
      description: null,
      coverImage: null,
      tags: [],
    },
    hasCertificate: false,
    isOwnerOrAdmin: false,
    enrolled: false,
    resumeLessonId: null,
    progress: { total: 0, completed: 0, requiredTotal: 0, requiredCompleted: 0, byType: [] },
    modules: [],
    courseAttachments: [],
  };
}

const access = (over: Record<string, unknown> = {}) =>
  ({
    visibility: "PRIVATE",
    ownerId: "o1",
    isOwnerOrAdmin: false,
    canView: false,
    canViewContent: false,
    ...over,
  }) as never;

async function renderPage(share?: string, extraParams: Record<string, string> = {}) {
  const ui = await CoursePlayerPage({
    params: Promise.resolve({ slug: "he-tieu-hoa" }),
    searchParams: Promise.resolve({ ...(share ? { share } : {}), ...extraParams }),
  } as never);
  render(ui as React.ReactElement);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockShared.mockResolvedValue(null);
});

describe("learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16)", () => {
  it("học sinh chưa ghi danh, khoá PRIVATE ⇒ cổng ghi danh, KHÔNG 404", async () => {
    mockUser.mockResolvedValue(student as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "PRIVATE" });
    mockAccess.mockResolvedValue(access());

    await renderPage("tok");

    expect(screen.getByText("CLAIM")).toBeInTheDocument();
    // Chốt quan trọng nhất: KHÔNG nạp nội dung khi người ta chưa có quyền.
    expect(mockLoader).not.toHaveBeenCalled();
  });

  // Loader VẪN được hỏi — token hỏng không được cướp quyền có sẵn. Chỉ khi loader
  // cũng nói "không có quyền" thì mới giải thích.
  it("token đã xoay vòng + không còn quyền nào ⇒ trang giải thích, KHÔNG 404", async () => {
    mockUser.mockResolvedValue(student as never);
    mockShared.mockResolvedValue(null);
    mockLoader.mockResolvedValue(null as never);

    await renderPage("cu");

    expect(screen.getByText("NOTICE:invalid")).toBeInTheDocument();
  });

  it("khách VÔ DANH với token hỏng ⇒ redirect login", async () => {
    mockUser.mockResolvedValue(null as never);
    mockShared.mockResolvedValue(null);

    await expect(renderPage("bay-gio-moi-bia")).rejects.toThrow("NEXT_REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith(expect.stringContaining("/login?next="));
  });

  it("khoá DRAFT ⇒ trang giải thích 'chưa xuất bản'", async () => {
    mockUser.mockResolvedValue(student as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "DRAFT" });
    mockAccess.mockResolvedValue(access({ visibility: "DRAFT" }));

    await renderPage("tok");

    expect(screen.getByText("NOTICE:draft")).toBeInTheDocument();
    expect(mockLoader).not.toHaveBeenCalled();
  });

  it("giáo viên KHÔNG phải nhân sự ⇒ xem được, loader nhận shareGranted", async () => {
    mockUser.mockResolvedValue(teacher as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "PRIVATE" });
    mockAccess.mockResolvedValue(access());
    mockLoader.mockResolvedValue(playerData() as never);

    await renderPage("tok");

    expect(screen.getByText("PLAYER")).toBeInTheDocument();
    expect(mockLoader).toHaveBeenCalledWith(
      "he-tieu-hoa",
      expect.objectContaining({ role: "teacher" }),
      expect.objectContaining({ shareGranted: true }),
    );
  });

  it("phòng thủ: shareGranted nhưng courseId của shared lệch khoá đã nạp ⇒ notFound", async () => {
    mockUser.mockResolvedValue(teacher as never);
    mockShared.mockResolvedValue({
      courseId: "c-other",
      slug: "he-tieu-hoa",
      visibility: "PRIVATE",
    });
    mockAccess.mockResolvedValue(access());
    mockLoader.mockResolvedValue(playerData() as never); // playerData có course.id: "c1"

    await expect(renderPage("tok")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("chủ khoá bỏ qua token hoàn toàn — không có shareGranted", async () => {
    mockUser.mockResolvedValue(owner as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "PRIVATE" });
    mockAccess.mockResolvedValue(
      access({ isOwnerOrAdmin: true, canView: true, canViewContent: true }),
    );
    mockLoader.mockResolvedValue(playerData() as never);

    await renderPage("tok");

    expect(mockLoader).toHaveBeenCalledWith(
      "he-tieu-hoa",
      expect.anything(),
      expect.objectContaining({ shareGranted: false }),
    );
  });

  // D-213: phủ đủ 4 vai. Trợ giảng ACCEPTED và admin đều đi qua
  // `isOwnerOrAdmin` của `getCourseViewAccess`, nên KHÔNG bao giờ được thấy cổng
  // ghi danh — họ vốn đã có quyền, mời họ "ghi danh" là sai vai.
  it.each([
    ["trợ giảng ACCEPTED", { id: "co-1", role: "teacher", email: "co@x.com" }],
    ["admin", { id: "a-1", role: "admin", email: "a@x.com" }],
  ])("%s bỏ qua token, vào thẳng bài", async (_label, viewer) => {
    mockUser.mockResolvedValue(viewer as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "PRIVATE" });
    mockAccess.mockResolvedValue(access({ isOwnerOrAdmin: true, canViewContent: true }));
    mockLoader.mockResolvedValue(playerData() as never);

    await renderPage("tok");

    expect(screen.getByText("PLAYER")).toBeInTheDocument();
    expect(screen.queryByText("CLAIM")).toBeNull();
    expect(mockLoader).toHaveBeenCalledWith(
      "he-tieu-hoa",
      expect.anything(),
      expect.objectContaining({ shareGranted: false }),
    );
  });

  it("giáo viên KHÔNG phải nhân sự + token DRAFT ⇒ NOTICE:draft, không gọi getCoursePlayerData", async () => {
    mockUser.mockResolvedValue(teacher as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "DRAFT" });
    mockAccess.mockResolvedValue(access({ visibility: "DRAFT" }));

    await renderPage("tok");

    expect(screen.getByText("NOTICE:draft")).toBeInTheDocument();
    expect(screen.queryByText("PLAYER")).toBeNull();
    expect(mockLoader).not.toHaveBeenCalled();
  });

  it.each([
    ["chủ khoá", owner],
    ["trợ giảng ACCEPTED", { id: "co-1", role: "teacher", email: "co@x.com" }],
    ["admin", { id: "a-1", role: "admin", email: "a@x.com" }],
  ])("%s cầm token DRAFT (alreadyIn) ⇒ vào player, không hiện notice", async (_label, viewer) => {
    mockUser.mockResolvedValue(viewer as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "DRAFT" });
    mockAccess.mockResolvedValue(
      access({ visibility: "DRAFT", isOwnerOrAdmin: true, canView: true, canViewContent: true }),
    );
    mockLoader.mockResolvedValue({
      ...playerData(),
      course: { ...playerData().course, visibility: "DRAFT" },
      isOwnerOrAdmin: true,
    } as never);

    await renderPage("tok");

    expect(screen.getByText("PLAYER")).toBeInTheDocument();
    expect(screen.queryByText("NOTICE:draft")).toBeNull();
    expect(mockLoader).toHaveBeenCalledWith(
      "he-tieu-hoa",
      expect.anything(),
      expect.objectContaining({ shareGranted: false }),
    );
  });

  // Học viên ĐANG ghi danh một khoá bị chủ khoá gỡ về DRAFT: `canViewContent`
  // trả false cho DRAFT kể cả khi đã ghi danh, nên trước đây họ ăn 404 câm.
  it("khoá bị gỡ về DRAFT ⇒ học viên đã ghi danh cũng nhận trang giải thích, không 404", async () => {
    mockUser.mockResolvedValue(student as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "DRAFT" });
    mockAccess.mockResolvedValue(access({ visibility: "DRAFT" }));

    await renderPage("tok");

    expect(screen.getByText("NOTICE:draft")).toBeInTheDocument();
  });

  it("học sinh ĐÃ ghi danh đi thẳng vào bài, không thấy cổng ghi danh", async () => {
    mockUser.mockResolvedValue(student as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "PRIVATE" });
    mockAccess.mockResolvedValue(access({ canView: true, canViewContent: true }));
    mockLoader.mockResolvedValue(playerData() as never);

    await renderPage("tok");

    expect(screen.getByText("PLAYER")).toBeInTheDocument();
    expect(screen.queryByText("CLAIM")).toBeNull();
  });

  it("không phiên + share hợp lệ ⇒ redirect /login?next=<x-pathname>", async () => {
    mockUser.mockResolvedValue(null as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "PRIVATE" });

    await expect(renderPage("tok")).rejects.toThrow("NEXT_REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith(expect.stringContaining("/login?next="));
  });

  // Regression tự bắt được khi rà lại: token trong bookmark cũ đã bị xoay vòng.
  // Học viên vẫn ĐANG ghi danh nên phải vào học bình thường — token hỏng không
  // được cướp quyền mà họ có bằng đường khác.
  it("học sinh ĐÃ ghi danh + token đã xoay vòng ⇒ vào bài, KHÔNG hiện trang giải thích", async () => {
    mockUser.mockResolvedValue(student as never);
    mockShared.mockResolvedValue(null); // token không giải ra khoá nào
    mockLoader.mockResolvedValue(playerData() as never); // nhưng quyền ghi danh vẫn cho vào

    await renderPage("da-xoay-vong");

    expect(screen.getByText("PLAYER")).toBeInTheDocument();
    expect(screen.queryByText("NOTICE:invalid")).toBeNull();
    expect(mockLoader).toHaveBeenCalledWith(
      "he-tieu-hoa",
      expect.anything(),
      expect.objectContaining({ shareGranted: false }),
    );
  });

  it("người lạ + token đã xoay vòng ⇒ trang giải thích thay cho 404", async () => {
    mockUser.mockResolvedValue(student as never);
    mockShared.mockResolvedValue(null);
    mockLoader.mockResolvedValue(null as never); // không có quyền nào khác

    await renderPage("da-xoay-vong");

    expect(screen.getByText("NOTICE:invalid")).toBeInTheDocument();
  });

  it("không có token, không có quyền ⇒ vẫn notFound như cũ", async () => {
    mockUser.mockResolvedValue(student as never);
    mockLoader.mockResolvedValue(null as never);

    await expect(renderPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mockShared).not.toHaveBeenCalled();
  });
});

// Thân bài đọc thẳng từ R2 ở trang này, KHÔNG đi qua getLessonGate — nên nó phải tự
// kiểm khoá HIỆU LỰC của bài (chương/nhóm/bài, D-410), không chỉ khoá chương.
describe("learn page — không đọc thân bài khi bài đang khoá (D-410)", () => {
  const OPEN = {
    locked: false,
    reasons: [],
    hasPassword: false,
    availableFrom: null,
    availableUntil: null,
    scope: null,
    targetId: null,
  };
  const LOCKED_BY_SECTION = {
    ...OPEN,
    locked: true,
    reasons: ["password"],
    hasPassword: true,
    scope: "section",
    targetId: "s1",
  };
  /** Chương MỞ; chỉ khoá hiệu lực của bài thay đổi. */
  function withLesson(lessonLock: unknown) {
    const lesson = { id: "l1", type: "READING", lock: lessonLock };
    return {
      ...playerData(),
      enrolled: true,
      modules: [{ id: "m1", lock: OPEN, groups: [], lessons: [lesson] }],
    };
  }

  beforeEach(() => {
    mockUser.mockResolvedValue(student as never);
  });

  it("bài bị khoá ở tầng NHÓM (chương mở) ⇒ KHÔNG đọc R2", async () => {
    mockLoader.mockResolvedValue(withLesson(LOCKED_BY_SECTION) as never);
    await renderPage();
    expect(vi.mocked(readLessonContent)).not.toHaveBeenCalled();
  });

  it("bài mở ⇒ đọc R2 đúng một lần với đúng khoá học + bài", async () => {
    mockLoader.mockResolvedValue(withLesson(OPEN) as never);
    await renderPage();
    expect(vi.mocked(readLessonContent)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(readLessonContent)).toHaveBeenCalledWith("c1", "l1");
  });
});

describe("learn page — chế độ học thử (D-444)", () => {
  it("không phiên + trial=1 ⇒ redirect login", async () => {
    mockUser.mockResolvedValue(null as never);
    mockShared.mockResolvedValue(null);

    await expect(renderPage(undefined, { trial: "1" })).rejects.toThrow("NEXT_REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith(expect.stringContaining("/login?next="));
  });

  it("khách không phiên, không share, không trial ⇒ redirect về /login?next=... (phòng thủ)", async () => {
    mockUser.mockResolvedValue(null as never);
    mockShared.mockResolvedValue(null);

    await expect(renderPage()).rejects.toThrow("NEXT_REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith(
      expect.stringContaining("/login?next=%2Fcourses%2Fhe-tieu-hoa%2Flearn"),
    );
  });

  it("người đã đăng nhập có trial=1 ⇒ bỏ qua trial, đi luồng bình thường", async () => {
    mockUser.mockResolvedValue(student as never);
    mockAccess.mockResolvedValue(access({ canView: true, canViewContent: true }));
    mockLoader.mockResolvedValue(playerData() as never);

    await renderPage(undefined, { trial: "1" });

    expect(mockPane).toHaveBeenCalledWith(
      expect.objectContaining({
        courseSlug: "he-tieu-hoa",
      }),
    );
  });
});
