import type { Config } from "@netlify/functions";
import { api } from "../../server/api";
import { durable, contact } from "../../server/netlify";
import { makeSender } from "../../server/push";

export default async (request: Request) => {
  const store = durable();
  return api(request, store, (sub, payload) => makeSender(store, contact())(sub, payload));
};
export const config: Config = {
  path: "/api/*",
  rateLimit: { windowLimit: 180, windowSize: 60, aggregateBy: ["ip"] },
};
