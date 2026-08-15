import { describe, expect, it, vi } from "vitest";
import { screen, userEvent } from "../../../test/render";
import { renderWithProviders } from "../../../test/render";
import CertificateLookup from "./CertificateLookup";

/** Ô nhập mã chứng chỉ trên `/verify` (D-388). */

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

function setup(locale: "vi" | "en" = "vi") {
  push.mockClear();
  renderWithProviders(<CertificateLookup />, { locale });
  return {
    input: screen.getByLabelText(/Mã chứng chỉ|Credential ID/),
    submit: screen.getByRole("button", { name: /Tra cứu|Check/ }),
  };
}

describe("CertificateLookup", () => {
  it("sends a well-formed code straight to the result page", async () => {
    const { input, submit } = setup();
    await userEvent.type(input, "LH-7K3D-9QX2");
    await userEvent.click(submit);
    expect(push).toHaveBeenCalledWith("/verify/LH-7K3D-9QX2");
  });

  it("accepts the code the way people actually type it", async () => {
    // Chữ thường, không gạch nối, không tiền tố — vẫn phải ra đúng một mã.
    const { input, submit } = setup();
    await userEvent.type(input, "7k3d9qx2");
    await userEvent.click(submit);
    expect(push).toHaveBeenCalledWith("/verify/LH-7K3D-9QX2");
  });

  it("shows the error under the field and goes nowhere when the code is wrong", async () => {
    // Lỗi thuộc về đúng một ô ⇒ helper text ngay dưới ô, không toast (D-317).
    const { input, submit } = setup();
    await userEvent.type(input, "khong-phai-ma");
    await userEvent.click(submit);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText(/không đúng dạng/i)).toBeInTheDocument();
  });

  it("refuses an empty submit instead of navigating to a blank code", async () => {
    const { submit } = setup();
    await userEvent.click(submit);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText(/không đúng dạng/i)).toBeInTheDocument();
  });

  it("never disables the submit button — a disabled button hides which field is wrong", async () => {
    const { submit } = setup();
    expect(submit).not.toBeDisabled();
    await userEvent.click(submit);
    expect(submit).not.toBeDisabled();
  });

  it("clears the error as soon as the code becomes valid again", async () => {
    const { input, submit } = setup();
    await userEvent.type(input, "123");
    await userEvent.click(submit);
    expect(screen.getByText(/không đúng dạng/i)).toBeInTheDocument();

    await userEvent.type(input, "45678");
    expect(screen.queryByText(/không đúng dạng/i)).not.toBeInTheDocument();
  });

  it("keeps the error visible while the code is still wrong", async () => {
    const { input, submit } = setup();
    await userEvent.type(input, "123");
    await userEvent.click(submit);
    await userEvent.type(input, "4");
    expect(screen.getByText(/không đúng dạng/i)).toBeInTheDocument();
  });

  it("speaks the reader's language", async () => {
    const { input, submit } = setup("en");
    await userEvent.type(input, "nope");
    await userEvent.click(submit);
    expect(screen.getByText(/not a valid credential/i)).toBeInTheDocument();
  });
});
