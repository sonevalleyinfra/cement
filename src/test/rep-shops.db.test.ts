/**
 * Users → a sales person → Shops, run for real: admin adds and removes a sales person's shops with
 * the app's own server action against the test database (TEST_DATABASE_URL). Checks the shop, its
 * unfinished orders, and that every change writes one activity row.
 */
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => {
  const kit = await import("@/test/save-kit");
  return { db: kit.testDb(), schema: await import("@/db/schema") };
});
vi.mock("@/lib/session", async () => (await import("@/test/save-kit")).sessionMock);
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

import { changeRepShop } from "@/app/(app)/users/[id]/shops/actions";
import { auditLog, orders, retailers } from "@/db/schema";
import { closeTestDb, makePerson, makeProduct, makeShop, signIn, testDb, url } from "@/test/save-kit";

describe.skipIf(!url)("a sales person's shops (real action, real database)", () => {
  const db = testDb();
  let admin: Awaited<ReturnType<typeof makePerson>>;
  let ravi: typeof admin;
  let suresh: typeof admin;
  let shopId: string;
  let orderId: string;

  const repOf = async (id: string) => (await db.select({ r: retailers.salesRepId }).from(retailers).where(eq(retailers.id, id)))[0]?.r;
  const logRows = async (id: string) =>
    db
      .select({ details: auditLog.details, actorId: auditLog.actorId })
      .from(auditLog)
      .where(and(eq(auditLog.entity, "retailer"), eq(auditLog.action, "assign_sales_rep"), eq(auditLog.entityId, id)))
      .orderBy(auditLog.createdAt);

  beforeAll(async () => {
    if (!url) return;
    [admin, ravi, suresh] = await Promise.all([makePerson("admin"), makePerson("sales"), makePerson("sales")]);
    const product = await makeProduct();
    shopId = await makeShop({ salesRepId: suresh.id });
    const [o] = await db
      .insert(orders)
      .values({ retailerId: shopId, productId: product.productId, bags: 10, placedBy: suresh.id, salesRepId: suresh.id, status: "placed" })
      .returning({ id: orders.id });
    orderId = o.id;
  });

  afterAll(async () => {
    await closeTestDb();
  });

  it("only admin may change a sales person's shops", async () => {
    signIn(ravi);
    await expect(changeRepShop(ravi.id, shopId, "add")).rejects.toThrow();
    expect(await repOf(shopId)).toBe(suresh.id);
  });

  it("adding moves the shop and its unfinished orders, and logs it", async () => {
    signIn(admin);
    expect(await changeRepShop(ravi.id, shopId, "add")).toEqual({ ok: true });
    expect(await repOf(shopId)).toBe(ravi.id);
    const [order] = await db.select({ r: orders.salesRepId }).from(orders).where(eq(orders.id, orderId));
    expect(order.r).toBe(ravi.id);
    const rows = await logRows(shopId);
    expect(rows).toHaveLength(1);
    expect(rows[0].actorId).toBe(admin.id);
    expect(rows[0].details).toMatchObject({ salesRepId: { before: suresh.id, after: ravi.id }, ordersMoved: 1 });
  });

  it("a second tap changes and logs nothing", async () => {
    signIn(admin);
    expect(await changeRepShop(ravi.id, shopId, "add")).toEqual({ ok: true });
    expect(await logRows(shopId)).toHaveLength(1);
  });

  it("removing leaves the shop with nobody, keeps its orders, and logs it", async () => {
    signIn(admin);
    expect(await changeRepShop(ravi.id, shopId, "remove")).toEqual({ ok: true });
    expect(await repOf(shopId)).toBeNull();
    const [order] = await db.select({ r: orders.salesRepId }).from(orders).where(eq(orders.id, orderId));
    expect(order.r).toBe(ravi.id);
    const rows = await logRows(shopId);
    expect(rows).toHaveLength(2);
    expect(rows[1].details).toMatchObject({ salesRepId: { before: ravi.id, after: null }, ordersMoved: 0 });
  });

  it("refuses to remove a shop that is with someone else", async () => {
    signIn(admin);
    await changeRepShop(suresh.id, shopId, "add");
    expect(await changeRepShop(ravi.id, shopId, "remove")).toEqual({ ok: false, error: "This shop is with someone else now." });
    expect(await repOf(shopId)).toBe(suresh.id);
  });
});
