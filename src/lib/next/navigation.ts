import { useCallback } from "react";
import {
  useLocation,
  useNavigate,
  useParams as useRouterParams,
  useSearchParams as useRouterSearchParams,
} from "react-router-dom";

export const REFRESH_EVENT = "crease:refresh";

/**
 * `next/navigation` compatibility shim.
 *
 * `refresh()` previously re-ran a server component. There is no server now, so
 * it broadcasts an event that data-backed pages listen to and refetch from the
 * local database.
 */
export function useRouter() {
  const navigate = useNavigate();
  const refresh = useCallback(() => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(REFRESH_EVENT));
    }
  }, []);

  return {
    push: (href: string) => navigate(href),
    replace: (href: string) => navigate(href, { replace: true }),
    back: () => navigate(-1),
    forward: () => navigate(1),
    refresh,
    prefetch: () => undefined,
  };
}

export function usePathname(): string {
  return useLocation().pathname;
}

export function useSearchParams() {
  return useRouterSearchParams();
}

export function useParams<T extends Record<string, string | undefined>>(): T {
  return useRouterParams() as T;
}

export function redirect(_path: string): never {
  throw new Error("redirect() is not available in the local router.");
}

export function notFound(): never {
  throw new Error("notFound() is not available in the local router.");
}
