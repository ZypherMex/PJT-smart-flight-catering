import { loginCrew } from './crewAuth.js';

const modal = document.getElementById('passkeyModal');
const input = document.getElementById('passkeyInput');
const errorEl = document.getElementById('passkeyError');
const submitBtn = document.getElementById('passkeySubmit');

function openModal() {
  errorEl.hidden = true;
  input.value = '';
  modal.hidden = false;
  input.focus();
}

function closeModal() {
  modal.hidden = true;
}

async function trySubmit() {
  submitBtn.disabled = true;
  const result = await loginCrew(input.value);
  submitBtn.disabled = false;
  if (result.ok) {
    window.location.href = 'fleet.html';
    return;
  }
  errorEl.textContent = result.message;
  errorEl.hidden = false;
}

document.getElementById('customerCard').addEventListener('click', () => {
  // ?pick=1 tells order.js to show the seat picker regardless of what's
  // remembered on this device — a fresh start, not a resume.
  window.location.href = 'order.html?pick=1';
});

document.getElementById('crewCard').addEventListener('click', openModal);
document.getElementById('passkeyCancel').addEventListener('click', closeModal);
submitBtn.addEventListener('click', trySubmit);
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') trySubmit();
});

// "My Order" has no login of its own — ownership is the token order.js already
// stored alongside the remembered seat, so this just jumps straight there.
function readRememberedSeat() {
  try {
    return localStorage.getItem('meal.seat');
  } catch (err) {
    return null;
  }
}

document.getElementById('myOrderCard').addEventListener('click', () => {
  const seat = readRememberedSeat();
  if (seat) {
    window.location.href = `order.html?seat=${encodeURIComponent(seat)}`;
    return;
  }
  document.getElementById('myOrderNotice').hidden = false;
});
