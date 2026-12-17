import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Every exported Server Action must refuse to touch the database or the
// Supabase Admin API without an authenticated DG session. requireRole
// (lib/auth/roles.ts) throws "Accès non autorisé." as soon as the session
// is missing, the email is not on the allowlist, OR the role is wrong.

const getUser = vi.fn();
const findUnique = vi.fn();
const count = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser } }),
}));

// users.ts touches prisma.appUser; lib/auth/allowed-users.ts also touches
// prisma.appUser (findUnique, count). The "not allowed through" tests must
// never let a call hit the real DB — we stub the mocked surface here. If a
// test unexpectedly reaches a prisma method that isn't stubbed, the Proxy
// below throws so the leak is loud.
vi.mock("@/lib/prisma", () => ({
  prisma: new Proxy(
    { appUser: { findUnique, count } } as Record<string, unknown>,
    {
      get(target, key) {
        if (key in target) return (target as Record<string, unknown>)[key as string];
        throw new Error(`prisma.${String(key)} should not be reached when access is refused`);
      },
    },
  ),
}));

// users.ts imports createPointeur from app/actions/pointage.ts, which in
// turn needs cookies()/headers() to exist at module load time.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
  headers: async () => ({ get: () => null }),
}));

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

beforeEach(() => {
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: null }, error: null });
  findUnique.mockReset();
  findUnique.mockResolvedValue(null);
  count.mockReset();
  count.mockResolvedValue(1); // table "in effect" by default
  fetchMock.mockReset();
  vi.stubEnv("NODE_ENV", "production");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("users actions: unauthenticated → requireRole() rejects", () => {
  it("listAppUsers rejects", async () => {
    const { listAppUsers } = await import("@/app/actions/users");
    await expect(listAppUsers()).rejects.toThrow("Accès non autorisé.");
  });

  it("createAppUser rejects", async () => {
    const { createAppUser } = await import("@/app/actions/users");
    await expect(createAppUser({ email: "a@example.com", role: "pointeur" })).rejects.toThrow("Accès non autorisé.");
  });

  it("setAppUserRole rejects", async () => {
    const { setAppUserRole } = await import("@/app/actions/users");
    await expect(setAppUserRole("11111111-1111-1111-1111-111111111111", "dg")).rejects.toThrow("Accès non autorisé.");
  });

  it("setAppUserActive rejects", async () => {
    const { setAppUserActive } = await import("@/app/actions/users");
    await expect(setAppUserActive("11111111-1111-1111-1111-111111111111", false)).rejects.toThrow("Accès non autorisé.");
  });

  it("resetAppUserPassword rejects", async () => {
    const { resetAppUserPassword } = await import("@/app/actions/users");
    await expect(resetAppUserPassword("11111111-1111-1111-1111-111111111111")).rejects.toThrow("Accès non autorisé.");
  });

  it("deleteAppUser rejects", async () => {
    const { deleteAppUser } = await import("@/app/actions/users");
    await expect(deleteAppUser("11111111-1111-1111-1111-111111111111")).rejects.toThrow("Accès non autorisé.");
  });

  it("none of the rejections ever reached the Supabase Admin API", () => {
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("users actions: authenticated non-DG → requireRole() rejects", () => {
  beforeEach(() => {
    // A real pointeur session (allowlist OK via DB row) — still must not
    // reach users admin actions.
    getUser.mockResolvedValue({
      data: { user: { email: "p1@example.com", app_metadata: { role: "pointeur" } } },
      error: null,
    });
    findUnique.mockResolvedValue({ email: "p1@example.com", actif: true });
  });

  it("a pointeur cannot list users", async () => {
    const { listAppUsers } = await import("@/app/actions/users");
    await expect(listAppUsers()).rejects.toThrow("Accès non autorisé.");
  });

  it("a pointeur cannot create a user", async () => {
    const { createAppUser } = await import("@/app/actions/users");
    await expect(createAppUser({ email: "x@example.com", role: "facturation" })).rejects.toThrow("Accès non autorisé.");
  });

  it("a pointeur cannot delete a user", async () => {
    const { deleteAppUser } = await import("@/app/actions/users");
    await expect(deleteAppUser("11111111-1111-1111-1111-111111111111")).rejects.toThrow("Accès non autorisé.");
  });

  it("none of these reached the Supabase Admin API", () => {
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("users actions: deactivated DG → requireRole() rejects via allowlist", () => {
  it("A JWT with role=dg whose app_users row is actif:false is refused", async () => {
    getUser.mockResolvedValue({
      data: { user: { email: "ex-dg@example.com", app_metadata: { role: "dg" } } },
      error: null,
    });
    findUnique.mockResolvedValue({ email: "ex-dg@example.com", actif: false });
    const { listAppUsers } = await import("@/app/actions/users");
    await expect(listAppUsers()).rejects.toThrow("Accès non autorisé.");
  });
});
