import { createFileRoute } from "@tanstack/react-router";
import { propertiesQuery } from "@/lib/plix-queries";
import { PROPERTIES } from "@/lib/plix";
import { EDGE_CACHE_CONTROL_LONG } from "@/lib/seo";
import {
  STAY_COLLECTIONS,
  StayCollectionPage,
  stayCollectionHead,
  stayCollectionLoaderData,
} from "@/components/plix/stay-collection";

const COLLECTION = STAY_COLLECTIONS.boutiqueResorts;

export const Route = createFileRoute("/stays_/boutique-resorts")({
  loader: async ({ context }) => {
    const properties = await context.queryClient.ensureQueryData(propertiesQuery());
    return stayCollectionLoaderData(COLLECTION, properties);
  },
  head: ({ loaderData }) => stayCollectionHead(COLLECTION, loaderData?.items ?? [], PROPERTIES),
  // Cached at the edge only when real data loaded — never an empty/error page.
  headers: ({ loaderData }) =>
    loaderData && loaderData.items.length > 0 ? { "Cache-Control": EDGE_CACHE_CONTROL_LONG } : undefined,
  component: BoutiqueResorts,
});

function BoutiqueResorts() {
  return <StayCollectionPage collection={COLLECTION} />;
}
