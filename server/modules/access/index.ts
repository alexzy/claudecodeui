// accountsRoutes: used by the server entrypoint to mount account management.
export { accountsRoutes } from '@/modules/access/access.module.js';
// enforceAccountAccess: used by the server entrypoint on every signed-in endpoint.
export { enforceAccountAccess } from '@/modules/access/member-access.middleware.js';
// getAccountAccess: used wherever something is listed, streamed or started for one account.
// restrictRunOptions, onAccountAccessChanged: used by WebSocket for runs and open connections.
// announceAccountAccessChanged: used by Auth when a user changes the password.
export {
  announceAccountAccessChanged,
  getAccountAccess,
  onAccountAccessChanged,
  restrictRunOptions,
} from '@/modules/access/account-access.service.js';
