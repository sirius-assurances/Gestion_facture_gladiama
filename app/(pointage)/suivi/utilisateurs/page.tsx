"use client";

import { useEffect, useState } from "react";
import { Copy, KeyRound, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { createAppUser, deleteAppUser, listAppUsers, resetAppUserPassword, setAppUserActive, setAppUserRole } from "@/app/actions/users";
import { listCarrieres } from "@/app/actions/pointage";
import BackLink from "@/components/layout/back-link";

type AppUserRow = Awaited<ReturnType<typeof listAppUsers>>[number];
type Carriere = Awaited<ReturnType<typeof listCarrieres>>[number];
type Role = "dg" | "pointeur" | "facturation";

const inputClass = "w-full rounded-lg border border-[#d9d8d1] bg-white px-3 py-2 text-sm outline-none focus:border-[#e8712b]";

function RevealedPassword({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable — the password stays visible to copy by hand.
    }
  }

  return (
    <div className="mb-6 rounded-2xl border border-[#9ec8f0] bg-[#eef5fd] p-5">
      <p className="mb-1 text-sm font-semibold text-[#172238]">
        Mot de passe temporaire pour <span className="font-mono">{email}</span>
      </p>
      <p className="mb-3 text-xs text-[#4a6587]">
        Transmettez-le à la personne maintenant — il ne sera plus affiché ensuite. Il reste valide jusqu&apos;à ce
        qu&apos;un DG le réinitialise à nouveau.
      </p>
      <div className="flex items-center gap-2">
        <code className="flex-1 rounded-lg border border-[#9ec8f0] bg-white px-3 py-2 text-sm font-mono text-[#172238]">
          {password}
        </code>
        <button className="inline-flex items-center gap-1.5 rounded-lg bg-[#172238] px-3 py-2 text-xs font-semibold text-white" onClick={copy} type="button">
          <Copy size={13} /> {copied ? "Copié !" : "Copier"}
        </button>
        <button className="rounded-lg border border-[#9ec8f0] px-3 py-2 text-xs font-semibold text-[#172238]" onClick={onClose} type="button">
          Fermer
        </button>
      </div>
    </div>
  );
}

export default function UtilisateursPage() {
  const [users, setUsers] = useState<AppUserRow[]>([]);
  const [carrieres, setCarrieres] = useState<Carriere[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("pointeur");
  const [nom, setNom] = useState("");
  const [prenom, setPrenom] = useState("");
  const [carriereId, setCarriereId] = useState("");
  const [rotatePasswordOnAdopt, setRotatePasswordOnAdopt] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [reveal, setReveal] = useState<{ email: string; password: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function reload() {
    listAppUsers().then(setUsers);
    listCarrieres().then(setCarrieres);
  }

  useEffect(reload, []);

  const needsProfile = role === "pointeur" || role === "dg";

  async function handleCreate() {
    if (!email.trim() || (needsProfile && (!nom.trim() || !prenom.trim())) || creating) return;
    setCreating(true);
    setError("");
    try {
      const result = await createAppUser({
        email: email.trim(),
        role,
        nom: needsProfile ? nom.trim() : undefined,
        prenom: needsProfile ? prenom.trim() : undefined,
        carriereId: needsProfile ? carriereId || undefined : undefined,
        rotatePasswordOnAdopt,
      });
      if (result.temporaryPassword) setReveal({ email: result.email, password: result.temporaryPassword });
      if (result.profileError) setError(result.profileError);
      setEmail("");
      setRotatePasswordOnAdopt(false);
      setNom("");
      setPrenom("");
      setCarriereId("");
      setRole("pointeur");
      if (!result.profileError) setShowForm(false);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setCreating(false);
    }
  }

  async function handleRoleChange(id: string, newRole: Role) {
    setBusyId(id);
    try {
      await setAppUserRole(id, newRole);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleActive(id: string, actif: boolean) {
    setBusyId(id);
    setError("");
    try {
      await setAppUserActive(id, actif);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleResetPassword(id: string, userEmail: string) {
    if (!confirm(`Réinitialiser le mot de passe de ${userEmail} ? L'ancien mot de passe cessera immédiatement de fonctionner.`)) return;
    setBusyId(id);
    try {
      const result = await resetAppUserPassword(id);
      setReveal({ email: userEmail, password: result.temporaryPassword });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string, userEmail: string) {
    if (
      !confirm(
        `Supprimer définitivement le compte de ${userEmail} ? La personne sera déconnectée immédiatement et ne pourra plus se reconnecter. Son profil pointage (carrière, historique) n'est pas touché.`,
      )
    )
      return;
    setBusyId(id);
    setError("");
    try {
      await deleteAppUser(id);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="min-h-dvh bg-[#f5f4f0] px-4 py-5 sm:px-8 lg:px-12 lg:py-10">
      <BackLink className="mb-4" href="/suivi" />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[var(--font-space-grotesk)] text-2xl font-bold tracking-tight text-[#172238] sm:text-3xl">Utilisateurs</h1>
        <button className="inline-flex items-center gap-2 rounded-xl bg-[#e8712b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d86322]" onClick={() => setShowForm(!showForm)} type="button">
          <Plus size={17} /> Nouveau compte
        </button>
      </div>

      <p className="mb-6 flex items-start gap-2 rounded-xl border border-[#f5d59d] bg-[#fffaf1] p-4 text-sm text-[#a95b16]">
        <ShieldAlert className="mt-0.5 shrink-0" size={16} />
        Pour un pointeur ou un DG, ce formulaire crée en un seul geste l&apos;accès de connexion, le rôle et le profil
        pointage (carrière incluse). Suivi &gt; Pointeurs reste disponible pour corriger la carrière plus tard.
      </p>

      {reveal && <RevealedPassword email={reveal.email} password={reveal.password} onClose={() => setReveal(null)} />}

      {showForm && (
        <div className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7] p-5">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Email de connexion</span>
            <input className={inputClass} onChange={(event) => setEmail(event.target.value)} type="email" value={email} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Rôle</span>
            <select className={inputClass} onChange={(event) => setRole(event.target.value as Role)} value={role}>
              <option value="pointeur">Pointeur</option>
              <option value="dg">DG</option>
              <option value="facturation">Facturation</option>
            </select>
          </label>
          {needsProfile && (
            <>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Prénom</span>
                <input className={inputClass} onChange={(event) => setPrenom(event.target.value)} value={prenom} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Nom</span>
                <input className={inputClass} onChange={(event) => setNom(event.target.value)} value={nom} />
              </label>
              {role === "pointeur" && (
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#6f7885]">Carrière affectée</span>
                  <select className={inputClass} onChange={(event) => setCarriereId(event.target.value)} value={carriereId}>
                    <option value="">Toutes (non recommandé)</option>
                    {carrieres.map((carriere) => (
                      <option key={carriere.id} value={carriere.id}>{carriere.nom}</option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          <label className="flex max-w-xs items-start gap-2 text-xs text-[#6f7885]">
            <input
              checked={rotatePasswordOnAdopt}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#e8712b]"
              onChange={(event) => setRotatePasswordOnAdopt(event.target.checked)}
              type="checkbox"
            />
            <span>
              Si le compte existe déjà dans Supabase, régénérer son mot de passe (sinon, son mot de passe actuel est
              conservé — à cocher en connaissance de cause).
            </span>
          </label>
          <button className="rounded-xl bg-[#172238] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={creating} onClick={handleCreate} type="button">
            Créer
          </button>
          {error && <p className="w-full text-sm text-[#a33a3a]">{error}</p>}
        </div>
      )}

      {!showForm && error && <p className="mb-4 text-sm text-[#a33a3a]">{error}</p>}

      <div className="overflow-x-auto rounded-2xl border border-[#e4e3dd] bg-[#fbfaf7]">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-white/60 text-left text-xs font-semibold uppercase tracking-wide text-[#6f7885]">
            <tr>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Rôle</th>
              <th className="px-4 py-3">Actif</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e4e3dd]">
            {users.map((user) => (
              <tr key={user.id}>
                <td className="px-4 py-3 font-semibold text-[#172238]">{user.email}</td>
                <td className="px-4 py-3">
                  <select
                    className="rounded-lg border border-[#d9d8d1] bg-white px-2 py-1.5 text-sm outline-none focus:border-[#e8712b] disabled:opacity-60"
                    disabled={busyId === user.id}
                    onChange={(event) => handleRoleChange(user.id, event.target.value as Role)}
                    value={user.role}
                  >
                    <option value="pointeur">Pointeur</option>
                    <option value="dg">DG</option>
                    <option value="facturation">Facturation</option>
                  </select>
                </td>
                <td className="px-4 py-3">
                  <input
                    checked={user.actif}
                    className="h-4 w-4 accent-[#e8712b] disabled:opacity-60"
                    disabled={busyId === user.id}
                    onChange={(event) => handleToggleActive(user.id, event.target.checked)}
                    title="Décoché = déconnecté et bloqué immédiatement, sans suppression."
                    type="checkbox"
                  />
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#e4e3dd] px-3 py-1.5 text-xs font-semibold text-[#172238] hover:border-[#d9d8d1] disabled:opacity-60"
                      disabled={busyId === user.id}
                      onClick={() => handleResetPassword(user.id, user.email)}
                      type="button"
                    >
                      <KeyRound size={13} /> Mot de passe
                    </button>
                    <button
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#f3c9c9] px-3 py-1.5 text-xs font-semibold text-[#a33a3a] hover:border-[#e5a0a0] disabled:opacity-60"
                      disabled={busyId === user.id}
                      onClick={() => handleDelete(user.id, user.email)}
                      type="button"
                    >
                      <Trash2 size={13} /> Supprimer
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {users.length === 0 && <p className="p-6 text-center text-sm text-[#6f7885]">Aucun utilisateur.</p>}
      </div>

      <p className="mt-4 text-sm text-[#6f7885]">
        Les comptes créés avant cette page n&apos;apparaissent ici qu&apos;une fois adoptés depuis ce formulaire (même
        email) — leur mot de passe actuel est préservé par défaut, cochez la case pour en générer un nouveau. Décocher
        « Actif » ou supprimer coupe l&apos;accès tout de suite, même si la personne est déjà connectée ailleurs.
      </p>
    </main>
  );
}
