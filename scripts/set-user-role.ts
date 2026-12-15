// Assigns a pointage role (dg / pointeur) to an existing Supabase Auth user,
// stored in app_metadata (read by lib/auth/roles.ts). Requires the service
// role key — never exposed to the browser, only used here, from a trusted
// machine, to call the Admin API.
//
// Plain fetch against the Admin REST API rather than @supabase/supabase-js:
// the SDK's client eagerly initializes a realtime WebSocket connection that
// requires Node 22+'s native WebSocket, which this isn't needed for and
// shouldn't block a one-off role assignment on an older local Node.
//
// Usage:
//   npx tsx scripts/set-user-role.ts <email> <dg|pointeur> [carriereId]
import "dotenv/config";

const [, , email, role, carriereId] = process.argv;

if (!email || !role || (role !== "dg" && role !== "pointeur")) {
  console.error("Usage: set-user-role.ts <email> <dg|pointeur> [carriereId]");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceRoleKey) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  process.exit(1);
}

type AdminUser = { id: string; email?: string; app_metadata?: Record<string, unknown> };

async function adminFetch(path: string, init?: RequestInit) {
  const response = await fetch(`${url}/auth/v1/admin${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey!,
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${await response.text()}`);
  return response.json();
}

async function findUserByEmail(targetEmail: string): Promise<AdminUser | undefined> {
  // Paginates through every account rather than relying on a server-side
  // email filter — the Admin API's query support for it varies by Supabase
  // version, and this list stays small for a single-company invoicing app.
  for (let page = 1; page <= 50; page++) {
    const result: { users: AdminUser[] } = await adminFetch(`/users?page=${page}&per_page=200`);
    const match = result.users.find((candidate) => candidate.email?.toLowerCase() === targetEmail.toLowerCase());
    if (match) return match;
    if (result.users.length < 200) break;
  }
  return undefined;
}

async function main() {
  const user = await findUserByEmail(email);
  if (!user) {
    console.error(`Aucun compte Supabase Auth trouvé pour ${email}. L'utilisateur doit s'être déjà connecté une fois.`);
    process.exit(1);
  }

  await adminFetch(`/users/${user.id}`, {
    method: "PUT",
    body: JSON.stringify({
      app_metadata: { ...user.app_metadata, role, ...(carriereId ? { carriere_id: carriereId } : {}) },
    }),
  });

  console.log(`OK — ${email} est maintenant "${role}"${carriereId ? ` (carrière ${carriereId})` : ""}.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
