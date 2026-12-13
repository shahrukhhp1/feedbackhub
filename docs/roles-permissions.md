# Roles and permissions

Authorization has two layers: a global user role and a per-app membership role. Server checks enforce access; UI visibility does not grant permission.

## Global roles

| Capability | superadmin | admin | viewer |
|------------|:----------:|:-----:|:------:|
| Access every app without membership | Yes | No | No |
| Create an app | Yes | Yes | No |
| Manage team accounts and global roles | Yes | No | No |
| Create organizations | Yes | Yes, subject to quota | No |
| Create, edit, publish, and unpublish promotions | Any organization | Organizations they own or belong to | No |
| Add or remove organization admins | Any organization | Organizations they own | No |
| Move or unassign existing apps | Yes | No | No |
| List all user accounts and manage admin VIP status | Yes | No | No |
| View audit logs | Yes | No | No |
| Access app resources | All apps | Membership required | Membership required |

Global roles are stored in `user.role`. Global helpers live in `src/server/auth/permissions.ts`. Creating an app adds the creator as an app admin.

## Organization and app limits

An admin can create one organization and up to five apps under it. A superadmin can grant VIP status in **Team**, raising the limit to 10 owned organizations and 100 apps in total across them. New apps created by an admin must belong to an organization they own. The quota counts all apps assigned to those organizations, including inactive apps. A superadmin moving an app into an owned organization uses one of its owner's slots.

Removing VIP preserves existing organizations and apps. An admin at or above either standard limit cannot add another of that resource. Existing organizations start without an owner and existing app assignments and feedback permissions are preserved.

## Organization team roles

**Team** groups users by organization. Superadmins can see all groups and the accounts without an organization. Other signed-in users see the rosters of the organizations they own or actively belong to.

| Organization role | Team access |
|-------------------|-------------|
| Owner or Admin | View the roster, email invitations, change membership roles, and suspend or restore members’ access |
| Developer | View the roster and use existing permissions on assigned apps |
| Viewer | View the roster |

An organization suspension blocks roster access, delegated promotion access, and access to assigned apps in that organization. It does not sign the user out or suspend access elsewhere. Global account disable and permanent deletion remain superadmin actions. Superadmins can move a membership or assign an unassigned user from **Team**. Organization ownership and per-app assignments are tracked separately. A suspended membership with existing app assignments can be moved after those assignments are removed.

Invitations expire after 24 hours and can be accepted once using the email that received the invitation. New users choose a password first. Existing users sign in with their account. The invitation grants the selected organization role and does not grant automatic access to apps.

Active global admins with the organization Admin role can manage its promotions. The organization owner can also add existing global admins through **Organizations → Manage members**. Joining an organization does not use the member’s organization or app quota.

## Per-app roles

Membership is stored in `app_members` with a unique `(app_id, user_id)` pair. `src/server/auth/app-access.ts` enforces app access.

| Capability within an app | app admin | app viewer |
|--------------------------|:---------:|:----------:|
| View app, installations, questions, answers, and conversations | Yes | Yes |
| Export answers | Yes | Yes |
| Update app, rotate key, revoke installation | Yes | No |
| Create/update/publish questions | Yes | No |
| Reply/close/reopen conversations | Yes | No |
| Add/remove members or change app roles | Yes | No |

Global superadmins bypass app membership checks. For other users, `appRole` governs app operations independently of global role: a global admin with app viewer membership cannot manage that app; a global viewer with app admin membership can manage it. Global role restrictions still apply to creating apps and system-wide operations.

`assertCanViewApp` requires membership; `assertCanManageApp` requires app admin membership. List queries filter to accessible apps using `getAccessibleAppIds` or `resolveAppIdFilter`. Read routes require a valid session plus the relevant app access checks, which may occur in services.

## Membership and account safeguards

- App membership is assigned to an existing, enabled user by email; it does not create a new account.
- App membership operations prevent removing or demoting the last app admin.
- Superadmins can disable an account to revoke its sessions and block sign-in. They can enable it again from **Team**.
- **Delete permanently** removes the user account, credentials, sessions, and memberships. It preserves app records, questions, replies, and audit history. Users who own an organization, users who are the only admin of an app, and the signed-in operator cannot be deleted from **Team**.
- Team management prevents disabling or demoting the final active global superadmin.
- After account creation, the Team page displays the generated temporary password for the superadmin to copy. The new user must change it on first login. Account creation does not send a welcome email. With SMTP configured, users can request a password reset link from the sign-in page.
- Superadmins can use **Edit password** on any account in `/team` to set a new temporary password. The server stores a Better Auth password hash, revokes that account’s sessions, and requires a password change at the next sign-in.
- With SMTP configured, public signup grants the global admin role after verification through a single-use email link. These users start with the standard organization and app quotas. Account management is handled through Feedback Hub’s Team routes and requires the superadmin role.
- Bootstrap creates `SUPERADMIN_EMAIL` if that email is absent, even if other admin accounts exist. It does not overwrite an existing account or password.

See `src/server/services/app-members.service.ts`, `src/server/services/team.service.ts`, and `scripts/bootstrap-superadmin.mjs` for implementation.

## Mobile and website clients

Client installations use bearer tokens, separate from administrator roles and sessions. Each token is scoped to one app and installation. Clients can access only their own conversations and messages, and eligible active questions for their app.

Tokens have no time-based expiry. Revocation and re-registration invalidate the current token; re-registration clears revocation and issues a replacement. App key rotation affects future registrations, while existing installation tokens remain valid. An inactive app rejects authenticated access.
