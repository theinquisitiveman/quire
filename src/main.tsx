import { requestPersistentStorage } from './folders';

/**
 * Two entry points share this bundle: the app itself, and (in the Mac app) the print
 * window, which must hold nothing but the book so Paged.js lays out only its pages.
 */
if (location.hash === '#print') {
  import('./printWindow').then((m) => m.runPrintWindow());
} else {
  requestPersistentStorage();
  import('./appEntry');
}
