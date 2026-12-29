// /dashboard/<slug>/settings/payments (owner only): how shoppers pay the
// store (build plan step 4; designs PS-choose, PS-start, PS-form,
// PS-checking, PS-error, PS-linked-test, PS-linked, PS-switch, phone and
// computer, and PS-linked-test-waiting and PS-switch-linked, approved 28
// Dec), and PayFast's FC-start, FC-form, FC-checking, FC-linked,
// FC-error-pass, FC-linked-switch, FC-switch and FC-switch-linked (approved
// 28 Dec). See lib/dashboard/payments-tab.ts for which screen shows.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppFrame } from "@/components/platform/AppFrame";
import { ActionForm } from "@/components/platform/serverForm";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { Panel, ownerStyles } from "@/components/owner/OwnerPage";
import { SMIcon } from "@/components/ui/SMIcon";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { paystackWebhookUrl } from "@/lib/dashboard/paystack";
import { linkedOn, parseStep, PAYFAST_SIGNUP_URL, paymentsLinks, paymentsScreen } from "@/lib/dashboard/payments-tab";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { linkPayfastAction, linkPaystackAction, switchToPayfastAction, switchToPaystackAction } from "../../../actions";
import { PageHead } from "../plan/ui";
import { CopyLink } from "./CopyLink";
import { PayfastForm } from "./PayfastForm";
import { PaystackForm } from "./PaystackForm";
import { Toast } from "../plan/Toast";
import styles from "./Payments.module.css";

export const metadata: Metadata = { title: "Payments · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Search = { step?: string | string[]; linked?: string | string[] };

const main = `${ownerStyles.btn} ${ownerStyles.btnMain}`;
const quiet = `${ownerStyles.btn} ${ownerStyles.btnQuiet}`;

function Notice({ tone, icon, title, children }: { tone: "warn" | "bad" | "good"; icon: string; title: string; children: ReactNode }) {
  const cls = tone === "warn" ? styles.noticeWarn : tone === "bad" ? styles.noticeBad : styles.noticeGood;
  return (
    <div role="status" className={`${styles.notice} ${cls}`}>
      <SMIcon name={icon} />
      <div className={styles.noticeText}>
        <span className={styles.noticeTitle}>{title}</span>
        <span className={styles.noticeLine}>{children}</span>
      </div>
    </div>
  );
}

export default async function PaymentsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Search> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings/payments`);
  const links = paymentsLinks(store.slug);
  const screen = paymentsScreen(store, parseStep(sp.step));
  const webhookUrl = paystackWebhookUrl(store.slug);

  let body: ReactNode;
  switch (screen.kind) {
    case "choose":
      body = (
        <>
          <Notice tone="warn" icon="warning" title="No payment provider is linked yet">
            Shoppers can browse your store but can’t pay yet.
          </Notice>
          <Panel title="Choose how shoppers pay you" lead="Pick the one you already use, or the one you’d like to open an account with." labelledBy="pay-choose">
            <div className={styles.choices}>
              <div className={styles.choice}>
                <div className={styles.choiceHead}>
                  <SMIcon name="payments" />
                  <h3 className={styles.h3}>PayFast</h3>
                </div>
                <ul className={styles.choiceList}>
                  <li>Shoppers pay on PayFast’s page.</li>
                  <li>You need your merchant ID, merchant key and passphrase.</li>
                </ul>
                <a href={links.payfastStart} className={`${main} ${styles.self}`}>
                  Link PayFast
                </a>
              </div>
              <div className={styles.choice}>
                <div className={styles.choiceHead}>
                  <SMIcon name="payments" />
                  <h3 className={styles.h3}>Paystack</h3>
                </div>
                <ul className={styles.choiceList}>
                  <li>Shoppers pay on Paystack’s page.</li>
                  <li>You need your public key and secret key, and you paste one Kgosi link into Paystack.</li>
                </ul>
                <a href={links.paystackStart} className={`${main} ${styles.self}`}>
                  Link Paystack
                </a>
              </div>
            </div>
            <p className={styles.small}>
              Either way the money goes straight to you, and Kgosi takes nothing from your sales. Each one charges its own fees. Shoppers use one at a
              time, and you can switch later.
            </p>
          </Panel>
        </>
      );
      break;
    case "paystack-start":
      body = (
        <>
          <Notice tone="warn" icon="warning" title="Paystack is not linked">
            Shoppers can browse your store but can’t pay yet.
          </Notice>
          <Panel
            title="Link your Paystack account"
            lead="Shoppers pay on Paystack’s page and the money goes straight to you. Kgosi takes nothing from your sales."
            labelledBy="pay-start"
          >
            <ol className={styles.steps}>
              <li>Sign in to Paystack and open Settings, then API Keys &amp; Webhooks.</li>
              <li>Paste your Kgosi webhook link (below) in Webhook URL and save.</li>
              <li>Copy your public key and secret key.</li>
              <li>Paste them here and check them.</li>
            </ol>
            <CopyLink url={webhookUrl} />
            <div className={styles.actions}>
              <a href={links.paystackDetails} className={main}>
                Start linking
              </a>
              <a href="https://dashboard.paystack.com/#/signup" target="_blank" rel="noopener noreferrer" className={quiet}>
                I don’t have Paystack yet
              </a>
              <a href={links.choose} className={quiet}>
                Use PayFast instead
              </a>
            </div>
          </Panel>
        </>
      );
      break;
    case "paystack-form":
      body = (
        <PaystackForm
          action={linkPaystackAction.bind(null, store.slug)}
          webhookUrl={webhookUrl}
          cancelHref={links.paystackStart}
          publicKey={store.paystackPublicKey ?? ""}
        />
      );
      break;
    case "paystack-reenter":
      // PS-form-reenter: the old keys are never shown or filled in.
      body = (
        <PaystackForm
          action={linkPaystackAction.bind(null, store.slug)}
          webhookUrl={webhookUrl}
          cancelHref={links.tab}
          publicKey=""
          notice={{
            title: "Paste your Paystack keys again",
            text: "Kgosi couldn’t use the Paystack keys it saved, so it needs them again before shoppers can pay with Paystack. Shoppers still pay with PayFast until then.",
          }}
        />
      );
      break;
    case "paystack-linked": {
      const { view } = screen;
      const test = view.mode === "test";
      body = (
        <>
          {test ? (
            <Notice tone="warn" icon="science" title="Paystack is linked in test mode">
              Shoppers can try your checkout, but no real money moves. Add your live keys when you’re ready to take payments.
            </Notice>
          ) : (
            <Notice tone="good" icon="check_circle" title="Paystack is linked">
              Shoppers can now pay you on Paystack’s page. You keep all of it.
            </Notice>
          )}
          <Panel title="Paystack" labelledBy="pay-linked">
            <dl className={styles.facts}>
              <dt>Public key</dt>
              <dd className={`${styles.fact} ${styles.factMono}`}>{view.publicKey}</dd>
              <dt>Mode</dt>
              <dd className={styles.fact}>{test ? "Test" : "Live"}</dd>
              <dt>Linked on</dt>
              <dd className={styles.fact}>{view.linkedAt ? linkedOn(view.linkedAt) : ""}</dd>
              {test ? (
                <>
                  <dt>Webhook</dt>
                  {view.webhookReached ? (
                    <dd className={styles.fact}>Paystack reached Kgosi</dd>
                  ) : (
                    <dd className={`${styles.fact} ${styles.factStack}`}>
                      <span className={styles.waiting}>
                        <SMIcon name="progress_activity" size={16} color="#A8874A" />
                        Waiting for Paystack’s first notice
                      </span>
                      <span className={styles.waitingNote}>
                        Kgosi hears from Paystack once a shopper pays, or when you send a test notice from Paystack, under Settings, then API Keys &amp;
                        Webhooks.
                      </span>
                    </dd>
                  )}
                </>
              ) : null}
            </dl>
            <div className={styles.actions}>
              {test ? (
                <>
                  <a href={links.paystackDetails} className={main}>
                    Add live keys
                  </a>
                  <a href={links.overview} className={quiet}>
                    Back to overview
                  </a>
                </>
              ) : (
                <>
                  <a href={links.overview} className={main}>
                    Back to overview
                  </a>
                  <a href={links.paystackDetails} className={quiet}>
                    Change details
                  </a>
                  <a href={links.switch} className={quiet}>
                    Switch to PayFast
                  </a>
                </>
              )}
            </div>
          </Panel>
        </>
      );
      break;
    }
    case "paystack-switch":
      body = (
        <Panel
          title="Switch shoppers to PayFast?"
          lead={
            screen.payfastLinked
              ? "PayFast is already linked, so shoppers pay there as soon as you switch."
              : "PayFast needs to be linked first. Switching takes you to its linking steps."
          }
          labelledBy="pay-switch"
        >
          <ul className={styles.steps}>
            <li>From now on, shoppers pay on PayFast’s page.</li>
            <li>Orders already paid with Paystack stay as they are, and their refunds still go through Paystack.</li>
            <li>Your Paystack details stay saved, so you can switch back.</li>
          </ul>
          <ActionForm action={switchToPayfastAction.bind(null, store.slug)} className={styles.actions}>
            <button type="submit" className={main}>
              Switch to PayFast
            </button>
            <a href={links.tab} className={quiet}>
              Keep Paystack
            </a>
          </ActionForm>
        </Panel>
      );
      break;
    case "payfast-start":
      body = (
        <>
          <Notice tone="warn" icon="warning" title="PayFast is not linked">
            Shoppers can browse your store but can’t pay yet.
          </Notice>
          <Panel
            title="Link your PayFast account"
            lead="Shoppers pay on PayFast’s page and the money goes straight to you. Kgosi takes nothing from your sales."
            labelledBy="payfast-start"
          >
            <ol className={styles.steps}>
              <li>Sign in to PayFast and open Settings, then Integration.</li>
              <li>Copy your merchant ID, merchant key and passphrase.</li>
              <li>Paste them here and check them.</li>
            </ol>
            <div className={styles.actions}>
              <a href={links.payfastDetails} className={main}>
                Start linking
              </a>
              <a href={PAYFAST_SIGNUP_URL} target="_blank" rel="noopener noreferrer" className={quiet}>
                I don’t have PayFast yet
              </a>
            </div>
          </Panel>
        </>
      );
      break;
    case "payfast-form":
      body = (
        <PayfastForm
          action={linkPayfastAction.bind(null, store.slug)}
          cancelHref={links.payfastStart}
          merchantId={store.payfastMerchantId ?? ""}
          merchantKey={store.payfastMerchantKey ?? ""}
        />
      );
      break;
    case "payfast-linked": {
      const { view } = screen;
      body = (
        <>
          {/* Approved 28 Dec: the note shows only right after linking. */}
          {sp.linked === "payfast" ? (
            <Notice tone="good" icon="check_circle" title="PayFast is linked">
              Shoppers can now pay you by card on PayFast’s page. You keep all of it.
            </Notice>
          ) : null}
          <Panel title="PayFast" labelledBy="payfast-linked">
            <dl className={styles.facts}>
              <dt>Merchant ID</dt>
              <dd className={`${styles.fact} ${styles.factMono}`}>{view.merchantId}</dd>
              {view.linkedAt ? (
                <>
                  <dt>Linked on</dt>
                  <dd className={styles.fact}>{linkedOn(view.linkedAt)}</dd>
                </>
              ) : null}
            </dl>
            <div className={styles.actions}>
              <a href={links.overview} className={main}>
                Back to overview
              </a>
              <a href={links.payfastDetails} className={quiet}>
                Change details
              </a>
              <a href={links.switch} className={quiet}>
                Switch to Paystack
              </a>
            </div>
          </Panel>
          {sp.linked === "payfast" ? <Toast>PayFast linked</Toast> : null}
        </>
      );
      break;
    }
    case "payfast-switch":
      body = (
        <Panel
          title="Switch shoppers to Paystack?"
          lead={
            screen.paystackLinked
              ? "Paystack is already linked, so shoppers pay there as soon as you switch."
              : "Paystack needs to be linked first. Switching takes you to its linking steps."
          }
          labelledBy="payfast-switch"
        >
          <ul className={styles.steps}>
            <li>From now on, shoppers pay on Paystack’s page.</li>
            <li>Orders already paid with PayFast stay as they are, and their refunds still go through PayFast.</li>
            <li>Your PayFast details stay saved, so you can switch back.</li>
          </ul>
          <ActionForm action={switchToPaystackAction.bind(null, store.slug)} className={styles.actions}>
            <button type="submit" className={main}>
              Switch to Paystack
            </button>
            <a href={links.tab} className={quiet}>
              Keep PayFast
            </a>
          </ActionForm>
        </Panel>
      );
      break;
  }

  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}/settings`, "Settings", { role, newAlerts: await newAlertCount(store) })}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <PageHead title="Payments" />
      <SettingsTabs tabs={settingsTabs(store.slug)} current="Payments" />
      {body}
    </AppFrame>
  );
}
