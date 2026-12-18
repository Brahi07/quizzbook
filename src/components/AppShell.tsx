import BottomNav from "@/components/BottomNav";
import LiveBoot from "@/components/LiveBoot";

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex h-dvh max-w-xl flex-col">
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      <BottomNav />
      <LiveBoot />
    </div>
  );
}
