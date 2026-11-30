// Builds a real Chrome instance via Selenium WebDriver. Driver resolution is
// left to Selenium Manager (built into selenium-webdriver 4.6+): it detects the
// installed Chrome version and fetches a matching chromedriver automatically,
// so this keeps working across Chrome's own auto-updates without a pinned
// chromedriver version going stale.
const { Builder } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const VIEWPORTS = {
  desktop: { width: 1280, height: 900 },
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1100 },
};

// HEADLESS=false lets a developer watch the browser while debugging a test.
async function buildDriver(viewport = 'desktop') {
  const { width, height } = VIEWPORTS[viewport];
  const options = new chrome.Options();
  if (process.env.HEADLESS !== 'false') {
    options.addArguments('--headless=new');
  }
  options.addArguments('--disable-gpu', '--no-sandbox', `--window-size=${width},${height}`);

  const driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();
  await driver.manage().window().setRect({ width, height, x: 0, y: 0 });
  return driver;
}

module.exports = { buildDriver, VIEWPORTS };
