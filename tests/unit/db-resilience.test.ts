import { describe, expect, it } from "vitest";
import type { Client } from "@libsql/client";
import {
  DatabaseConfigError,
  resolveDatabaseConfig,
} from "@/lib/db/config";
import {
  isClosedClientError,
  isDatabaseConnectivityError,
  isPreConnectionError,
} from "@/lib/db/errors";
import {
  createResilientClient,
  createResilientFetch,
} from "@/lib/db/retry";

function connectTimeout(): TypeError {
  const cause = Object.assign(new Error("Connect Timeout Error"), {
    name: "ConnectTimeoutError",
    code: "UND_ERR_CONNECT_TIMEOUT",
  });
  return new TypeError("fetch failed", { cause });
}

describe("resolveDatabaseConfig", () => {
  it("selects Turso and trims both values", () => {
    expect(
      resolveDatabaseConfig({
        TURSO_DATABASE_URL: "  libsql://example.turso.io  ",
        TURSO_AUTH_TOKEN: "  secret-token  ",
      }),
    ).toEqual({
      mode: "turso",
      url: "libsql://example.turso.io",
      authToken: "secret-token",
    });
  });

  it("lets a configured Turso database win over DATABASE_URL", () => {
    expect(
      resolveDatabaseConfig({
        TURSO_DATABASE_URL: "libsql://example.turso.io",
        TURSO_AUTH_TOKEN: "token",
        DATABASE_URL: "file:./local.db",
      }),
    ).toMatchObject({ mode: "turso", url: "libsql://example.turso.io" });
  });

  it("selects explicit local mode", () => {
    expect(
      resolveDatabaseConfig({ DATABASE_URL: "file:./local.db" }),
    ).toEqual({ mode: "local", url: "file:./local.db" });
  });

  it("never invents a local fallback", () => {
    expect(() => resolveDatabaseConfig({})).toThrow(DatabaseConfigError);
  });

  it("requires an auth token in Turso mode", () => {
    expect(() =>
      resolveDatabaseConfig({ TURSO_DATABASE_URL: "libsql://example.turso.io" }),
    ).toThrow(/TURSO_AUTH_TOKEN/);
  });

  it("rejects a token without a URL", () => {
    expect(() =>
      resolveDatabaseConfig({ TURSO_AUTH_TOKEN: "token" }),
    ).toThrow(/TURSO_DATABASE_URL/);
  });

  it("rejects malformed and insecure remote URLs", () => {
    expect(() =>
      resolveDatabaseConfig({
        TURSO_DATABASE_URL: "not-a-url",
        TURSO_AUTH_TOKEN: "token",
      }),
    ).toThrow(DatabaseConfigError);
    expect(() =>
      resolveDatabaseConfig({
        TURSO_DATABASE_URL: "http://example.turso.io",
        TURSO_AUTH_TOKEN: "token",
      }),
    ).toThrow(/secure scheme/i);
  });

  it("rejects credentials embedded in a remote URL", () => {
    expect(() =>
      resolveDatabaseConfig({
        TURSO_DATABASE_URL: "libsql://user:pass@example.turso.io",
        TURSO_AUTH_TOKEN: "token",
      }),
    ).toThrow(/credentials/i);
  });

  it("rejects a remote URL in DATABASE_URL", () => {
    expect(() =>
      resolveDatabaseConfig({ DATABASE_URL: "libsql://example.turso.io" }),
    ).toThrow(/TURSO_DATABASE_URL/);
  });
});

describe("database error classification", () => {
  it("recognises a nested undici connect timeout", () => {
    const error = connectTimeout();
    expect(isPreConnectionError(error)).toBe(true);
    expect(isDatabaseConnectivityError(error)).toBe(true);
  });

  it("does not treat SQL errors as connectivity failures", () => {
    const error = new Error("SQLITE_CONSTRAINT: UNIQUE constraint failed");
    expect(isPreConnectionError(error)).toBe(false);
    expect(isDatabaseConnectivityError(error)).toBe(false);
  });

  it("recognises a closed Hrana client", () => {
    const error = Object.assign(new Error("Client was closed"), {
      name: "ClosedError",
      cause: new Error("socket hang up"),
    });
    expect(isClosedClientError(error)).toBe(true);
  });
});

describe("createResilientFetch", () => {
  it("retries a pre-connection failure and then succeeds", async () => {
    let calls = 0;
    const baseFetch: typeof fetch = async () => {
      calls += 1;
      if (calls === 1) throw connectTimeout();
      return new Response("ok");
    };
    const resilient = createResilientFetch(baseFetch, { retryDelaysMs: [0] });

    const response = await resilient("https://example.test");
    expect(response.status).toBe(200);
    expect(calls).toBe(2);
  });

  it("does not retry an error that may have reached the server", async () => {
    let calls = 0;
    const baseFetch: typeof fetch = async () => {
      calls += 1;
      throw new Error("socket hang up");
    };
    const resilient = createResilientFetch(baseFetch, {
      retryDelaysMs: [0, 0],
    });

    await expect(resilient("https://example.test")).rejects.toThrow(
      "socket hang up",
    );
    expect(calls).toBe(1);
  });
});

describe("createResilientClient", () => {
  it("reconnects and replays an operation after a pre-connection failure", async () => {
    let reconnects = 0;
    let executes = 0;
    const raw = {
      async reconnect() {
        reconnects += 1;
      },
      async execute() {
        executes += 1;
        if (executes === 1) throw connectTimeout();
        return { rows: [] };
      },
    } as unknown as Client;

    const client = createResilientClient(raw);
    await client.execute("select 1");

    expect(reconnects).toBe(1);
    expect(executes).toBe(2);
  });

  it("reconnects but does not replay an ambiguous transport failure", async () => {
    let reconnects = 0;
    let executes = 0;
    const closed = Object.assign(new Error("Client was closed"), {
      name: "ClosedError",
      cause: new Error("socket hang up"),
    });
    const raw = {
      async reconnect() {
        reconnects += 1;
      },
      async execute() {
        executes += 1;
        throw closed;
      },
    } as unknown as Client;

    const client = createResilientClient(raw);
    await expect(client.execute("insert into t values (1)")).rejects.toThrow(
      "Client was closed",
    );

    expect(reconnects).toBe(1);
    expect(executes).toBe(1);
  });
});
