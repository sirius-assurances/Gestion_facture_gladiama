import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.fn();
const count = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: { appUser: { findUnique, count } },
}));

const { isUserEmailAllowed } = await import("@/lib/auth/allowed-users");

const ORIGINAL_EMAILS = process.env.ALLOWED_USER_EMAILS;

beforeEach(() => {
  findUnique.mockReset();
  findUnique.mockResolvedValue(null);
  count.mockReset();
  count.mockResolvedValue(0);
});

afterEach(() => {
  if (ORIGINAL_EMAILS === undefined) delete process.env.ALLOWED_USER_EMAILS;
  else process.env.ALLOWED_USER_EMAILS = ORIGINAL_EMAILS;
  vi.unstubAllEnvs();
});

describe("isUserEmailAllowed", () => {
  it("allows everyone in dev when neither env var nor app_users is set — bootstrap", async () => {
    delete process.env.ALLOWED_USER_EMAILS;
    vi.stubEnv("NODE_ENV", "development");
    expect(await isUserEmailAllowed("anyone@example.com")).toBe(true);
  });

  it("refuses everyone in production when neither env var nor app_users is set — no silent open door", async () => {
    delete process.env.ALLOWED_USER_EMAILS;
    vi.stubEnv("NODE_ENV", "production");
    expect(await isUserEmailAllowed("anyone@example.com")).toBe(false);
  });

  it("rejects a missing email in all cases", async () => {
    expect(await isUserEmailAllowed(null)).toBe(false);
    expect(await isUserEmailAllowed(undefined)).toBe(false);
  });

  it("allows only listed emails once the env var is set, and is case-insensitive", async () => {
    process.env.ALLOWED_USER_EMAILS = "Boss@Example.com, assistant@example.com";
    expect(await isUserEmailAllowed("boss@example.com")).toBe(true);
    expect(await isUserEmailAllowed("ASSISTANT@example.com")).toBe(true);
    expect(await isUserEmailAllowed("stranger@example.com")).toBe(false);
  });

  it("also allows an active app_users row, even when it isn't in the env var — the admin-UI path", async () => {
    process.env.ALLOWED_USER_EMAILS = "boss@example.com";
    findUnique.mockResolvedValue({ email: "pointeur1@example.com", actif: true });
    expect(await isUserEmailAllowed("pointeur1@example.com")).toBe(true);
    expect(findUnique).toHaveBeenCalledWith({ where: { email: "pointeur1@example.com" } });
  });

  it("rejects a deactivated app_users row — the table wins over the env var (High 1 fix)", async () => {
    process.env.ALLOWED_USER_EMAILS = "ex-pointeur@example.com, boss@example.com";
    findUnique.mockResolvedValue({ email: "ex-pointeur@example.com", actif: false });
    // Without the fix, isUserEmailAllowed returned true here because the env var
    // check short-circuited before reading app_users.
    expect(await isUserEmailAllowed("ex-pointeur@example.com")).toBe(false);
  });

  it("an app_users row alone (no env var at all) is enough, table is 'in effect' for everyone else", async () => {
    delete process.env.ALLOWED_USER_EMAILS;
    vi.stubEnv("NODE_ENV", "development");
    count.mockResolvedValue(1);
    findUnique.mockImplementation(async ({ where: { email } }: { where: { email: string } }) =>
      email === "pointeur1@example.com" ? { email, actif: true } : null,
    );
    expect(await isUserEmailAllowed("pointeur1@example.com")).toBe(true);
    expect(await isUserEmailAllowed("stranger@example.com")).toBe(false);
  });
});
