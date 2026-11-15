export const RAIL_COOKIE = "lh_rail";

export type RailState = "expanded" | "collapsed";

export function parseRailCookie(value: string | undefined): RailState {
  return value === "collapsed" ? "collapsed" : "expanded";
}

export function serializeRailCookie(state: RailState): string {
  return `${RAIL_COOKIE}=${state}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
