import { Trophy } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";

export default function Page() {
  return (
    <>
      <PageHeader title="Défis" />
      <EmptyState icon={<Trophy size={30} />} title="Bientôt disponible" text="Les défis arrivent dans la prochaine étape : invitations, classements et liens partageables." />
    </>
  );
}
