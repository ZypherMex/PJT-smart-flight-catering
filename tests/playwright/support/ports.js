// One fixed port per spec file. 42xx so this suite never collides with the
// Selenium suite (41xx) if both are run at the same time.
module.exports = {
  entryAccess: 4201,
  passengerOrdering: 4202,
  healthSafety: 4203,
  crewDashboard: 4204,
  admin: 4205,
  reportsExport: 4206,
  aiSuggestions: 4207,
  aiSuggestionsOff: 4217,
  qrNetwork: 4208,
  platform: 4209,
  orderRules: 4210,
  session: 4211,
};
