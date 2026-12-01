import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { getPublicMenu } from "@/features/public-menu";

// TODO(public-menu) : UI du menu public (issue dédiée). La lecture est branchée :
// restaurant inconnu, non publié ou slug invalide -> 404.
export default function PublicMenuPage({ params }: PageProps<"/[locale]/m/[slug]">) {
  return (
    <main className="p-8">
      <h1 className="text-2xl font-semibold">Menu public</h1>
      <Suspense fallback={<p>Chargement…</p>}>
        {params.then(({ slug }) => (
          <PublicMenuPlaceholder slug={slug} />
        ))}
      </Suspense>
    </main>
  );
}

async function PublicMenuPlaceholder({ slug }: { slug: string }) {
  // Lecture en base à chaque requête (pas encore de cache, voir le README du module) :
  // sans connection(), Next tenterait de la prérendre (mysql2 lit l'heure courante).
  await connection();
  const menu = await getPublicMenu(slug);
  if (!menu) notFound();
  return <p>Restaurant : {menu.restaurant.name} (placeholder)</p>;
}
