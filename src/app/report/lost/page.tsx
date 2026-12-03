import { ReportForm } from "@/components/items/ReportForm";

export default function ReportLostPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <ReportForm reportType="LOST" />
    </main>
  );
}
