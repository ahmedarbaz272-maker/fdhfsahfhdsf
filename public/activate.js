const activationForm = document.querySelector('#activation-form');
const activationFeedback = document.querySelector('#activation-feedback');
const passwordInput = document.querySelector('#new-password');
const confirmInput = document.querySelector('#confirm-password');
const params = new URLSearchParams(window.location.hash.slice(1));
const activationToken = params.get('token') || '';

// Remove the bearer token from the address bar and browser history as soon as it is read.
window.history.replaceState({}, document.title, window.location.pathname);

activationForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  activationFeedback.textContent = '';

  if (!/^[a-f0-9]{64}$/i.test(activationToken)) {
    activationFeedback.textContent = 'This invitation link is missing or invalid. Ask an administrator for a new link.';
    return;
  }
  if (passwordInput.value.length < 12) {
    activationFeedback.textContent = 'Use a password with at least 12 characters.';
    return;
  }
  if (passwordInput.value !== confirmInput.value) {
    activationFeedback.textContent = 'The passwords do not match.';
    return;
  }

  const submitButton = activationForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const csrfResponse = await fetch('api/csrf.php', { credentials: 'same-origin' });
    const csrfData = await csrfResponse.json();
    if (!csrfResponse.ok || !csrfData.csrfToken) throw new Error('Could not start a secure session.');

    const response = await fetch('api/activate.php', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfData.csrfToken },
      body: JSON.stringify({ token: activationToken, password: passwordInput.value }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'The password could not be set.');

    activationForm.reset();
    activationFeedback.textContent = `${data.message} Return to sign in.`;
    activationFeedback.classList.add('success');
  } catch (error) {
    activationFeedback.textContent = error.message || 'The password could not be set. Please try again.';
  } finally {
    submitButton.disabled = false;
  }
});
