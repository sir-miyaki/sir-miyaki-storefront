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

/**
 * True when search engines should stay out: always on staging, and on
 * production while it is password-locked (SITE_PRIVATE=true, set by the deploy
 * workflow together with the password).
 */
export function isPrivateSite(): boolean {
  return isStaging() || (process.env.SITE_PRIVATE ?? "").trim().toLowerCase() === "true";
}

/** Page metadata for search engines: a private site asks not to be indexed or followed. */
export function searchRobots(): { index: boolean; follow: boolean } | undefined {
  return isPrivateSite() ? { index: false, follow: false } : undefined;
}
