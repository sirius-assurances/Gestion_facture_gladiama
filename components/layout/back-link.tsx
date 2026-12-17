"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/**
 * Le bouton « Retour » en haut des sous-pages de Suivi. La sidebar lg: et
 * la mobile-nav portent déjà la nav principale, mais entre la liste des
 * sociétés (par ex.) et le hub `/suivi` il manque un geste direct —
 * surtout sur mobile où le bouton système n'est pas toujours visible, et
 * sur bureau où rien ne dit visuellement « reviens au dashboard ». Même
 * chose depuis la landing (`/`) : un pointeur égaré sur une sous-page
 * doit pouvoir rentrer en un tap.
 *
 * Deliberately a Link, not router.back() : l'historique peut être vide
 * (ouverture directe de la page depuis un bookmark, un refresh, une
 * notification). On vise toujours le même parent, prévisible.
 */
export default function BackLink({
  href,
  label = "Retour",
  className = "",
}: {
  href: string;
  label?: string;
  className?: string;
}) {
  return (
    <Link
      className={`inline-flex items-center gap-1.5 text-sm font-semibold text-[#6f7885] transition hover:text-[#172238] ${className}`}
      href={href}
    >
      <ChevronLeft size={16} aria-hidden /> {label}
    </Link>
  );
}
