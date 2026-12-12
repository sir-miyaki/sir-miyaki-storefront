/**
 * Staging site: non-production banner and no-index, switched on only by
 * APP_ENV=staging so the live store never shows them.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

import { getAppEnv, isStaging, searchRobots } from "@/lib/env";
import { StagingBanner, STAGING_BANNER_TEXT } from "@/components/shell/StagingBanner";
import robots from "@/app/robots";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const root = path.resolve(__dirname, "..");

describe("app environment", () => {
  it("is production unless APP_ENV says staging", () => {
    expect(getAppEnv()).toBe("production");
    vi.stubEnv("APP_ENV", "production");
    expect(isStaging()).toBe(false);
    vi.stubEnv("APP_ENV", " Staging ");
    expect(isStaging()).toBe(true);
  });
});

describe("staging banner", () => {
  it("does not render on production", () => {
    const { container } = render(<StagingBanner />);
    expect(container.innerHTML).toBe("");
  });

  it("renders the test-site notice on staging", () => {
    vi.stubEnv("APP_ENV", "staging");
    const { container, getByRole } = render(<StagingBanner />);
    expect(getByRole("note", { name: "Test site" })).toBeTruthy();
    expect(container.textContent).toContain(STAGING_BANNER_TEXT);
    expect(container.textContent).toContain("Orders are not real");
  });

  it("sits at the top of every page, in the root layout", () => {
    const layout = fs.readFileSync(path.join(root, "app/layout.tsx"), "utf8");
    expect(layout).toMatch(/<StagingBanner \/>\s*<AnnouncementBar \/>/);
    expect(layout).toContain("searchRobots()");
  });
});

describe("search engines", () => {
  it("allows crawlers on production", () => {
    expect(robots().rules).toEqual({ userAgent: "*", allow: "/" });
    expect(searchRobots()).toBeUndefined();
  });

  it("keeps crawlers out of staging", () => {
    vi.stubEnv("APP_ENV", "staging");
    expect(robots().rules).toEqual({ userAgent: "*", disallow: "/" });
    expect(searchRobots()).toEqual({ index: false, follow: false });
  });
});

describe("deploy wiring", () => {
  const compose = fs.readFileSync(path.join(root, "deploy/docker-compose.yml"), "utf8");
  const workflow = fs.readFileSync(path.join(root, ".github/workflows/deploy.yml"), "utf8");

  it("keeps production's stack name as the default", () => {
    expect(compose).toContain("name: ${STACK_NAME:-sir-miyaki}");
    expect(compose).toContain("APP_ENV: ${APP_ENV:-production}");
  });

  it("deploys develop to a separate staging stack", () => {
    expect(workflow).toContain("branches: [main, develop]");
    expect(workflow).toContain("dir=/docker/kgosi-staging; stack=kgosi-staging");
    expect(workflow).toContain("dir=/docker/sir-miyaki; stack=sir-miyaki");
    expect(workflow).toContain('STG_PG: ${{ secrets.STAGING_POSTGRES_PASSWORD }}');
  });

  it("puts a password on staging only", () => {
    const staging = fs.readFileSync(path.join(root, "deploy/docker-compose.staging.yml"), "utf8");
    expect(staging).toContain("basicauth.users=${STAGING_BASIC_AUTH:?set STAGING_BASIC_AUTH}");
    expect(compose).not.toContain("basicauth");
    expect(workflow).toContain("files=docker-compose.yml:docker-compose.staging.yml");
    expect(workflow).toContain("files=docker-compose.yml; site_user=\"\"");
    // No password or hash is kept in the repository.
    expect(staging).not.toMatch(/\$apr1\$/);
    expect(workflow).not.toMatch(/\$apr1\$/);
  });
});
