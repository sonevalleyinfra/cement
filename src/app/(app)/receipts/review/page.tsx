import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";

/** Checking online payments now happens on top of the Payments list; old links and notifications land there. */
export default async function ReviewPage() {
  await requireUser();
  redirect("/receipts");
}
