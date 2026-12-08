// The "Flight" tab — the one flight this system represents right now. Haul
// length used to be a passenger choice (one per order); it's an admin setting
// here instead, since two passengers on the same physical flight picking
// different flight lengths never made sense. Locking hides the ordering UI
// from passengers (an "available soon" card) until this is switched open.
import { adminApi } from './adminApi.js';
import { errorText, toast, HAUL_LABELS } from './adminUi.js';

const $ = (id) => document.getElementById(id);

let settings = { haulLength: 'shortHaul', menuLocked: false, mealServices: [] };

const mealBoxes = () => [...document.querySelectorAll('#mealServices input')];

function render() {
  document.querySelectorAll('#haulPicker [data-haul]').forEach((button) => {
    button.classList.toggle('ad-btn-primary', button.dataset.haul === settings.haulLength);
  });
  mealBoxes().forEach((box) => {
    box.checked = settings.mealServices.includes(box.value);
  });
  $('menuLockToggle').checked = !settings.menuLocked;
  $('menuLockLabel').textContent = settings.menuLocked ? 'Locked' : 'Open';
  $('flightStatusNote').textContent = settings.menuLocked
    ? 'Passengers see "In-Flight Menu Available Soon" and cannot place an order.'
    : `Passengers on this ${HAUL_LABELS[settings.haulLength].toLowerCase()} flight can see and order the menu right now.`;
}

async function update(body) {
  try {
    settings = await adminApi.updateFlightSettings(body);
    render(); // every open passenger page also updates live — this is just our own copy
    toast('Flight settings updated');
  } catch (err) {
    toast(errorText(err), 'error');
    render(); // snap the controls back to the real saved values after a failed change
  }
}

export async function initFlight() {
  $('haulPicker').addEventListener('click', (event) => {
    const button = event.target.closest('[data-haul]');
    if (button && button.dataset.haul !== settings.haulLength) update({ haulLength: button.dataset.haul });
  });

  $('mealServices').addEventListener('change', () => {
    update({ mealServices: mealBoxes().filter((box) => box.checked).map((box) => box.value) });
  });

  $('menuLockToggle').addEventListener('change', (event) => {
    update({ menuLocked: !event.target.checked });
  });

  try {
    settings = await adminApi.getFlightSettings();
    render();
  } catch (err) {
    toast(errorText(err), 'error');
  }
}
