import { Brand } from "@/components/layout/brand";
import { UserSwitcher } from "@/components/layout/switchers";
import { ThemeToggle } from "@/components/layout/theme";
import { AccessChangeNotice } from "@/components/auth/access-change-notice";
import { SyncStatus } from "@/components/offline/sync-status";
import { WebViewButton } from "@/components/site/web-view-button";

/** Mobile-first layout for Site Engineers and Contractors (PRD §2.2, NFR-7). */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-muted/40 flex min-h-dvh flex-col">
      <header className="bg-background sticky top-0 z-40 flex h-14 items-center gap-2 border-b px-3">
        <Brand href="/site" />
        <div className="ml-auto flex items-center gap-1">
          <WebViewButton />
          <SyncStatus />
          <ThemeToggle />
          <UserSwitcher />
        </div>
      </header>
      <main className="mx-auto w-full max-w-lg flex-1 p-4">
        <AccessChangeNotice />
        {children}
      </main>
    </div>
  );
}
