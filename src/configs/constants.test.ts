import { describe, expect, it } from "vitest";
import { getBrand } from "@/brands/registry";
import {
  AUTH,
  DEFAULT_ROUTE,
  HOME,
  SIGNUP_ROLES,
  SITE_NAME,
  SITE_TITLE,
} from "./constants";

/**
 * App-wide constants. The site name/title derive from the DEFAULT brand (per-
 * request surfaces read via useBrand/getRequestBrand instead), and admin is
 * deliberately absent from the self-serve signup roles.
 */
describe("constants", () => {
  it("routes point at the canonical roots", () => {
    expect(HOME).toBe("/");
    expect(DEFAULT_ROUTE).toBe("/courses");
  });

  it("SITE_NAME / SITE_TITLE mirror the default brand", () => {
    const brand = getBrand();
    expect(SITE_NAME).toBe(brand.siteName);
    expect(SITE_TITLE).toBe(brand.siteTitle);
  });

  it("AUTH is enabled and wires the four auth routes", () => {
    expect(AUTH.enabled).toBe(true);
    expect(AUTH.routes.signIn).toBe("/login");
    expect(AUTH.routes.signUp).toBe("/signup");
    expect(AUTH.routes.account).toBe("/account");
    expect(AUTH.routes.verify).toBe("/verify-email");
  });

  it("self-serve signup offers student + teacher but never admin", () => {
    expect(SIGNUP_ROLES).toContain("student");
    expect(SIGNUP_ROLES).toContain("teacher");
    expect(SIGNUP_ROLES).not.toContain("admin");
  });
});
