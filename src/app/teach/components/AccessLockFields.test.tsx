import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import AccessLockFields, {
  AccessLockChips,
  accessLockBody,
  accessLockWindowInvalid,
  initialAccessLock,
  type AccessLockScope,
  type AccessLockValue,
} from "./AccessLockFields";

// Cổng khoá truy cập tính trên tier CHỦ KHOÁ (D-219). Actor-tier cố ý "cho phép hết"
// để test chứng minh component KHÔNG đọc nó: co-teacher free của owner premium (và
// ngược lại) phải thấy padlock theo owner.
const owner = vi.hoisted(() => ({ allowed: true }));
const authUser = vi.hoisted(() => ({ role: "teacher" }));
const openUpgrade = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/OwnerEntitlementContext", () => ({ useOwnerFeature: () => owner.allowed }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", role: authUser.role } }),
}));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ has: () => true, openUpgrade }),
}));

beforeEach(() => {
  owner.allowed = true;
  authUser.role = "teacher";
  openUpgrade.mockClear();
});

describe("accessLockBody", () => {
  const base = initialAccessLock({});
  it("không gõ mật khẩu ⇒ KHÔNG gửi password (giữ nguyên hash)", () => {
    expect(accessLockBody(base)).toEqual({ availableFrom: null, availableUntil: null });
  });
  it("gõ mật khẩu ⇒ gửi chuỗi", () => {
    expect(accessLockBody({ ...base, password: "pw" }).password).toBe("pw");
  });
  it("bật Gỡ mật khẩu ⇒ gửi null, kể cả khi ô còn chữ", () => {
    expect(accessLockBody({ ...base, password: "pw", clearPassword: true }).password).toBeNull();
  });
  it("ngày gửi dạng ISO", () => {
    const from = new Date("2026-10-10T00:00:00Z");
    expect(accessLockBody({ ...base, from }).availableFrom).toBe(from.toISOString());
  });
});

describe("initialAccessLock", () => {
  it("nhận chuỗi ISO lẫn Date, null ⇒ null", () => {
    const v = initialAccessLock({
      availableFrom: "2026-10-10T00:00:00.000Z",
      availableUntil: null,
    });
    expect(v.from).toEqual(new Date("2026-10-10T00:00:00.000Z"));
    expect(v.until).toBeNull();
    expect(v.password).toBe("");
    expect(v.clearPassword).toBe(false);
  });
});

describe("accessLockWindowInvalid", () => {
  it("from > until ⇒ true; một phía hoặc đúng thứ tự ⇒ false", () => {
    const v = initialAccessLock({});
    expect(accessLockWindowInvalid({ ...v, from: new Date(2), until: new Date(1) })).toBe(true);
    expect(accessLockWindowInvalid({ ...v, from: new Date(2) })).toBe(false);
    expect(accessLockWindowInvalid({ ...v, from: new Date(1), until: new Date(2) })).toBe(false);
  });
});

function Harness({
  scope = "section",
  hasPassword = false,
  showWindowError = false,
  initial = initialAccessLock({}),
  onValue,
}: {
  scope?: AccessLockScope;
  hasPassword?: boolean;
  showWindowError?: boolean;
  initial?: AccessLockValue;
  onValue?: (v: AccessLockValue) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <AccessLockFields
      scope={scope}
      hasPassword={hasPassword}
      value={value}
      onChange={(v) => {
        setValue(v);
        onValue?.(v);
      }}
      busy={false}
      showWindowError={showWindowError}
      idPrefix="t-access"
    />
  );
}

const render = (props: Parameters<typeof Harness>[0] = {}) =>
  renderWithProviders(<Harness {...props} />, { locale: "en" });

describe("AccessLockFields — cổng theo tier CHỦ KHOÁ (D-219)", () => {
  it("chủ khoá có gói ⇒ ô mật khẩu bật, không có padlock", () => {
    render();
    expect(document.querySelector('input[type="password"]')).not.toBeDisabled();
    expect(screen.queryByTestId("lock-icon")).not.toBeInTheDocument();
  });

  it("chủ khoá KHÔNG có gói (dù actor có) ⇒ ô mật khẩu tắt + padlock; bấm dòng gate mời nâng gói", () => {
    owner.allowed = false;
    render();
    expect(document.querySelector('input[type="password"]')).toBeDisabled();
    expect(screen.getByTestId("lock-icon")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("lock-icon"));
    expect(openUpgrade).toHaveBeenCalledWith("module_access_lock");
  });

  it("chủ khoá KHÔNG có gói + actor là admin ⇒ ô mật khẩu bật, không có padlock", () => {
    owner.allowed = false;
    authUser.role = "admin";
    render();
    expect(document.querySelector('input[type="password"]')).not.toBeDisabled();
    expect(screen.queryByTestId("lock-icon")).not.toBeInTheDocument();
  });
});

describe("AccessLockFields — hành vi form", () => {
  it("gõ mật khẩu cập nhật giá trị; có hash sẵn ⇒ nhãn 'new password' + bật được Gỡ mật khẩu", () => {
    const seen: AccessLockValue[] = [];
    render({ hasPassword: true, onValue: (v) => seen.push(v) });
    fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
      target: { value: "abc" },
    });
    expect(seen.at(-1)?.password).toBe("abc");
    fireEvent.click(screen.getByRole("switch"));
    expect(seen.at(-1)?.clearPassword).toBe(true);
    // Gỡ mật khẩu ⇒ ô mật khẩu bị khoá để khỏi gõ hai ý trái nhau.
    expect(document.querySelector('input[type="password"]')).toBeDisabled();
  });

  it("chưa có hash ⇒ không có công tắc Gỡ mật khẩu", () => {
    render({ hasPassword: false });
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("nhóm: hiện cảnh báo xoá nhóm gỡ khoá khỏi các bài (BR-14); chương và bài thì không", () => {
    const { unmount } = render({ scope: "section" });
    expect(screen.getByText(/Deleting the sub-module removes its lock/i)).toBeInTheDocument();
    unmount();
    render({ scope: "lesson" });
    expect(screen.queryByText(/Deleting the sub-module removes its lock/i)).not.toBeInTheDocument();
  });

  it("helper text mật khẩu theo tầng", () => {
    const { unmount } = render({ scope: "section" });
    expect(screen.getByText("Leave blank to keep the sub-module unlocked.")).toBeInTheDocument();
    unmount();
    render({ scope: "lesson" });
    expect(screen.getByText("Leave blank to keep the lesson unlocked.")).toBeInTheDocument();
  });

  it("lịch sai + showWindowError ⇒ báo lỗi tầng field; chưa submit ⇒ im lặng", () => {
    const bad = {
      ...initialAccessLock({}),
      from: new Date("2026-10-10"),
      until: new Date("2026-10-01"),
    };
    const { unmount } = render({ initial: bad, showWindowError: true });
    expect(screen.getByText(/must be on or before/i)).toBeInTheDocument();
    unmount();
    render({ initial: bad, showWindowError: false });
    expect(screen.queryByText(/must be on or before/i)).not.toBeInTheDocument();
  });
});

describe("AccessLockChips", () => {
  it("không khoá ⇒ không render gì", () => {
    const { container } = renderWithProviders(
      <AccessLockChips hasPassword={false} hasSchedule={false} />,
      { locale: "en" },
    );
    expect(container).toBeEmptyDOMElement();
  });
  it("có mật khẩu và/hoặc lịch ⇒ chip tương ứng", () => {
    renderWithProviders(<AccessLockChips hasPassword hasSchedule />, { locale: "en" });
    expect(screen.getByText("Password")).toBeInTheDocument();
    expect(screen.getByText("Schedule")).toBeInTheDocument();
  });
});
