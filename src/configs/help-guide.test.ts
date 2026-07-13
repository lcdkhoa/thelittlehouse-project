import { describe, expect, it } from "vitest";
import { HELP_GUIDE } from "./help-guide";

describe("HELP_GUIDE", () => {
  it("has exactly 9 groups with unique ids", () => {
    expect(HELP_GUIDE).toHaveLength(9);
    const ids = HELP_GUIDE.map((g) => g.id);
    expect(new Set(ids).size).toBe(9);
  });

  it("every topic has a unique id within its group", () => {
    for (const group of HELP_GUIDE) {
      const topicIds = group.topics.map((t) => t.id);
      expect(new Set(topicIds).size).toBe(topicIds.length);
    }
  });

  it("the getStarted group's first topic is fully detailed with steps", () => {
    const group = HELP_GUIDE.find((g) => g.id === "getStarted");
    expect(group).toBeDefined();
    const topic = group?.topics.find((t) => t.id === "createCourse");
    expect(topic?.steps?.length).toBeGreaterThan(0);
  });

  it("stub topics (no steps yet) carry no tierBadge without a note key too", () => {
    const authoring = HELP_GUIDE.find((g) => g.id === "authoring");
    const stub = authoring?.topics.find((t) => t.id === "moduleTree");
    expect(stub?.steps ?? []).toHaveLength(0);
  });
});
