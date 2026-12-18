# Emergency Super Administrator

A protected, break-glass Super Administrator login. It exists so that, whatever happens to the other admin accounts, someone can always get back in and repair access.

## Why it matters
Normal Super Administrators can be demoted, deactivated or locked out. The emergency account cannot, so it is the last line of recovery.

Use it when:
- **Everyone else is locked out.** The other Super Admins left, lost email access or cannot sign in. The emergency login can still get in, fix things and invite new admins.
- **A Super Admin account is compromised or misused.** If someone demotes or deactivates the other admins, this account cannot be touched and can undo the damage.
- **Hand-over.** An owner who is not involved day to day can hold it as a safety net.

Day to day, the rule "there must always be at least one active Super Administrator" already keeps someone in charge. The emergency account matters when that rule is not enough, for example when every remaining Super Admin is unreachable or compromised.

## What it is (and is not)
- Same permissions as any Super Administrator. **No extra powers.**
- Cannot be demoted, deactivated or deleted from the CMS. Its email cannot be changed through the normal flow.
- Every sign-in alerts the other Super Admins and is audited as `staff.login.emergency`.
- Does **not** bypass the password policy or the 12-hour session limit.
- Does not help if the whole system is down. It is only a login.
- Works through email: if nobody can open the invited inbox, it is no use.

## Setting it up
1. Sign in as a Super Administrator and open **Users**.
2. Click **Invite emergency Super Admin**, enter the email, and send.
3. The holder opens the one-time link (valid 24 hours) and chooses their own password.
4. The button disappears once the account exists. Only one can exist. To resend an unfinished invitation, use **Resend invitation** on that user's page.

Code: `src/lib/rbac/emergency.ts` (`inviteEmergencySuperAdmin`), endpoint `POST /api/users/emergency-invite`, button `src/components/admin/EmergencyInviteButton.tsx`.

## Choosing and keeping it
- Use a **shared owner mailbox** that is reliably reachable, not a personal address.
- Keep the credentials safe and **do not use it for daily work.** Any sign-in alerts the other admins, so unexpected use is a signal to investigate.
- Review the audit log for `staff.login.emergency` entries.

## Related
- `docs/rbac/EMERGENCY_ADMIN_PASSWORD_RESET.md`: the hidden admin-triggered reset for another account.
