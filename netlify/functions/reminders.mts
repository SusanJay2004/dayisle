import type { Config } from "@netlify/functions";
import { durable, contact } from "../../server/netlify";
import { dispatch, makeSender } from "../../server/push";

export default async () => {
  const store = durable();
  const stats = await dispatch(store, (sub, payload) => makeSender(store, contact())(sub, payload));
  if (stats.due) console.info("Reminder batches", stats);
  return new Response(null, { status: stats.failed ? 503 : 204 });
};
export const config: Config = { schedule: "* * * * *" };
