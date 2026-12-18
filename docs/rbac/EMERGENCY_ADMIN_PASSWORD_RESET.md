# Emergency: admin-triggered staff password reset (not in the UI)

`adminTriggerReset` in `src/lib/rbac/staffService.ts` is fully built but **deliberately not exposed** by any endpoint or button. It is a break-glass option for emergencies, for example a staff member locked out whose "Forgot password" email is not reaching them, or an account that may be compromised.

## What it does
- A Super Administrator (`staff.manage`) sends another staff member a **reset link**. It never sets or reveals a password.
- The link goes to `/staff/reset?token=...`, works once, and expires in 30 minutes.
- A reason is required. The action is audited (`staff.resetPassword.admin`).
- Refused when: the target is the actor (use "Forgot password"), or the account is not active and fully set up.

## How to use it in an emergency
Nothing calls it today, so a developer has to add the entry point. Smallest change, in `src/lib/rbac/staffEndpoints.ts`:

```ts
import { adminTriggerReset } from './staffService'
// inside staffEndpoints, next to the other '/:id/...' routes:
{ path: '/:id/reset-password', method: 'post', handler: async (req) => mutate(req, (u, b) => adminTriggerReset(req.payload, u, uid(req), b.reason)) },
```

Then, signed in as a Super Administrator in the admin panel's browser console:

```js
fetch('/api/users/<USER_ID>/reset-password', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'Why this is needed' }) }).then(r => r.json())
```

Remove the route again afterwards unless you decide to keep it. To expose it as a button, copy `src/components/admin/StaffAccessActions.tsx`.

## Related
See `docs/rbac/EMERGENCY_SUPER_ADMIN.md` for the protected emergency account.
