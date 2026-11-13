import { describe, expect, it } from "vitest";
import { ADMIN_NAV_GROUPS, isAdminNavActive, type AdminNavItemDef } from "./admin-nav-items";

describe("admin-nav-items", () => {
  it("defines five groups in order with the spec hrefs", () => {
    expect(ADMIN_NAV_GROUPS).toHaveLength(5);

    const [overview, people, revenue, comms, system] = ADMIN_NAV_GROUPS;

    expect(overview.labelKey).toBe("admin.nav.group.overview");
    expect(overview.items.map((i) => ({ href: i.href, exact: i.exact }))).toEqual([
      { href: "/admin", exact: true },
    ]);

    expect(people.labelKey).toBe("admin.nav.group.people");
    expect(people.items.map((i) => ({ href: i.href, badgeKey: i.badgeKey }))).toEqual([
      { href: "/admin/users", badgeKey: undefined },
      { href: "/admin/courses", badgeKey: undefined },
      { href: "/admin/certificates", badgeKey: "certificates" },
    ]);

    expect(revenue.labelKey).toBe("admin.nav.group.revenue");
    expect(revenue.items.map((i) => ({ href: i.href, badgeKey: i.badgeKey }))).toEqual([
      { href: "/admin/orders", badgeKey: "orders" },
      { href: "/admin/plans", badgeKey: undefined },
      { href: "/admin/discounts", badgeKey: undefined },
    ]);

    expect(comms.labelKey).toBe("admin.nav.group.comms");
    expect(comms.items.map((i) => i.href)).toEqual(["/admin/notifications"]);

    expect(system.labelKey).toBe("admin.nav.group.system");
    expect(system.items.map((i) => ({ href: i.href, badgeKey: i.badgeKey }))).toEqual([
      { href: "/admin/audits", badgeKey: undefined },
      { href: "/admin/health", badgeKey: "health" },
    ]);
  });

  it("today is active only on /admin", () => {
    const todayItem: AdminNavItemDef = {
      href: "/admin",
      labelKey: "admin.nav.today",
      icon: () => null,
      exact: true,
    };

    expect(isAdminNavActive(todayItem, "/admin")).toBe(true);
    expect(isAdminNavActive(todayItem, "/admin/")).toBe(false);
    expect(isAdminNavActive(todayItem, "/admin/users")).toBe(false);
    expect(isAdminNavActive(todayItem, "/admin/audits")).toBe(false);
    expect(isAdminNavActive(todayItem, "/courses")).toBe(false);
  });

  it("users is active on /admin/users/abc but not on /admin/usersx", () => {
    const usersItem: AdminNavItemDef = {
      href: "/admin/users",
      labelKey: "admin.nav.users",
      icon: () => null,
    };

    expect(isAdminNavActive(usersItem, "/admin/users")).toBe(true);
    expect(isAdminNavActive(usersItem, "/admin/users/abc")).toBe(true);
    expect(isAdminNavActive(usersItem, "/admin/users/abc/edit")).toBe(true);
    expect(isAdminNavActive(usersItem, "/admin/usersx")).toBe(false);
    expect(isAdminNavActive(usersItem, "/admin")).toBe(false);
  });
});
