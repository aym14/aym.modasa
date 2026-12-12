#!/usr/bin/env node
/* Browser-level regression: a successful login must actually remove the login overlay.

   The centered-login CSS once set `#loginOverlay{display:flex!important}`.  `doLogin()` creates
   the session and sets `loginOverlay.style.display='none'`, but an author `!important` rule beats
   an inline non-important style, so the app opened behind a login screen that never went away —
   from the user's side, "logging in does nothing".  Static greps and inline-style assertions
   cannot see that; only the computed style can.  This probe boots the shipped page, signs in a
   local Admin, and checks what the browser would actually paint. */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const LocalResourceLoader = require('./local-resource-loader.cjs');

const dir = path.resolve(__dirname, '..', 'site');
const problems = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => {
  const text = String(e && e.message || '');
  if (/getContext|Could not load/.test(text)) return;
  problems.push('page threw: ' + text.slice(0, 160));
});

const dom = new JSDOM(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), {
  runScripts: 'dangerously',
  resources: LocalResourceLoader(dir),
  pretendToBeVisual: true,
  virtualConsole: vc,
  url: 'https://example.invalid/aym.modasa/index.html',
  beforeParse(window) {
    /* jsdom has no layout engine; these are the browser APIs the app touches during boot/login */
    window.matchMedia = window.matchMedia || function () {
      return { matches: false, media: '', addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } };
    };
    window.scrollTo = () => {};
    try {
      Object.defineProperty(window.HTMLElement.prototype, 'innerText', {
        get() { return this.textContent; },
        set(value) { this.textContent = value; },
        configurable: true,
      });
    } catch (_) {}
    if (!window.HTMLElement.prototype.scrollIntoView) window.HTMLElement.prototype.scrollIntoView = () => {};
  },
});

const MODULES = ['party-cloud.js', 'party-mobile-email-login.js', 'admin-account-recovery.js', 'push-notify.js', 'party-requests.js'];
setTimeout(() => {
  for (const name of MODULES) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) continue;
    try { dom.window.eval(fs.readFileSync(file, 'utf8')); }
    catch (e) { problems.push(name + ' threw: ' + String(e.message).slice(0, 140)); }
  }
}, 200);

setTimeout(() => {
  const w = dom.window;
  const d = w.document;
  try {
    const appBeforeLogin = d.getElementById('app');
    if (!appBeforeLogin || !appBeforeLogin.classList.contains('is-hidden') || appBeforeLogin.hasAttribute('style')) problems.push('the app must start hidden with the shared class, not an inline display style');
    const overlayBeforeLogin = d.getElementById('loginOverlay');
    if (!overlayBeforeLogin || overlayBeforeLogin.classList.contains('is-hidden') || overlayBeforeLogin.hasAttribute('style')) problems.push('the login overlay must be initially visible without inline visibility styles');
    const partyOtpNote = d.querySelector('.ns-party-otp-note');
    const partyModeAtStart=d.getElementById('loginFormBlock')?.dataset.role==='party';
    if (!partyOtpNote || partyOtpNote.classList.contains('is-hidden')===partyModeAtStart || partyOtpNote.hasAttribute('style')) problems.push('the Party OTP help note must follow the selected login mode by class');
    const visibleLoginControls=['loginUsernameGroup','loginPasswordGroup','loginRegisterPartyLink','loginCreatePartyLink','loginPartyHelpLink','loginSubmitBtn'];
    if (!partyModeAtStart) visibleLoginControls.push('loginForgotLink');
    for (const id of visibleLoginControls) {
      const control=d.getElementById(id);
      if (!control || control.classList.contains('is-hidden') || control.hasAttribute('style')) problems.push(id+' must be revealed without inline display styles');
    }
    const loginHtml=fs.readFileSync('site/index.html','utf8');
    const loginModeSource=loginHtml.slice(loginHtml.indexOf('LedgerFeatures.identity.setLoginFormMode = function'),loginHtml.indexOf('LedgerFeatures.identity.showAdminLoginForm = function'));
    if (loginModeSource.includes('.style.display')) problems.push('login mode switching must not use inline display styles');
    w.eval("users.push({id:'u-login-probe',username:'probe-admin',name:'Probe Admin',role:'admin',password:aymMakeHash('probe-pass-1234')})");
    d.getElementById('loginUsername').value = 'probe-admin';
    d.getElementById('loginPassword').value = 'probe-pass-1234';
    d.getElementById('loginSubmitBtn').click();
  } catch (e) {
    problems.push('could not drive the login form: ' + e.message);
  }

  setTimeout(() => {
    const overlay = d.getElementById('loginOverlay');
    const app = d.getElementById('app');
    let session = null;
    try { session = w.eval('typeof currentSession !== "undefined" ? currentSession : null'); } catch (_) {}
    if (!session || session.role !== 'admin') problems.push('the correct password did not create an Admin session');
    if (!overlay) problems.push('the page has no #loginOverlay');
    else if (w.getComputedStyle(overlay).display !== 'none') {
      problems.push('the login overlay is still painted after login (computed display: ' + w.getComputedStyle(overlay).display + ')');
    } else if (!overlay.classList.contains('is-hidden') || overlay.hasAttribute('style')) {
      problems.push('the login overlay did not switch to class-based hidden state');
    }
    if (!app) problems.push('the page has no #app');
    else {
      if (w.getComputedStyle(app).display === 'none') problems.push('the app is still hidden after login');
      if (app.classList.contains('is-hidden')) problems.push('the app hidden class was not removed after login');
      if (app.hasAttribute('style')) problems.push('the app still carries inline visibility styles');
    }

    /* The same cascade rule must leave the form/panel swaps working. */
    try {
      w.eval('showSignupForm()');
      const loginBlock = d.getElementById('loginFormBlock');
      const signupBlock = d.getElementById('signupFormBlock');
      if (w.getComputedStyle(loginBlock).display !== 'none') problems.push('the login form stayed painted on the signup screen');
      if (!loginBlock.classList.contains('is-hidden')) problems.push('the login form hidden class was not applied on signup');
      if (w.getComputedStyle(signupBlock).display === 'none') problems.push('the signup form did not appear');
      if (signupBlock.classList.contains('is-hidden')) problems.push('the signup hidden class remained after opening the form');
      w.eval('showLoginForm()');
      if (w.getComputedStyle(loginBlock).display === 'none') problems.push('the login form did not return from signup');
      if (loginBlock.classList.contains('is-hidden')) problems.push('the login hidden class remained after returning from signup');
      if (!signupBlock.classList.contains('is-hidden')) problems.push('the signup hidden class was not restored when leaving the form');
      w.eval('showForgotForm()');
      const forgotBlock = d.getElementById('forgotFormBlock');
      if (w.getComputedStyle(forgotBlock).display === 'none') problems.push('the forgot form did not appear');
      if (forgotBlock.classList.contains('is-hidden')) problems.push('the forgot hidden class remained after opening the form');
      if (!loginBlock.classList.contains('is-hidden')) problems.push('the login form was not hidden while forgot form is open');
      w.eval('showLoginForm()');
      if (!forgotBlock.classList.contains('is-hidden')) problems.push('the forgot hidden class was not restored when leaving the form');
      if (loginBlock.classList.contains('is-hidden')) problems.push('the login form did not return from forgot form');

    } catch (e) { problems.push('signup switch failed: ' + e.message); }

    if (problems.length) {
      for (const p of problems) process.stdout.write('  FAIL ' + p + '\n');
      process.exitCode = 1;
    } else {
      process.stdout.write('  PASS: login hides the overlay, opens the app, and the form panels still switch\n');
    }
    dom.window.close();
  }, 1800);
}, 1200);
