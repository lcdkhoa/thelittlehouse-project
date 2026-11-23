import { describe, expect, it } from "vitest";
import { describeKnownUserAgent, describeUserAgent } from "./user-agent";

const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/142.0.7444.157 Mobile Safari/537.36";

const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 " +
  "(KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";

const EDGE_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0";

const FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";

const CHROME_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 " +
  "(KHTML, like Gecko) CriOS/142.0.7444.99 Mobile/15E148 Safari/604.1";

const ZALO_ANDROID =
  "Mozilla/5.0 (Linux; Android 11; SM-A515F) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Zalo/23.06.01";

describe("describeUserAgent", () => {
  it("nhận diện Chrome trên Android", () => {
    expect(describeUserAgent(CHROME_ANDROID)).toBe("Chrome 142 · Android");
  });

  it("nhận diện Safari trên iPhone", () => {
    expect(describeUserAgent(SAFARI_IPHONE)).toBe("Safari 19 · iPhone");
  });

  it("ưu tiên Edge hơn Chrome trên Windows", () => {
    expect(describeUserAgent(EDGE_WINDOWS)).toBe("Edge 142 · Windows");
  });

  it("nhận diện Firefox trên Linux", () => {
    expect(describeUserAgent(FIREFOX_LINUX)).toBe("Firefox 140 · Linux");
  });

  it("nhận diện Chrome trên iOS", () => {
    expect(describeUserAgent(CHROME_IOS)).toBe("Chrome 142 · iPhone");
  });

  it("nhận diện Zalo in-app trên Android", () => {
    expect(describeUserAgent(ZALO_ANDROID)).toBe("Zalo · Android");
  });

  it("trả về dấu gạch ngang khi không nhận diện được", () => {
    expect(describeUserAgent("curl/8.0")).toBe("—");
  });

  it("trả về dấu gạch ngang với null", () => {
    expect(describeUserAgent(null)).toBe("—");
  });

  it("trả về dấu gạch ngang với chuỗi rỗng", () => {
    expect(describeUserAgent("")).toBe("—");
  });
});

describe("describeKnownUserAgent", () => {
  it("trả về null khi không nhận diện được", () => {
    expect(describeKnownUserAgent("curl/8.5.0")).toBeNull();
  });

  it("trả về null với chuỗi rỗng", () => {
    expect(describeKnownUserAgent("")).toBeNull();
  });

  it("trả về null với null", () => {
    expect(describeKnownUserAgent(null)).toBeNull();
  });

  it("trả về cùng nhãn với describeUserAgent khi nhận diện được", () => {
    expect(describeKnownUserAgent(CHROME_ANDROID)).toBe(describeUserAgent(CHROME_ANDROID));
    expect(describeKnownUserAgent(CHROME_ANDROID)).toBe("Chrome 142 · Android");
  });
});
