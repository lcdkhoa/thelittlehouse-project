import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));

import { createTransactionalNotification } from "@/lib/notifications";
import { notifyClassInvitees } from "./class-invite-notify";

const mockedNotify = vi.mocked(createTransactionalNotification);

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("notifyClassInvitees", () => {
  it("skips teacher accounts and notifies student accounts", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { id: "t1", role: "teacher" },
      { id: "s1", role: "student" },
    ]);
    prismaMock.course.findUnique.mockResolvedValue({ title: "Algebra" });

    await notifyClassInvitees({
      emails: ["t@x.com", "s@x.com"],
      courseId: "c1",
      classId: "cls1",
      createdBy: "owner1",
    });

    expect(mockedNotify).toHaveBeenCalledTimes(1);
    expect(mockedNotify).toHaveBeenCalledWith({
      userId: "s1",
      title: "Bạn được mời vào một lớp",
      body: 'Bạn được mời vào một lớp của khoá "Algebra".',
      ctaUrl: "/my-learning",
      icon: "GroupsOutlined",
      data: { courseId: "c1", classId: "cls1" },
      createdBy: "owner1",
    });
  });

  it("continues notifying remaining invitees when one notification fails", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.user.findMany.mockResolvedValue([
      { id: "s1", role: "student" },
      { id: "s2", role: "student" },
    ]);
    prismaMock.course.findUnique.mockResolvedValue({ title: "Algebra" });
    mockedNotify
      .mockRejectedValueOnce(new Error("notif down"))
      .mockResolvedValueOnce(undefined as never);

    await expect(
      notifyClassInvitees({
        emails: ["s1@x.com", "s2@x.com"],
        courseId: "c1",
        classId: "cls1",
        createdBy: "owner1",
      }),
    ).resolves.toBeUndefined();

    expect(mockedNotify).toHaveBeenCalledTimes(2);
    expect(mockedNotify).toHaveBeenNthCalledWith(2, expect.objectContaining({ userId: "s2" }));
    errSpy.mockRestore();
  });

  it("catches outer errors without throwing", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.user.findMany.mockRejectedValue(new Error("db down"));

    await expect(
      notifyClassInvitees({
        emails: ["s1@x.com"],
        courseId: "c1",
        classId: "cls1",
        createdBy: null,
      }),
    ).resolves.toBeUndefined();

    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });
});
