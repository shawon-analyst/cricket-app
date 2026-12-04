import { describe, expect, it } from "vitest";
import { quickMatchSchema, registerSchema } from "@/lib/validations/schemas";

const validRegistration = {
  name: "Ada Scorer",
  email: "ada@example.com",
  password: "correct-horse",
  confirmPassword: "correct-horse",
};

function quickMatch(overrides: Record<string, unknown> = {}) {
  return {
    home: { name: "Riverside CC", players: ["A One", "A Two", "A Three"] },
    away: { name: "Northside XI", players: ["B One", "B Two"] },
    format: "T20",
    matchDate: "2026-04-01",
    oversPerInnings: 20,
    inningsPerTeam: 1,
    tossWinner: "home",
    tossDecision: "bat",
    ...overrides,
  };
}

describe("registerSchema", () => {
  it("accepts a complete registration", () => {
    expect(registerSchema.safeParse(validRegistration).success).toBe(true);
  });

  it("trims the full name", () => {
    const result = registerSchema.parse({ ...validRegistration, name: "  Ada Scorer  " });
    expect(result.name).toBe("Ada Scorer");
  });

  it("rejects a name shorter than two characters", () => {
    const result = registerSchema.safeParse({ ...validRegistration, name: "A" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toMatch(/full name/i);
    }
  });

  it("rejects an invalid email address", () => {
    const result = registerSchema.safeParse({ ...validRegistration, email: "not-an-email" });
    expect(result.success).toBe(false);
  });

  it("rejects a password shorter than eight characters", () => {
    const result = registerSchema.safeParse({
      ...validRegistration,
      password: "short",
      confirmPassword: "short",
    });
    expect(result.success).toBe(false);
  });

  it("rejects mismatched password confirmation", () => {
    const result = registerSchema.safeParse({
      ...validRegistration,
      confirmPassword: "different-horse",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["confirmPassword"]);
    }
  });
});

describe("quickMatchSchema", () => {
  it("accepts teams with different player counts", () => {
    expect(quickMatchSchema.safeParse(quickMatch()).success).toBe(true);
  });

  it("accepts an unlimited-overs match", () => {
    expect(
      quickMatchSchema.safeParse(quickMatch({ oversPerInnings: null })).success,
    ).toBe(true);
  });

  it("rejects identical team names", () => {
    const result = quickMatchSchema.safeParse(
      quickMatch({ away: { name: "riverside cc", players: ["B One", "B Two"] } }),
    );
    expect(result.success).toBe(false);
  });

  it("rejects duplicate players inside one lineup", () => {
    const result = quickMatchSchema.safeParse(
      quickMatch({ home: { name: "Riverside CC", players: ["Same", "same", "Other"] } }),
    );
    expect(result.success).toBe(false);
  });

  it("rejects a lineup with fewer than two players", () => {
    const result = quickMatchSchema.safeParse(
      quickMatch({ home: { name: "Riverside CC", players: ["Only One"] } }),
    );
    expect(result.success).toBe(false);
  });

  it("rejects more than eleven players", () => {
    const players = Array.from({ length: 12 }, (_, index) => `Player ${index + 1}`);
    const result = quickMatchSchema.safeParse(
      quickMatch({ home: { name: "Riverside CC", players } }),
    );
    expect(result.success).toBe(false);
  });

  it("rejects an invalid calendar date format", () => {
    const result = quickMatchSchema.safeParse(quickMatch({ matchDate: "01-04-2026" }));
    expect(result.success).toBe(false);
  });

  it("accepts a custom payload with three players and two innings", () => {
    const result = quickMatchSchema.safeParse(
      quickMatch({
        format: "CUSTOM",
        home: { name: "Riverside CC", players: ["A One", "A Two", "A Three"] },
        away: { name: "Northside XI", players: ["B One", "B Two", "B Three"] },
        inningsPerTeam: 1,
        custom: {
          totalInnings: 2,
          ballsPerOver: 6,
          maxWicketsMode: "auto",
        },
      }),
    );
    expect(result.success).toBe(true);
  });

  it("accepts a custom four-innings match", () => {
    const result = quickMatchSchema.safeParse(
      quickMatch({
        format: "CUSTOM",
        inningsPerTeam: 2,
        custom: { totalInnings: 4, inningsPerTeam: 2 },
      }),
    );
    expect(result.success).toBe(true);
  });

  it("accepts a manual wicket cap inside the custom payload", () => {
    const result = quickMatchSchema.safeParse(
      quickMatch({
        format: "CUSTOM",
        custom: {
          totalInnings: 2,
          maxWicketsMode: "manual",
          homeMaxWickets: 2,
          awayMaxWickets: 2,
        },
      }),
    );
    expect(result.success).toBe(true);
  });

  it("rejects zero overs", () => {
    const result = quickMatchSchema.safeParse(quickMatch({ oversPerInnings: 0 }));
    expect(result.success).toBe(false);
  });
});
