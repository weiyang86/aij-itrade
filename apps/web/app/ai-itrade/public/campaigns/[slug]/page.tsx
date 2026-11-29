import { notFound } from "next/navigation";
import { PublicCampaignHost } from "./public-campaign-host";

export default async function PublicCampaignPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[A-Za-z0-9_-]{32}$/.test(slug)) notFound();
  return <PublicCampaignHost key={slug} slug={slug} />;
}
