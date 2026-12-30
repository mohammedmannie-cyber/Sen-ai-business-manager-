import { notFound } from "next/navigation";
import LiveTV from "@/components/LiveTV";

export default async function PublicLivePage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(businessId)) {
    notFound();
  }

  return (
    <main style={{ minHeight: "100vh", maxWidth: 980, margin: "0 auto", padding: "24px 16px 40px" }}>
      <header style={{ marginBottom: 18 }}>
        <p style={{ margin: 0, fontSize: 12, fontWeight: 800, letterSpacing: 1.2, color: "#64748b" }}>SEN AI GLOBAL</p>
        <h1 style={{ margin: "5px 0 0", fontSize: 25, fontWeight: 800, color: "#17243b" }}>Live TV</h1>
        <p style={{ margin: "5px 0 0", fontSize: 13, color: "#64748b" }}>Watch live broadcasts and join the public conversation from anywhere.</p>
      </header>
      <LiveTV businessId={businessId} ownerId="" isAdmin={false} />
    </main>
  );
}
