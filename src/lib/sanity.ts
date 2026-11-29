import { createClient } from "@sanity/client";

console.log("projectId chars:", [..."24o55ynn"].map((c) => c.charCodeAt(0)));
export const client = createClient({
  projectId: "24o55ynn",  
  dataset: "production",
  apiVersion: "2024-01-01",
  useCdn: import.meta.env.PROD, // live data in dev, CDN only in production
});