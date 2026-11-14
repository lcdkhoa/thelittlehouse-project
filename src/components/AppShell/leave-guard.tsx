"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type JSX,
  type MouseEvent,
  type ReactNode,
} from "react";
import Link from "next/link";

export type LeaveHandler = (href: string) => boolean;

interface LeaveGuardContextValue {
  getHandler: () => LeaveHandler | null;
  setHandler: (handler: LeaveHandler | null) => void;
}

const LeaveGuardContext = createContext<LeaveGuardContextValue | null>(null);

export function ShellLeaveGuardProvider({ children }: { children: ReactNode }): JSX.Element {
  const handlerRef = useRef<LeaveHandler | null>(null);

  const value = useMemo<LeaveGuardContextValue>(
    () => ({
      getHandler: () => handlerRef.current,
      setHandler: (handler) => {
        handlerRef.current = handler;
      },
    }),
    [],
  );

  return <LeaveGuardContext.Provider value={value}>{children}</LeaveGuardContext.Provider>;
}

export function useShellLeaveGuard(handler: LeaveHandler | null): void {
  const ctx = useContext(LeaveGuardContext);
  const latestRef = useRef<LeaveHandler | null>(handler);
  latestRef.current = handler;

  const enabled = handler !== null;

  useEffect(() => {
    if (!ctx) return;
    if (!enabled) {
      ctx.setHandler(null);
      return;
    }
    const wrapper: LeaveHandler = (href) => latestRef.current?.(href) ?? false;
    ctx.setHandler(wrapper);
    return () => {
      if (ctx.getHandler() === wrapper) {
        ctx.setHandler(null);
      }
    };
  }, [ctx, enabled]);
}

function hrefToString(href: ComponentProps<typeof Link>["href"]): string {
  if (typeof href === "string") return href;
  const pathname = href.pathname ?? "";
  const search = href.search ?? "";
  const hash = href.hash ?? "";
  return `${pathname}${search}${hash}`;
}

export function GuardedLink({ onClick, href, ...rest }: ComponentProps<typeof Link>): JSX.Element {
  const ctx = useContext(LeaveGuardContext);

  const handleClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(event);
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      ) {
        return;
      }
      const handler = ctx?.getHandler();
      if (handler && handler(hrefToString(href))) {
        event.preventDefault();
      }
    },
    [ctx, href, onClick],
  );

  return <Link href={href} onClick={handleClick} {...rest} />;
}
