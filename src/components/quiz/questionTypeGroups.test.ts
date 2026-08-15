import { describe, expect, it } from "vitest";
import {
  groupsForTypes,
  QUESTION_TYPE_GROUP_DEFS,
  type QuestionTypeGroupId,
} from "./questionTypeGroups";

describe("QUESTION_TYPE_GROUP_DEFS", () => {
  it("places ORDERING in the drag group with CLASSIFICATION", () => {
    const drag = QUESTION_TYPE_GROUP_DEFS.find((g) => g.id === "drag");
    expect(drag?.typeKeys).toEqual(["CLASSIFICATION", "ORDERING"]);
  });

  it("keeps GROUP as a structure-only type (not a child type)", () => {
    const structure = QUESTION_TYPE_GROUP_DEFS.find((g) => g.id === "structure");
    expect(structure?.typeKeys).toEqual(["GROUP"]);

    const allChildTypes = QUESTION_TYPE_GROUP_DEFS.filter((g) => g.id !== "structure").flatMap(
      (g) => g.typeKeys,
    );
    expect(allChildTypes).not.toContain("GROUP");
  });

  it("preserves canonical group order", () => {
    const ids = QUESTION_TYPE_GROUP_DEFS.map((g) => g.id);
    expect(ids).toEqual([
      "choose",
      "type",
      "pair",
      "drag",
      "visual",
      "structure",
    ] satisfies QuestionTypeGroupId[]);
  });
});

describe("groupsForTypes", () => {
  it("filters to allowed types and drops empty groups", () => {
    expect(groupsForTypes(["SINGLE_CHOICE", "ORDERING", "GROUP"])).toEqual([
      { id: "choose", typeKeys: ["SINGLE_CHOICE"] },
      { id: "drag", typeKeys: ["ORDERING"] },
      { id: "structure", typeKeys: ["GROUP"] },
    ]);
  });

  it("returns an empty list when nothing is allowed", () => {
    expect(groupsForTypes([])).toEqual([]);
  });
});
