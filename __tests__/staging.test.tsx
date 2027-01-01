/**
 * Staging site: non-production banner and no-index, switched on only by
 * APP_ENV=staging so the live store never shows them.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

import { getAppEnv, isStaging, isPrivateSite, searchRobots } from "@/lib/env";
import { StagingBanner, STAGING_BANNER_TEXT } from "@/components/shell/StagingBanner";
import { HydrationMark } from "@/components/shell/HydrationMark";
import { PageReadyMark } from "@/components/shell/PageReadyMark";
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
    const body = layout.slice(layout.indexOf("<body"), layout.indexOf("</body>"));
    expect(body).toMatch(/<StagingBanner \/>/);
    expect(body.indexOf("<StagingBanner />")).toBeLessThan(body.indexOf("{children}"));
    expect(layout).toContain("searchRobots()");
  });
});

describe("hydration mark", () => {
  it("marks the page as ready once React has taken over, and renders nothing", () => {
    delete document.documentElement.dataset.hydrated;
    const { container } = render(<HydrationMark />);
    expect(container.innerHTML).toBe("");
    expect(document.documentElement.dataset.hydrated).toBe("1");
    delete document.documentElement.dataset.hydrated;
  });

  it("is mounted once in the root layout", () => {
    const layout = fs.readFileSync(path.join(root, "app/layout.tsx"), "utf8");
    expect(layout.match(/<HydrationMark \/>/g)).toHaveLength(1);
  });
});

describe("page-ready mark", () => {
  it("marks the page's own path once its content has hydrated, renders nothing, and clears on leaving", () => {
    delete document.documentElement.dataset.pageReady;
    const { container, unmount } = render(<PageReadyMark />);
    expect(container.innerHTML).toBe("");
    expect(document.documentElement.dataset.pageReady).toBe(window.location.pathname);
    unmount();
    expect(document.documentElement.dataset.pageReady).toBeUndefined();
  });

  it("leaves a newer page's mark alone when an older page goes", () => {
    const { unmount } = render(<PageReadyMark />);
    document.documentElement.dataset.pageReady = "/next/page";
    unmount();
    expect(document.documentElement.dataset.pageReady).toBe("/next/page");
    delete document.documentElement.dataset.pageReady;
  });

  it("is mounted in the owner frame, which tells tests to wait for it", () => {
    const frame = fs.readFileSync(path.join(root, "components/platform/AppFrame.tsx"), "utf8");
    expect(frame.match(/<PageReadyMark \/>/g)).toHaveLength(1);
    expect(frame).toContain('data-page-ready-mark=""');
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

  it("keeps crawlers out of production while it is locked", () => {
    vi.stubEnv("SITE_PRIVATE", "true");
    expect(isStaging()).toBe(false);
    expect(isPrivateSite()).toBe(true);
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

  it("locks staging always and production unless PROD_LOCKED is false", () => {
    const locked = fs.readFileSync(path.join(root, "deploy/docker-compose.locked.yml"), "utf8");
    expect(locked).toContain("basicauth.users=${SITE_BASIC_AUTH:?set SITE_BASIC_AUTH}");
    expect(compose).not.toContain("basicauth");
    expect(compose).toContain("SITE_PRIVATE: ${SITE_PRIVATE:-false}");
    expect(workflow).toContain('lock "${STG_USER:-kgosi}" "$STG_PASS" STAGING_PASSWORD');
    expect(workflow).toContain('lock "${PROD_USER:-kgosi-live}" "$PROD_PASS" PROD_SITE_PASSWORD');
    expect(workflow).toContain('if [ "${PROD_LOCKED:-true}" = "false" ]; then');
    expect(workflow).toContain("files=docker-compose.yml:docker-compose.locked.yml; private=true");
    expect(workflow).toContain("scp deploy/docker-compose.yml deploy/docker-compose.locked.yml");
    // No password or hash is kept in the repository.
    expect(locked).not.toMatch(/\$apr1\$/);
    expect(workflow).not.toMatch(/\$apr1\$/);
  });

  it("lets only the payment notice addresses past the staging password", () => {
    const locked = fs.readFileSync(path.join(root, "deploy/docker-compose.locked.yml"), "utf8");
    expect(locked).toContain("-itn.rule=Host(`${DOMAIN}`) && Path(`/api/payfast/itn`)");
    // Each store's own Paystack webhook link, and nothing else under /pay.
    expect(locked).toContain("-paystack.rule=Host(`${DOMAIN}`) && Method(`POST`) && PathRegexp(`^/pay/paystack/[a-z0-9-]{3,40}$`)");
    expect(locked).toContain("-paystack.priority=1000");
    expect(locked).toContain("-paystack.service=${STACK_NAME}");
    expect(locked).not.toMatch(/PathPrefix\(`\/pay\/`\)/);
  });

  it("gives staging only a Paystack test key, and production none", () => {
    expect(workflow).toContain("STG_PS_KEY: ${{ secrets.STAGING_PAYSTACK_SECRET_KEY }}");
    expect(workflow).toContain('if [[ "$STG_PS_KEY" =~ ^sk_test_[A-Za-z0-9]{16,128}$ ]]; then');
    expect(workflow).toContain('echo "PAYSTACK_MODE=${PAYSTACK_MODE}"');
    // Production keeps Paystack off: only the develop branch sets a key.
    const main = workflow.slice(workflow.indexOf("            main)"), workflow.indexOf("            develop)"));
    expect(main).not.toContain("ps_mode=sandbox");
    expect(compose).toContain("PAYSTACK_MODE: ${PAYSTACK_MODE:-off}");
  });

  it("keeps every job that needs the server off unless SERVER_READY is true", () => {
    // The VPS was deleted on 23 Dec 2026; one repository variable brings these back.
    const gate = "vars.SERVER_READY == 'true'";
    const job = (file: string, name: string) => {
      const text = fs.readFileSync(path.join(root, ".github/workflows", file), "utf8");
      const start = text.indexOf(`\n  ${name}:\n`);
      expect(start).toBeGreaterThan(-1);
      const rest = text.slice(start + 1);
      const next = rest.slice(1).search(/\n  [a-z-]+:\n/);
      return next === -1 ? rest : rest.slice(0, next + 1);
    };
    expect(job("deploy.yml", "deploy")).toContain(gate);
    expect(job("attack-tests.yml", "wait")).toContain(gate);
    expect(job("staging-checks.yml", "wait-for-deploy")).toContain(gate);
    expect(job("staging-look.yml", "look")).toContain(gate);
    // The rest of each staging workflow waits on that first job.
    expect(job("attack-tests.yml", "attacks")).toContain("needs: wait");
    expect(job("staging-checks.yml", "headers")).toContain("needs: wait-for-deploy");
    expect(job("staging-checks.yml", "zap")).toContain("needs: wait-for-deploy");
    expect(workflow).not.toContain("vars.DEPLOY_ENABLED");
  });

  it("keeps the reverse proxy in the repository, as the app's routes expect", () => {
    const traefik = fs.readFileSync(path.join(root, "deploy/traefik/docker-compose.yml"), "utf8");
    const dynamic = fs.readFileSync(path.join(root, "deploy/traefik/dynamic.yml"), "utf8");
    expect(traefik).toContain("--providers.docker.exposedbydefault=false");
    expect(traefik).toContain("--entrypoints.web.address=:80");
    expect(traefik).toContain("--entrypoints.websecure.address=:443");
    expect(traefik).toContain("--entrypoints.web.http.redirections.entrypoint.to=websecure");
    expect(traefik).toContain("--certificatesresolvers.letsencrypt.acme.httpchallenge.entrypoint=web");
    expect(traefik).toContain("/var/run/docker.sock:/var/run/docker.sock:ro");
    expect(traefik).toContain("--api.dashboard=false");
    expect(traefik).not.toContain("--api.insecure");
    expect(dynamic).toContain("minVersion: VersionTLS12");
    // The app's labels name the same entrypoints and resolver.
    expect(compose).toContain(".entrypoints=websecure");
    expect(compose).toContain(".tls.certresolver=letsencrypt");
    // Headers come from the app only, so the proxy must not set its own CSP.
    expect(traefik + compose).not.toMatch(/\.headers\.|contentSecurityPolicy/i);
  });

  it("compresses pages at the proxy, with the password still first on locked sites", () => {
    const locked = fs.readFileSync(path.join(root, "deploy/docker-compose.locked.yml"), "utf8");
    expect(compose).toContain("-compress.compress.encodings=br,gzip");
    // Server-action and live-update replies stay uncompressed (the reason the app has compress: false).
    expect(compose).toContain("-compress.compress.excludedcontenttypes=text/x-component,text/event-stream");
    expect(compose).toContain(".middlewares=${STACK_NAME:-sir-miyaki}-compress");
    expect(locked).toContain(".middlewares=${STACK_NAME}-auth,${STACK_NAME}-compress");
    const config = fs.readFileSync(path.join(root, "next.config.ts"), "utf8");
    expect(config).toContain("compress: false");
  });

  it("passes the Resend key and sender from GitHub to the app, never a value", () => {
    expect(compose).toContain("RESEND_API_KEY: ${RESEND_API_KEY:-}");
    expect(compose).toContain("EMAIL_FROM: ${EMAIL_FROM:-}");
    expect(workflow).toContain("PROD_RESEND: ${{ secrets.RESEND_API_KEY }}");
    expect(workflow).toContain("STG_RESEND: ${{ secrets.STAGING_RESEND_API_KEY }}");
    expect(workflow).toContain('if [[ ! "$key" =~ ^re_[A-Za-z0-9_]{8,200}$ ]]; then');
    expect(workflow).toContain('echo "::add-mask::${key}"');
    expect(workflow).toContain('echo "RESEND_API_KEY=${RESEND_API_KEY:-}"');
    expect(workflow).toContain("echo \"EMAIL_FROM='${EMAIL_FROM:-}'\"");
    expect(workflow).not.toMatch(/re_[A-Za-z0-9]{8,}/);
  });

  it("keeps production closed to visitors unless PROD_OFFLINE is false", () => {
    const offline = fs.readFileSync(path.join(root, "deploy/docker-compose.offline.yml"), "utf8");
    expect(offline).toContain("traefik.enable=false");
    expect(workflow).toContain('if [ "${PROD_OFFLINE:-true}" != "false" ]; then');
    expect(workflow).toContain("files=docker-compose.yml:docker-compose.offline.yml");
    expect(workflow).toContain("deploy/docker-compose.offline.yml deploy/.env");
    expect(workflow).toContain('if [ "${OFFLINE}" = "true" ]; then');
    // Only production can be kept offline; staging always deploys behind its password.
    const develop = workflow.slice(workflow.indexOf("            develop)"));
    expect(develop.slice(0, develop.indexOf(";;"))).not.toContain("offline=true");
  });
});
