/**
 * Nhận diện trình duyệt và hệ điều hành từ chuỗi User-Agent.
 * Chỉ dùng regex, không phụ thuộc thư viện ngoài.
 */

const UNKNOWN = "—";

type Browser = { name: string; major?: string };

const BROWSERS: ReadonlyArray<{ name: string; re: RegExp }> = [
  { name: "Edge", re: /Edg\/(\d+)/ },
  { name: "Opera", re: /OPR\/(\d+)/ },
  { name: "Samsung Internet", re: /SamsungBrowser\/(\d+)/ },
  { name: "Firefox", re: /Firefox\/(\d+)/ },
  { name: "Chrome", re: /Chrome\/(\d+)|CriOS\/(\d+)/ },
  { name: "Safari", re: /Version\/(\d+).*Safari/ },
  { name: "Zalo", re: /Zalo/ },
  { name: "Facebook", re: /FBAN|FBAV/ },
];

const SYSTEMS: ReadonlyArray<{ name: string; re: RegExp }> = [
  { name: "iPhone", re: /iPhone/ },
  { name: "iPad", re: /iPad/ },
  { name: "Android", re: /Android/ },
  { name: "Windows", re: /Windows NT/ },
  { name: "macOS", re: /Mac OS X|Macintosh/ },
  { name: "ChromeOS", re: /CrOS/ },
  { name: "Linux", re: /Linux/ },
];

/** Tìm trình duyệt đầu tiên khớp, kèm số phiên bản chính nếu có. */
function detectBrowser(ua: string): Browser | null {
  for (const { name, re } of BROWSERS) {
    const match = re.exec(ua);
    if (!match) continue;
    const groups: Array<string | undefined> = match.slice(1);
    const major = groups.find((value) => value !== undefined);
    return major === undefined ? { name } : { name, major };
  }
  return null;
}

/** Tìm hệ điều hành đầu tiên khớp. */
function detectSystem(ua: string): string | null {
  for (const { name, re } of SYSTEMS) {
    if (re.test(ua)) return name;
  }
  return null;
}

/** Ghép nhãn trình duyệt, kèm phiên bản chính nếu có. */
function browserLabel(browser: Browser | null): string | null {
  if (!browser) return null;
  return browser.major ? `${browser.name} ${browser.major}` : browser.name;
}

/** Like describeUserAgent, but null when nothing was recognised (no "—" placeholder). */
export function describeKnownUserAgent(ua: string | null | undefined): string | null {
  if (!ua || ua.trim() === "") return null;

  const browser = browserLabel(detectBrowser(ua));
  const system = detectSystem(ua);

  if (browser && system) return `${browser} · ${system}`;
  return browser ?? system ?? null;
}

/** Trả về "<Browser> <major> · <OS>"; thiếu phần nào thì bỏ phần đó. */
export function describeUserAgent(ua: string | null | undefined): string {
  return describeKnownUserAgent(ua) ?? UNKNOWN;
}
