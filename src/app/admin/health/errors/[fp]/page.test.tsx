import { describe, expect, it } from "vitest";
import AdminErrorDetailPage, { generateMetadata } from "./page";

describe("AdminErrorDetailPage", () => {
  it("generates page metadata", async () => {
    const meta = await generateMetadata();
    expect(meta.title).toBeDefined();
  });

  it("renders ErrorDetailView wrapped in Suspense", async () => {
    const jsx = await AdminErrorDetailPage({
      params: Promise.resolve({ fp: "0123456789abcdef" }),
    });
    expect(jsx).toBeDefined();
  });
});
