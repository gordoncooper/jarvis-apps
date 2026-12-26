// ui/trust.js: how a phone comes to trust the pages of a cluster that signs its own.
import { h } from './dom.js';

const IPHONE = /iP(hone|ad|od)/.test(navigator.userAgent), ANDROID = /Android/.test(navigator.userAgent);
/** For the phone in the hand, or for both where it isn't one of them. */
export const how = (iphone, android) => [!ANDROID && h('p', null, h('b', null, 'iPhone: '), iphone), !IPHONE && h('p', null, h('b', null, 'Android: '), android)];
export const trust = () => [
  h('p', null, 'Your cluster signs its own pages, and each phone has to accept that once. Send it ', h('code', null, 'ca.crt'), ' from your env’s folder, then:'),
  ...how('open it in Safari or Mail and allow the profile. In Settings, tap Profile Downloaded and install it. Then General, About, Certificate Trust Settings: turn it on there too.', 'Settings, Security, Encryption & credentials, Install a certificate, CA certificate, and pick the file. The names differ a little between makers.'),
  h('p', null, `Then open https://${location.host} again.`)];
