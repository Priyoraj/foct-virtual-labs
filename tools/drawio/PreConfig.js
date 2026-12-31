/* FoCT Virtual Labs: self-hosted, offline draw.io. Diagrams are saved to the student's own computer; nothing is sent to
   any cloud service. tools/setup.py puts this file where draw.io reads it, before its program. */
window.DRAWIO_PUBLIC_BUILD = true;
window.EXPORT_URL = null;
window.DRAWIO_BASE_URL = new URL('.', window.location.href).href.replace(/\/$/, '');
window.DRAWIO_VIEWER_URL = null;
window.DRAWIO_LIGHTBOX_URL = null;
window.DRAW_MATH_URL = 'math4/es5';
window.DRAWIO_CONFIG = null;
urlParams['sync'] = 'manual';
urlParams['offline'] = '1';
urlParams['stealth'] = '1';
urlParams['gapi'] = '0'; urlParams['db'] = '0'; urlParams['od'] = '0';
urlParams['gh'] = '0'; urlParams['gl'] = '0'; urlParams['tr'] = '0';
urlParams['pwa'] = '0';                        // no service worker: see service-worker.js
// draw.io starts when the page and its program are there. Now it also waits for PostConfig.js, which changes what it does
// at the start: before an exam's rules were in place, it could have opened a draft from before the exam.
const foctStart = checkAllLoaded;
checkAllLoaded = () => { if (window.foctReady) foctStart(); };
