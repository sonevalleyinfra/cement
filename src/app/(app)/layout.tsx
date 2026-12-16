import type { ReactNode } from "react";
import { AppShell, AppTitle } from "@/components/app/app-shell";
import { NotificationBell } from "@/components/app/notification-bell";
import { navFor } from "@/lib/nav-rules";
import { requireUser } from "@/lib/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user } = await requireUser();
  return (
    <AppShell
      headerLeft={<AppTitle user={user} />}
      headerRight={
<NotificationBell />
      }
      nav={navFor()}
    >
      {children}
    </AppShell>
  );
}
