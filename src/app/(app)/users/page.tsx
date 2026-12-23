import { asc, count, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { retailers, user } from "@/db/schema";
import { rolesFor } from "@/lib/permissions";
import { pickableSalesReps } from "@/lib/sales-rep-rules";
import { requireRole } from "@/lib/session";
import { UsersView } from "./users-view";

export default async function UsersPage() {
  const { user: me } = await requireRole(...rolesFor("manageUsers"));
  const [users, shopCounts] = await Promise.all([
    db
      .select({ id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, banned: user.banned })
      .from(user)
      .where(isNull(user.deletedAt))
      .orderBy(asc(user.name)),
    // How many shops each sales person looks after (for the Shops row in their sheet).
    db
      .select({ repId: retailers.salesRepId, n: count() })
      .from(retailers)
      .where(isNotNull(retailers.salesRepId))
      .groupBy(retailers.salesRepId),
  ]);
  const shops = new Map(shopCounts.map((c) => [c.repId, c.n]));
  const rows = users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role ?? "",
    active: !u.banned,
    shops: shops.get(u.id) ?? 0,
  }));
  const salesReps = pickableSalesReps(
    users.map((u) => ({ id: u.id, name: u.name, role: u.role, banned: u.banned, deletedAt: null })),
  ).map((u) => ({ id: u.id, name: u.name }));
  return <UsersView rows={rows} myId={me.id} salesReps={salesReps} />;
}
