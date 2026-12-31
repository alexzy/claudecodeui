import assert from 'node:assert/strict';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, test, vi } from 'vitest';

import '@/modules/i18n';
import type * as ApiModule from '@/shared/api';
import type { AccountCapabilities, ManagedAccount, SettingsMainTab } from '@/shared/types';
import { canOpenSettingsTab } from '@/shared/utils';
import SettingsSidebar from '@/modules/settings/SettingsSidebar';
import UsersSettingsTab from '@/modules/settings/tabs/users-settings/UsersSettingsTab';

const ACCESS = vi.hoisted(() => ({ current: { isAdmin: true, allowShell: true, allowBypass: true } }));
const accounts = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), resetPassword: vi.fn() }));

vi.mock('@/modules/auth', () => ({
  useAuth: () => ({ user: { id: 1, username: 'owner' } }),
  useAccountAccess: () => ACCESS.current,
}));

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof ApiModule>();
  return { ...actual, api: { ...actual.api, accounts, projects: async () => Response.json([
    { projectId: 'a', displayName: 'Alpha', fullPath: '/work/alpha' },
    { projectId: 'b', displayName: 'Beta', fullPath: '/work/beta' },
  ]) } };
});

const account = (changes: Partial<ManagedAccount>): ManagedAccount => ({
  id: 1, username: 'owner', role: 'admin', isActive: true, allowShell: false, allowBypass: false,
  projectPaths: [], createdAt: '', lastLogin: null, ...changes,
});

const member = account({ id: 2, username: 'mei', role: 'member', projectPaths: ['/work/alpha'] });

beforeEach(() => {
  vi.resetAllMocks();
  accounts.list.mockImplementation(async () => Response.json({ success: true, data: { accounts: [account({}), member] } }));
});

test('changes to a member are sent together, and only on Save', async () => {
  accounts.update.mockImplementation(async (_id: number, changes: Partial<ManagedAccount>) =>
    Response.json({ success: true, data: { account: { ...member, ...changes } } }));
  render(<UsersSettingsTab />);
  fireEvent.click(await screen.findByRole('button', { name: /mei/ }));

  assert.equal((screen.getByRole('checkbox', { name: /Alpha/ }) as HTMLInputElement).checked, true);
  fireEvent.click(screen.getByRole('checkbox', { name: /Alpha/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Beta/ }));
  fireEvent.click(screen.getByRole('switch', { name: 'Shell' }));
  assert.ok(screen.getByText(/full rights of that user/));
  assert.equal(accounts.update.mock.calls.length, 0);

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved.');
  assert.deepEqual(accounts.update.mock.calls, [
    [2, { role: 'member', allowShell: true, allowBypass: false, projectPaths: ['/work/beta'] }],
  ]);
  assert.ok(screen.getByText('Member · 1 project · Shell'));
});

test('a refused change says why', async () => {
  accounts.update.mockImplementation(async () =>
    Response.json({ success: false, error: { code: 'LAST_ADMIN', message: 'x' } }, { status: 409 }));
  render(<UsersSettingsTab />);
  fireEvent.click(await screen.findByRole('button', { name: /owner/ }));
  // One's own account cannot be disabled here, and its password changes under My account.
  assert.equal(screen.queryByRole('button', { name: /Disable account|Reset password/ }), null);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'member' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText(/last administrator/);
});

test('a new account starts as a member without projects or switches', async () => {
  accounts.create.mockImplementation(async () =>
    Response.json({ success: true, data: { account: account({ id: 3, username: 'ann', role: 'member' }) } }));
  render(<UsersSettingsTab />);
  await screen.findByText('mei');
  fireEvent.click(screen.getByRole('button', { name: 'New user' }));
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'ann' } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'secret1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create' }));
  await screen.findByText('ann');
  assert.deepEqual(accounts.create.mock.calls, [[
    { username: 'ann', password: 'secret1', role: 'member', allowShell: false, allowBypass: false, projectPaths: [] },
  ]]);
});

test('members get only the settings that are theirs', async () => {
  const tabs: SettingsMainTab[] = ['agents', 'appearance', 'git', 'api', 'voice', 'tasks', 'browser', 'notifications', 'plugins', 'account', 'users', 'about'];
  const open = (access: AccountCapabilities) => tabs.filter((tab) => canOpenSettingsTab(tab, access));
  const plain = { isAdmin: false, allowShell: false, allowBypass: false };
  assert.deepEqual(open({ isAdmin: true, allowShell: true, allowBypass: true }), tabs);
  assert.deepEqual(open(plain), ['appearance', 'voice', 'tasks', 'notifications', 'account', 'about']);
  assert.ok(open({ ...plain, allowBypass: true }).includes('agents'));

  ACCESS.current = plain;
  render(<SettingsSidebar activeTab="account" onChange={() => undefined} />);
  await waitFor(() => assert.ok(within(screen.getByRole('navigation')).getByText('My account')));
  assert.equal(screen.queryByText('Users'), null);
  ACCESS.current = { isAdmin: true, allowShell: true, allowBypass: true };
});
