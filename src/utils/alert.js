/**
 * Global alert/confirm dialog utilities
 * Replaces native alert()/confirm() with styled modals in PWA mode
 */

let _alertShowFn = null;
let _confirmShowFn = null;

export function registerAlertShow(fn) {
  _alertShowFn = fn;
}

export function registerConfirmShow(fn) {
  _confirmShowFn = fn;
}

export function showAlert(message) {
  if (_alertShowFn) {
    return _alertShowFn(message);
  }
  alert(message);
}

export function showConfirm(message) {
  if (_confirmShowFn) {
    return _confirmShowFn(message);
  }
  return window.confirm(message);
}
