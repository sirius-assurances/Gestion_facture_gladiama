import { beforeEach, describe, expect, it, vi } from "vitest";

// Same principle as pointage.test.ts: every exported Server Action must
// refuse to touch the database or the Supabase Admin API without an
// authenticated DG session. requireRole(["dg"]) throws "Accès non
// autorisé." the moment getUserRole() returns null (no session).

const getUser = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser } }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: new Proxy(
    {},
    {
      get() {
        throw new Error("prisma should not be called without an authenticated DG");
      },
    },
  ),
}));

// users.ts imports createPointeur from app/actions/pointage.ts, which in
// turn needs cookies()/headers() to exist at module load time, same as
// pointage.test.ts.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
  headers: async () => ({ get: () => null }),
}));

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

beforeEach(() => {
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: null }, error: null });
  fetchMock.mockReset();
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
    await expect(setAppUserRole("abc", "dg")).rejects.toThrow("Accès non autorisé.");
  });

  it("setAppUserActive rejects", async () => {
    const { setAppUserActive } = await import("@/app/actions/users");
    await expect(setAppUserActive("abc", false)).rejects.toThrow("Accès non autorisé.");
  });

  it("resetAppUserPassword rejects", async () => {
    const { resetAppUserPassword } = await import("@/app/actions/users");
    await expect(resetAppUserPassword("abc")).rejects.toThrow("Accès non autorisé.");
  });

  it("deleteAppUser rejects", async () => {
    const { deleteAppUser } = await import("@/app/actions/users");
    await expect(deleteAppUser("abc")).rejects.toThrow("Accès non autorisé.");
  });

  it("none of the rejections ever reached the Supabase Admin API", () => {
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
