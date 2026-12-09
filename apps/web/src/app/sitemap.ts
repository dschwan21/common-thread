import type { MetadataRoute } from "next";
import { SEED_IDS } from "@common-thread/fixtures";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
    "http://localhost:3000";
  const now = new Date();

  const paths = [
    "/",
    "/spaces/civic-record",
    "/spaces/policy-desk",
    `/hubs/${SEED_IDS.hubs.housingPolicy}`,
    `/hubs/${SEED_IDS.hubs.municipalZoningReform}`,
    `/threads/${SEED_IDS.threads.rentPricingSoftware}`,
    `/threads/${SEED_IDS.threads.landlordLobbying}`,
    `/threads/${SEED_IDS.threads.rentStabilizationVotes}`,
    `/threads/${SEED_IDS.threads.evictionNoticeHearings}`,
    `/threads/${SEED_IDS.threads.upzoningBallotMeasures}`,
    `/threads/${SEED_IDS.threads.rentControlRoadmap}`,
    `/compare?a=passage:${SEED_IDS.passages.calloway2021Quote}&b=passage:${SEED_IDS.passages.calloway2024Quote}`,
    `/responses/${SEED_IDS.responses.elenaOnCalloway2024}`,
  ];

  return paths.map((path) => ({
    url: `${baseUrl}${path}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: path === "/" ? 1 : 0.8,
  }));
}
