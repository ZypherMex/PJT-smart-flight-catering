// One fixed port per test file, so suites never collide even if a test runner
// decides to run files in parallel.
module.exports = {
  entryAccess: 4101,
  passengerOrdering: 4102,
  healthSafety: 4103,
  crewDashboard: 4104,
  admin: 4105,
  reportsExport: 4106,
  aiSuggestions: 4107,
  aiSuggestionsOff: 4117, // a second server for the same file, with the AI env vars blanked out
  qrNetwork: 4108,
  platform: 4109,
  smoke: 4199,
};
