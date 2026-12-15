import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.fn();
const count = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: { appUser: { findUnique, count } },
}));

const { isUserEmailAllowed } = await import("@/lib/auth/allowed-users");

const ORIGINAL = process.env.ALLOWED_USER_EMAILS;

beforeEach(() => {
  findUnique.mockReset();
  findUnique.mockResolvedValue(null);
  count.mockReset();
  count.mockResolvedValue(0);
});

afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.ALLOWED_USER_EMAILS;
  else process.env.ALLOWED_USER_EMAILS = ORIGINAL;
});

describe("isUserEmailAllowed", () => {
  it("allows everyone when neither the env var nor any app_users row is configured — no regression before either exists", async () => {
    delete process.env.ALLOWED_USER_EMAILS;
    expect(await isUserEmailAllowed("anyone@example.com")).toBe(true);
    expect(await isUserEmailAllowed(null)).toBe(true);
  });

  it("allows only listed emails once the env var is set", async () => {
    process.env.ALLOWED_USER_EMAILS = "boss@example.com, assistant@example.com";
    expect(await isUserEmailAllowed("boss@example.com")).toBe(true);
    expect(await isUserEmailAllowed("assistant@example.com")).toBe(true);
    expect(await isUserEmailAllowed("stranger@example.com")).toBe(false);
  });

  it("is case-insensitive", async () => {
    process.env.ALLOWED_USER_EMAILS = "Boss@Example.com";
    expect(await isUserEmailAllowed("boss@example.com")).toBe(true);
  });

  it("rejects a missing email once the env var is configured", async () => {
    process.env.ALLOWED_USER_EMAILS = "boss@example.com";
    expect(await isUserEmailAllowed(null)).toBe(false);
    expect(await isUserEmailAllowed(undefined)).toBe(false);
  });

  it("also allows an active app_users row, even when it isn't in the env var — the admin-UI path", async () => {
    process.env.ALLOWED_USER_EMAILS = "boss@example.com";
    findUnique.mockResolvedValue({ email: "pointeur1@example.com", actif: true });
    expect(await isUserEmailAllowed("pointeur1@example.com")).toBe(true);
    expect(findUnique).toHaveBeenCalledWith({ where: { email: "pointeur1@example.com" } });
  });

  it("rejects a deactivated app_users row", async () => {
    process.env.ALLOWED_USER_EMAILS = "boss@example.com";
    findUnique.mockResolvedValue({ email: "ex-pointeur@example.com", actif: false });
    expect(await isUserEmailAllowed("ex-pointeur@example.com")).toBe(false);
  });

  it("an app_users row alone (no env var at all) is enough, and makes the table 'in effect' for everyone else", async () => {
    delete process.env.ALLOWED_USER_EMAILS;
    count.mockResolvedValue(1); // the table now has at least this one row
    findUnique.mockImplementation(async ({ where: { email } }: { where: { email: string } }) =>
      email === "pointeur1@example.com" ? { email, actif: true } : null,
    );
    expect(await isUserEmailAllowed("pointeur1@example.com")).toBe(true);
    expect(await isUserEmailAllowed("stranger@example.com")).toBe(false); // table is live: unlisted emails are rejected
  });
});
