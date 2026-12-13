# Owner account recovery

How a store owner, a staff member (once staff accounts exist) or anyone on the Kgosi team gets back into a
Kgosi account. The point is that nobody can talk their way into someone
else's store.

## The only way back in

1. The person opens "Forgot password" on the sign-in page.
2. Kgosi emails a reset link to the address already on the account.
3. The link works once and expires.

Password reset by email is still being built. Until it is live, nobody's
account is recovered any other way.

That is all. There is no other route back into an account. Claiming a new
store is a separate route with its own rules, below.

## What the Kgosi team never does

- Never changes an account's email address, password or role because someone
  asked by phone, WhatsApp, email, social media or in person.
- Never sends a reset link to any address other than the one on the account.
- Never asks anyone for their password, a reset link or a sign-in code, and
  never accepts one if offered.
- Never turns off a store owner's protections to "help" someone in. (The lock
  after repeated wrong passwords is in PR 27, not merged yet.)

Anyone asking for one of these is told, politely, that Kgosi can't do it and
how the reset works. This holds even when the caller sounds urgent, knows
details about the store, or says they are the owner.

## When the owner can no longer reach their email

The owner first gets their email account back from their email provider, then
uses "Forgot password". If that isn't possible, Kgosi does not move the
store to a new email. The owner can open a new account, and the old store stays
as it is. Its Kgosi plan is cancelled the same way as any plan: from the owner's
own signed-in dashboard, or by the owner in their PayFast account. Kgosi never
cancels, pauses or hands over a store because someone phoned or messaged.

## Store claim links

When Kgosi sets up a store for an owner, the Kgosi CRM makes a claim link
bound to the owner's email. Whoever opens it signed in with that email gets
the store, and sign-up doesn't confirm emails yet. So:

- The claim email is the one agreed with the owner when the store was set up.
- It is never changed because someone asks on a call or in a message.
- Until Kgosi sends email itself, the link is sent only to that email address,
  never by WhatsApp, text or phone.

## Staff accounts

Staff accounts aren't built yet. Once they are, staff will be managed by the
store owner from the owner's own signed-in dashboard, and Kgosi won't add or
change staff for an owner.

## Kgosi team accounts

The same rules apply to the Kgosi team. A team member who loses access uses
"Forgot password" like everyone else.

## If something looks wrong

If an owner reports that someone else got into their store, the Kgosi team
signs out all of that account's sessions and asks the owner to reset their
password through the email link. There's no button for this yet: for now it's
done by deleting that account's rows in the `kgosi_session` table, after
checking the request came from the account's own email. Nothing about the
account is changed on the caller's word alone.
