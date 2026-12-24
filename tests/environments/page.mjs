// T8/chromium, T8/firefox, T8/webkit: the check in a page. browser.mjs waits for the result.
/* global document, location */
import { check } from './check.mjs';

globalThis.environmentResult = check(location.origin).then(
  (steps) => ({ steps }),
  (error) => ({ error: String(error.stack ?? error) }),
);
document.body.append('started');
