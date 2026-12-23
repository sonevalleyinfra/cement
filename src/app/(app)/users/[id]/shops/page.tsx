import { and, asc, eq, isNull } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { areas, retailers, user } from "@/db/schema";
import { allNames } from "@/lib/names";
import { rolesFor } from "@/lib/permissions";
import { pickableSalesReps } from "@/lib/sales-rep-rules";
import { requireRole } from "@/lib/session";
import { RepShopsView } from "./rep-shops-view";

/** A sales person's shops (admin): theirs first (Remove), then every other shop (Add). */
export default async function RepShopsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(...rolesFor("assignSalesRep"));
  const { id } = await params;
  const [[person], shops, names] = await Promise.all([
    db
      .select({ id: user.id, name: user.name, role: user.role, banned: user.banned, deletedAt: user.deletedAt })
      .from(user)
      .where(and(eq(user.id, id), isNull(user.deletedAt))),
    db
      .select({
        id: retailers.id,
        name: retailers.name,
        place: retailers.place,
        phone: retailers.phone,
        salesRepId: retailers.salesRepId,
        active: retailers.active,
        ownerName: retailers.ownerName,
        areaName: areas.name,
      })
      .from(retailers)
      .leftJoin(areas, eq(retailers.areaId, areas.id))
      .orderBy(asc(retailers.name)),
    allNames(),
  ]);
  if (!person) notFound();
  const rows = shops.map((s) => ({ ...s, repName: s.salesRepId ? (names.get(s.salesRepId) ?? "") : "" }));
  return (
    <RepShopsView
      rep={{ id: person.id, name: person.name, canGetShops: pickableSalesReps([person]).length > 0 }}
      shops={rows}
    />
  );
}
