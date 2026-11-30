"use client";
import { usePathname } from "next/navigation";
import { RESOURCE_SIGNUP_PATHS, SUBSCRIBE_PATH } from "@/lib/newsletter/copy";

/** Footer newsletter signup wrapper: hidden on /subscribe/ (itself the signup) and on pages with their own resource signup. */
export function FooterSignupSlot({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === SUBSCRIBE_PATH || pathname === SUBSCRIBE_PATH.replace(/\/$/, "")) return null;
  if (RESOURCE_SIGNUP_PATHS.some((p) => pathname === p || pathname === p.replace(/\/$/, ""))) return null;
  return <>{children}</>;
}
