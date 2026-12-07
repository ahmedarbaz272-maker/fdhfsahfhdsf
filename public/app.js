const form = document.querySelector('#login');
const feedback = document.querySelector('#feedback');
const signin = document.querySelector('#signin');
const workspace = document.querySelector('#workspace');
const workspaceRole = document.querySelector('#workspace-role');
const workspaceTitle = document.querySelector('#workspace-title');
const workspaceCopy = document.querySelector('#workspace-copy');
const logoutButton = document.querySelector('#logout');

form.addEventListener('submit', (event) => {
  event.preventDefault();
  feedback.textContent = 'This visual demo does not authenticate or transmit sign-in details.';
});

document.querySelector('#forgot').addEventListener('click', () => {
  feedback.textContent = 'Password reset is not available in this visual demo.';
});

function openWorkspace(role) {
  const isAdmin = role === 'Admin';
  workspaceRole.textContent = `${role} demo workspace`;
  workspaceTitle.textContent = isAdmin ? 'Admin workspace' : 'Employee workspace';
  workspaceCopy.textContent = isAdmin
    ? 'You are viewing the administrator demo area. No administrative data or actions are connected in this visual demo.'
    : 'You are viewing the employee demo area. No personal records or documents are connected in this visual demo.';
  signin.hidden = true;
  workspace.hidden = false;
  logoutButton.focus();
}

function logout() {
  workspace.hidden = true;
  signin.hidden = false;
  form.reset();
  feedback.textContent = 'You have been logged out of the demo workspace.';
  document.querySelector('[data-role="Employee"]').focus();
}

document.querySelectorAll('[data-role]').forEach((button) => {
  button.addEventListener('click', () => openWorkspace(button.dataset.role));
});

logoutButton.addEventListener('click', logout);
