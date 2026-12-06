/**
 * In-process API router.
 *
 * The previous build ran these handlers inside Next.js route files. The native
 * application has no server, so the very same modules are loaded by Vite and
 * dispatched from the WebView. Components keep calling `apiFetch("/api/...")`
 * and never learn that the request never left the device.
 */

type RouteModule = Record<string, unknown>;

interface RouteEntry {
  pattern: RegExp;
  paramNames: string[];
  loader: () => Promise<RouteModule>;
  dynamicSegments: number;
}

const modules = import.meta.glob<RouteModule>("../../app/api/**/route.ts");

function toRoute(path: string, loader: () => Promise<RouteModule>): RouteEntry {
  const clean = path.replace(/^.*?\/app\/api/, "").replace(/\/route\.ts$/, "");
  const segments = clean.split("/").filter(Boolean);
  const paramNames: string[] = [];
  let dynamicSegments = 0;

  const source = segments
    .map((segment) => {
      const match = /^\[(.+)\]$/.exec(segment);
      if (match) {
        paramNames.push(match[1]);
        dynamicSegments += 1;
        return "([^/]+)";
      }
      return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");

  return {
    pattern: new RegExp(`^/api/${source}/?$`),
    paramNames,
    loader,
    dynamicSegments,
  };
}

const routes: RouteEntry[] = Object.entries(modules)
  .map(([path, loader]) => toRoute(path, loader))
  // Static routes win over dynamic ones, then longer routes win.
  .sort((left, right) => {
    if (left.dynamicSegments !== right.dynamicSegments) {
      return left.dynamicSegments - right.dynamicSegments;
    }
    return right.paramNames.length - left.paramNames.length;
  });

function baseUrl(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    const origin = window.location.origin;
    // Tauri uses `tauri://localhost` on iOS/macOS/Linux. Constructing a
    // `Request` with a non-HTTP scheme can throw in WebKit, so normalise to an
    // HTTP base. The router only keys on the pathname.
    if (/^https?:\/\//i.test(origin)) return origin;
  }
  return "http://localhost";
}

export async function localApiFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const rawUrl =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  const absolute = rawUrl.startsWith("http")
    ? rawUrl
    : new URL(rawUrl, baseUrl()).href;

  const request =
    input instanceof Request ? new Request(input, init) : new Request(absolute, init);
  const pathname = new URL(request.url).pathname;

  const entry = routes.find((candidate) => candidate.pattern.test(pathname));
  if (!entry) {
    return Response.json(
      { error: `No local handler for ${pathname}.` },
      { status: 404 },
    );
  }

  const match = entry.pattern.exec(pathname);
  const params: Record<string, string> = {};
  entry.paramNames.forEach((name, index) => {
    params[name] = decodeURIComponent(match?.[index + 1] ?? "");
  });

  const module = await entry.loader();
  const handler = module[request.method.toUpperCase()];
  if (typeof handler !== "function") {
    return Response.json(
      { error: `Method ${request.method} is not supported here.` },
      { status: 405 },
    );
  }

  try {
    return await (
      handler as (
        request: Request,
        context: { params: Promise<Record<string, string>> },
      ) => Promise<Response>
    )(request, { params: Promise.resolve(params) });
  } catch (error) {
    console.error("[local-api]", error);
    return Response.json(
      { error: error instanceof Error ? error.message : "Local API failure." },
      { status: 500 },
    );
  }
}

export function installLocalApi(): void {
  if (typeof window === "undefined") return;
  const nativeFetch = window.fetch.bind(window);
  const sameOrigin = (url: string): boolean => {
    if (!/^https?:\/\//i.test(url)) return true;
    try {
      return new URL(url).origin === window.location.origin;
    } catch {
      return false;
    }
  };
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const path = url.startsWith("http")
      ? new URL(url).pathname
      : url.split("?")[0];
    // Absolute cloud URLs (auth, sync) must reach the network. Only same-origin
    // /api/* calls are dispatched to the in-process router.
    if (path.startsWith("/api/") && sameOrigin(url)) {
      return localApiFetch(input, init);
    }
    return nativeFetch(input, init);
  };
}
