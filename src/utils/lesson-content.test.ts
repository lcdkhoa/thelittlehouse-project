import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("./cloudflare-bucket", () => ({
  getObjectText: vi.fn(),
  deleteObject: vi.fn(),
  getR2Bucket: () => "test-bucket",
  getR2Client: () => ({ send }),
}));

import {
  deleteLessonContent,
  lessonContentKey,
  readLessonContent,
  writeLessonContent,
} from "./lesson-content";
import { deleteObject, getObjectText } from "./cloudflare-bucket";

const mockedGetObjectText = vi.mocked(getObjectText);
const mockedDeleteObject = vi.mocked(deleteObject);

beforeEach(() => vi.clearAllMocks());

describe("lessonContentKey", () => {
  it("builds the R2 key from course + lesson id", () => {
    expect(lessonContentKey("c1", "l1")).toBe("courses/c1/lessons/l1.json");
  });
});

describe("readLessonContent", () => {
  it("returns null when the object is absent", async () => {
    mockedGetObjectText.mockResolvedValue(null);
    expect(await readLessonContent("c1", "l1")).toBeNull();
    expect(mockedGetObjectText).toHaveBeenCalledWith("courses/c1/lessons/l1.json");
  });

  it("parses stored JSON", async () => {
    mockedGetObjectText.mockResolvedValue('{"type":"doc","content":[]}');
    expect(await readLessonContent("c1", "l1")).toEqual({ type: "doc", content: [] });
  });

  it("returns null on malformed JSON", async () => {
    mockedGetObjectText.mockResolvedValue("{not json");
    expect(await readLessonContent("c1", "l1")).toBeNull();
  });
});

describe("writeLessonContent", () => {
  it("PUTs the serialized content at the lesson key", async () => {
    send.mockResolvedValue({});
    await writeLessonContent("c1", "l1", { type: "doc" });

    expect(send).toHaveBeenCalledOnce();
    const command = send.mock.calls[0][0];
    expect(command.input.Key).toBe("courses/c1/lessons/l1.json");
    expect(command.input.Bucket).toBe("test-bucket");
    expect(command.input.Body).toBe(JSON.stringify({ type: "doc" }));
  });
});

describe("deleteLessonContent", () => {
  it("deletes the object at the lesson key", async () => {
    mockedDeleteObject.mockResolvedValue(undefined);
    await deleteLessonContent("c1", "l1");
    expect(mockedDeleteObject).toHaveBeenCalledWith("courses/c1/lessons/l1.json");
  });
});
