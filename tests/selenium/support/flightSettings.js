// Flight length is an admin setting (the one flight this system represents
// right now), not a passenger choice — sets it through the real endpoint so
// the real menu:changed broadcast fires, same "go through the real admin
// action" pattern each test file otherwise duplicates locally (e.g.
// setMealAvailable in 02-passenger-ordering.test.js).
function setFlightHaul(driverRef, baseUrl, haulLength) {
  return driverRef.executeAsyncScript(
    (url, haul, done) => {
      fetch(`${url}/api/crew/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passkey: '123490' }) })
        .then((r) => r.json())
        .then(({ token }) =>
          fetch(`${url}/api/flight-settings`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ haulLength: haul }),
          })
        )
        .then(() => done())
        .catch((err) => done(String(err)));
    },
    baseUrl,
    haulLength
  );
}

function setMealServices(driverRef, baseUrl, mealServices) {
  return driverRef.executeAsyncScript(
    (url, meals, done) => {
      fetch(`${url}/api/crew/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passkey: '123490' }) })
        .then((r) => r.json())
        .then(({ token }) =>
          fetch(`${url}/api/flight-settings`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ mealServices: meals }),
          })
        )
        .then(() => done())
        .catch((err) => done(String(err)));
    },
    baseUrl,
    mealServices
  );
}

module.exports = { setFlightHaul, setMealServices };
