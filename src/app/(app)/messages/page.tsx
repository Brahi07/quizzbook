import { MessageCircle } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";

export default function Page() {
  return (
    <>
      <PageHeader title="Messages" />
      <EmptyState icon={<MessageCircle size={30} />} title="Bientôt disponible" text="La messagerie temps réel, les groupes et les messages vocaux arrivent dans la prochaine étape." />
    </>
  );
}
