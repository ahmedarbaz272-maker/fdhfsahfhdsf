const form = document.querySelector('#login');
const feedback = document.querySelector('#feedback');
const signin = document.querySelector('#signin');
const workspace = document.querySelector('#workspace');
const workspaceRole = document.querySelector('#workspace-role');
const workspaceTitle = document.querySelector('#workspace-title');
const workspaceCopy = document.querySelector('#workspace-copy');
const accountEmail = document.querySelector('#account-email');
const logoutButton = document.querySelector('#logout');
const adminTools = document.querySelector('#admin-tools');
const adminFeedback = document.querySelector('#admin-feedback');
const linkResult = document.querySelector('#link-result');
const activationLink = document.querySelector('#activation-link');
const hrDashboardContainer = document.querySelector('#hr-dashboard-container');
let csrfToken = '';
let currentUser = null;
const expectedPortalRole = document.body.dataset.portalRole || '';
const ROLE_META = {
  admin: { label: 'ADMINISTRATOR ACCOUNT', title: 'Administrator portal', copy: 'Manage company HR operations and employee access. Sensitive records remain protected by server-side permissions.' },
  manager: { label: 'MANAGER ACCOUNT', title: 'Manager portal', copy: 'Review your manager workspace, personal HR information, team updates, and shared policies.' },
  supervisor: { label: 'SUPERVISOR ACCOUNT', title: 'Supervisor portal', copy: 'Use your supervisor workspace for personal HR information, team updates, and shared policies.' },
  engineer: { label: 'ENGINEER ACCOUNT', title: 'Engineer portal', copy: 'Use your engineer workspace for personal HR information, attendance, leave, and shared updates.' },
  associate: { label: 'ASSOCIATE ACCOUNT', title: 'Associate portal', copy: 'Use your associate workspace for personal HR information, attendance, leave, and shared updates.' },
  employee: { label: 'EMPLOYEE ACCOUNT', title: 'Employee portal', copy: 'View and manage your own HR information, plus company updates and shared policies.' },
};

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'The request could not be completed.');
  return data;
}

async function refreshCsrf() {
  const response = await fetch('api/csrf.php', { credentials: 'same-origin' });
  const data = await readJson(response);
  csrfToken = data.csrfToken;
  return csrfToken;
}

async function postJson(url, body) {
  if (!csrfToken) await refreshCsrf();
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(body),
  });
  const data = await readJson(response);
  if (data.csrfToken) csrfToken = data.csrfToken;
  return data;
}

async function postMultipart(url, formData) {
  if (!csrfToken) await refreshCsrf();
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'X-CSRF-Token': csrfToken },
    body: formData,
  });
  const data = await readJson(response);
  if (data.csrfToken) csrfToken = data.csrfToken;
  return data;
}

function showSignin(message = '') {
  currentUser = null;
  document.body.classList.remove('workspace-active');
  workspace.hidden = true;
  signin.hidden = false;
  feedback.textContent = message;
}

function redirectToRolePortal(role) {
  if (!expectedPortalRole || role === expectedPortalRole) return false;
  const destination = ROLE_META[role] ? role : (role === 'admin' ? 'admin' : 'employee');
  window.location.replace(`../${destination}/`);
  return true;
}

function greetingName(user) {
  const explicitName = user.displayName || user.display_name || user.name
    || [user.firstName || user.first_name, user.lastName || user.last_name].filter(Boolean).join(' ');
  if (typeof explicitName === 'string' && explicitName.trim()) return explicitName.trim();
  const emailName = String(user.email || '').split('@')[0]
    .replace(/[._-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
  return emailName || 'there';
}

function timeOfDayGreeting(user, date = new Date()) {
  const hour = date.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return `${greeting}, ${greetingName(user)}!`;
}

function showWorkspace(user) {
  currentUser = user;
  document.body.classList.add('workspace-active');
  signin.hidden = true;
  workspace.hidden = false;
  const isAdmin = user.role === 'admin';
  const meta = ROLE_META[user.role] || ROLE_META.employee;
  workspaceRole.textContent = meta.label;
  workspaceTitle.textContent = `${timeOfDayGreeting(user)} ${meta.title}`;
  accountEmail.textContent = user.email;
  workspaceCopy.textContent = meta.copy;
  adminTools.hidden = !isAdmin;
  logoutButton.focus();
  hrDashboardContainer.replaceChildren();
  if (window.HRDashboard?.mount) {
    Promise.resolve(window.HRDashboard.mount(hrDashboardContainer, user, csrfToken, postJson, postMultipart)).catch((error) => {
      const message = document.createElement('p');
      message.className = 'feedback';
      message.textContent = error.message || 'The HR dashboard could not be loaded.';
      hrDashboardContainer.append(message);
    });
  } else {
    const message = document.createElement('p');
    message.className = 'feedback';
    message.textContent = 'The HR dashboard module is unavailable. Refresh the page or contact an administrator.';
    hrDashboardContainer.append(message);
  }
  if (isAdmin) loadAccounts();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  feedback.textContent = '';
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const data = await postJson('api/login.php', {
      email: document.querySelector('#email').value.trim(),
      password: document.querySelector('#password').value,
      portalRole: expectedPortalRole || undefined,
    });
    csrfToken = data.csrfToken || csrfToken;
    form.reset();
    feedback.textContent = '';
    if (redirectToRolePortal(data.user.role)) return;
    showWorkspace(data.user);
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    submitButton.disabled = false;
  }
});

document.querySelector('#forgot').addEventListener('click', () => {
  feedback.textContent = 'Ask an administrator for a one-time password link. If you are the only administrator, use the server-side CLI link tool described in the setup guide.';
});

logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true;
  try {
    await postJson('api/logout.php', {});
    csrfToken = '';
    showSignin('You have been securely logged out.');
    await refreshCsrf();
    document.querySelector('#email').focus();
  } catch (error) {
    workspaceCopy.textContent = `${error.message} You are still signed in until logout succeeds.`;
  } finally {
    logoutButton.disabled = false;
  }
});

async function loadAccounts() {
  const body = document.querySelector('#accounts-body');
  body.replaceChildren();
  const loadingRow = document.createElement('tr');
  const loadingCell = document.createElement('td');
  loadingCell.colSpan = 4;
  loadingCell.textContent = 'Loading accounts…';
  loadingRow.append(loadingCell);
  body.append(loadingRow);

  try {
    const response = await fetch('api/admin/users.php', { credentials: 'same-origin' });
    const data = await readJson(response);
    body.replaceChildren();
    if (!data.users.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 4;
      cell.textContent = 'No accounts found.';
      row.append(cell);
      body.append(row);
      return;
    }

    data.users.forEach((user) => {
      const row = document.createElement('tr');
      for (const value of [user.email, user.is_primary_admin ? `${user.role} · Primary` : user.role, user.status]) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      }
      const actionCell = document.createElement('td');
      const actionButton = document.createElement('button');
      actionButton.type = 'button';
      actionButton.className = 'text-button';
      actionButton.textContent = user.status === 'disabled' ? 'Unavailable' : (user.status === 'pending' ? 'Activation link' : 'Reset link');
      actionButton.disabled = user.status === 'disabled';
      actionButton.addEventListener('click', () => issueLink(user.id));
      actionCell.append(actionButton);
      row.append(actionCell);
      body.append(row);
    });
  } catch (error) {
    body.replaceChildren();
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 4;
    cell.textContent = error.message;
    row.append(cell);
    body.append(row);
  }
}

async function issueLink(userId) {
  adminFeedback.textContent = '';
  linkResult.hidden = true;
  try {
    const data = await postJson('api/admin/users.php', { action: 'reset', userId });
    displayPrivateLink(data);
  } catch (error) {
    adminFeedback.textContent = error.message;
  }
}

document.querySelector('#invite-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  adminFeedback.textContent = '';
  linkResult.hidden = true;
  const button = event.currentTarget.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const email = document.querySelector('#invite-email').value.trim();
    const role = document.querySelector('#invite-role').value;
    const data = await postJson('api/admin/users.php', { action: 'invite', email, role });
    event.currentTarget.reset();
    displayPrivateLink(data);
    await loadAccounts();
  } catch (error) {
    adminFeedback.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

function displayPrivateLink(data) {
  adminFeedback.textContent = data.message;
  activationLink.value = new URL(data.activationPath, window.location.href).href;
  linkResult.hidden = false;
  activationLink.focus();
  activationLink.select();
}

document.querySelector('#copy-link').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(activationLink.value);
    adminFeedback.textContent = 'Private link copied. Send it only to the intended account holder.';
  } catch (_error) {
    activationLink.focus();
    activationLink.select();
    adminFeedback.textContent = 'Copy was unavailable; the link is selected so you can copy it manually.';
  }
});

document.querySelector('#refresh-accounts').addEventListener('click', loadAccounts);

(async () => {
  try {
    await refreshCsrf();
    const response = await fetch('api/me.php', { credentials: 'same-origin' });
    const data = await readJson(response);
    csrfToken = data.csrfToken || csrfToken;
    if (data.user && !redirectToRolePortal(data.user.role)) showWorkspace(data.user);
  } catch (_error) {
    showSignin('The portal could not connect to its authentication service. Check that the PHP files and database settings are deployed.');
  }
})();
