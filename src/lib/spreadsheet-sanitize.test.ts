import { describe, expect, it } from "vitest";
import { sanitizeExcelText } from "@/lib/spreadsheet-sanitize";

describe("sanitizeExcelText", () => {
  it("prefixes OWASP formula triggers (=, +, -, @, tab, CR) with a single quote", () => {
    expect(sanitizeExcelText("=SUM(A1:A10)")).toBe("'=SUM(A1:A10)");
    expect(sanitizeExcelText("+cmd")).toBe("'+cmd");
    expect(sanitizeExcelText("-danger")).toBe("'-danger");
    expect(sanitizeExcelText("@cmd")).toBe("'@cmd");
    expect(sanitizeExcelText("\t=1+1")).toBe("'\t=1+1");
    expect(sanitizeExcelText("\r=1+1")).toBe("'\r=1+1");
  });

  it("leaves ordinary text and nullish/empty values unchanged (no trim)", () => {
    expect(sanitizeExcelText("Alice")).toBe("Alice");
    expect(sanitizeExcelText("  Nguyễn Văn A ")).toBe("  Nguyễn Văn A ");
    expect(sanitizeExcelText("")).toBe("");
    expect(sanitizeExcelText(null)).toBe("");
    expect(sanitizeExcelText(undefined)).toBe("");
  });
});
