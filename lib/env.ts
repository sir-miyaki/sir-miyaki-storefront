// Which environment this server is: production (the default) or staging.
// Set APP_ENV=staging only on the staging stack (deploy/docker-compose.yml,
// written by the deploy workflow for the develop branch). Read on the server at
// request time, like STORE_BRAND, so one Docker image serves both.
export type AppEnv = "production" | "staging";

export function getAppEnv(): AppEnv {
  return (process.env.APP_ENV ?? "").trim().toLowerCase() === "staging" ? "staging" : "production";
}

export function isStaging(): boolean {
  return getAppEnv() === "staging";
}

/** Page metadata for search engines: staging asks not to be indexed or followed. */
export function searchRobots(): { index: boolean; follow: boolean } | undefined {
  return isStaging() ? { index: false, follow: false } : undefined;
}
