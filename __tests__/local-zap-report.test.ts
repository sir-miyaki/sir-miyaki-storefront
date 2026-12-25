// The judge for the local ZAP attack scan (tests/local/zap-report.mjs):
// medium and high findings fail the run unless the rules file switches the
// rule off, or a medium one is accepted by its full reference with a reason;
// low findings are reported only.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const script = path.join(process.cwd(), "tests/local/zap-report.mjs");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zap-judge-"));
const rules = path.join(dir, "rules.tsv");
fs.writeFileSync(rules, "# rules\n10038\tFAIL\tCSP\n90028\tIGNORE\tOff: sends PUT\n");

const accepted = path.join(dir, "accepted.tsv");
fs.writeFileSync(
  accepted,
  "# accepted\r\n\r\n10055-6\tReact style attributes\r\n10055-5\n10055-7\t \n10038\tWhole rule\n10055-3\tHigh one\n",
);
const base = "http://127.0.0.1:3100";

function judge(report: unknown, extra: string[] = []) {
  const file = path.join(dir, `r${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(file, typeof report === "string" ? report : JSON.stringify(report));
  const env = { ...process.env, GITHUB_STEP_SUMMARY: "" };
  try {
    return { code: 0, out: execFileSync("node", [script, file, rules, ...extra], { env, encoding: "utf8" }) };
  } catch (e) {
    const err = e as { status: number; stdout: string };
    return { code: err.status, out: err.stdout };
  }
}

const alert = (pluginid: string, riskcode: string, confidence = "2") => ({
  pluginid,
  riskcode,
  confidence,
  alert: `Alert ${pluginid}`,
  count: "1",
});

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("local ZAP scan judge", () => {
  it("passes with no findings", () => {
    const r = judge({ site: [{ "@name": base, alerts: [] }] });
    expect(r.code).toBe(0);
    expect(r.out).toContain("No medium or high findings.");
  });

  it("fails on a medium finding that isn't switched off", () => {
    const r = judge({ site: [{ "@name": base, alerts: [alert("10038", "2")] }] });
    expect(r.code).toBe(1);
    expect(r.out).toContain("| Medium risk | Alert 10038 (10038) | OPEN |");
    expect(r.out).toContain("1 medium or high finding(s) to fix.");
  });

  it("skips a high finding whose rule is switched off, and reports low ones only", () => {
    const r = judge({ site: [{ "@name": base, alerts: [alert("90028", "3"), alert("10054", "1")] }] });
    expect(r.code).toBe(0);
    expect(r.out).toContain("rule switched off or accepted in the rules file");
    expect(r.out).toContain("low risk: reported only");
  });

  it("accepts a single finding by its alert reference, with its reason, and no others", () => {
    const csp = (ref: string) => ({ ...alert("10055", "2"), alertRef: ref, alert: `CSP ${ref}` });
    const ok = judge({ site: [{ "@name": base, alerts: [csp("10055-6")] }] }, [accepted]);
    expect(ok.code).toBe(0);
    expect(ok.out).toContain("| Medium risk | CSP 10055-6 (10055-6) | accepted | 1 place(s), accepted: React style attributes |");
    // Another finding of the same rule still fails.
    const open = judge({ site: [{ "@name": base, alerts: [csp("10055-6"), csp("10055-5")] }] }, [accepted]);
    expect(open.code).toBe(1);
    expect(open.out).toContain("| Medium risk | CSP 10055-5 (10055-5) | OPEN |");
    // Without the accepted file, nothing is accepted.
    expect(judge({ site: [{ "@name": base, alerts: [csp("10055-6")] }] }).code).toBe(1);
  });

  it("accepts nothing from a line without a reason, a bare rule number, or a high finding", () => {
    const csp = (ref: string, risk = "2") => ({ ...alert("10055", risk), alertRef: ref, alert: `CSP ${ref}` });
    for (const a of [csp("10055-5"), csp("10055-7"), csp("10055-3", "3"), alert("10038", "2")]) {
      const r = judge({ site: [{ "@name": base, alerts: [a] }] }, [accepted]);
      expect(r.code).toBe(1);
      expect(r.out).toContain("| OPEN |");
    }
  });

  it("reads a rules line with Windows line endings, and shows the rule number when a reference is empty", () => {
    const crlf = path.join(dir, "crlf.tsv");
    fs.writeFileSync(crlf, "90028\tIGNORE\r\n");
    const file = path.join(dir, "crlf.json");
    fs.writeFileSync(file, JSON.stringify({ site: [{ "@name": base, alerts: [alert("90028", "3")] }] }));
    expect(execFileSync("node", [script, file, crlf], { env: { ...process.env, GITHUB_STEP_SUMMARY: "" }, encoding: "utf8" })).toContain("skipped");
    const r = judge({ site: [{ "@name": base, alerts: [{ ...alert("10038", "2"), alertRef: "" }] }] });
    expect(r.out).toContain("| Alert 10038 (10038) | OPEN |");
  });

  it("fails a report that shows no scan of the local build", () => {
    for (const report of [{}, [], { site: [] }, { site: [{ "@name": "https://example.com", alerts: [] }] }]) {
      const r = judge(report);
      expect(r.code).toBe(1);
      expect(r.out).toContain("The scan reached nothing on the local build.");
    }
  });

  it("ignores findings marked as false positives and informational ones", () => {
    const r = judge({ site: [{ "@name": base, alerts: [alert("10038", "3", "0"), alert("10038", "0")] }] });
    expect(r.code).toBe(0);
    expect(r.out).toContain("no findings");
  });

  it("fails when the scan made no usable report", () => {
    expect(judge("not json").code).toBe(1);
    const missing = (() => {
      try {
        execFileSync("node", [script, path.join(dir, "missing.json"), rules], {
          env: { ...process.env, GITHUB_STEP_SUMMARY: "" },
          encoding: "utf8",
        });
        return 0;
      } catch (e) {
        return (e as { status: number }).status;
      }
    })();
    expect(missing).toBe(1);
  });

  it("needs both a report and a rules file", () => {
    let code = 0;
    try {
      execFileSync("node", [script], { encoding: "utf8", stdio: "pipe" });
    } catch (e) {
      code = (e as { status: number }).status;
    }
    expect(code).toBe(2);
  });
});
