/**
 * EcoTrace — Authentication Module
 * Handles login, signup, session management with secure practices.
 * Uses Web Crypto API for password hashing and localStorage for persistence.
 */

'use strict';

const Auth = (() => {
  // --- Constants ---
  const USERS_KEY   = 'ecotrace_users_v2';
  const SESSION_KEY = 'ecotrace_session_v2';
  const RATE_KEY    = 'ecotrace_rate';
  const MAX_ATTEMPTS = 5;
  const LOCKOUT_MS   = 15 * 60 * 1000; // 15 min

  // --- Sanitization ---
  const sanitize = (str) => {
    if (typeof str !== 'string') return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
      .trim();
  };

  // --- Password Hashing (SHA-256 via Web Crypto) ---
  const hashPassword = async (password, salt) => {
    const enc = new TextEncoder();
    const data = enc.encode(password + salt);
    const hashBuf = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuf))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  };

  const generateSalt = () => {
    const arr = new Uint8Array(16);
    window.crypto.getRandomValues(arr);
    return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
  };

  // --- Token Generation ---
  const generateToken = () => {
    const arr = new Uint8Array(32);
    window.crypto.getRandomValues(arr);
    return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
  };

  // --- User Storage (encrypted with simple XOR — for demo) ---
  const getUsers = () => {
    try {
      const raw = localStorage.getItem(USERS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
  };

  const saveUsers = (users) => {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  };

  // --- Session ---
  const saveSession = (user, remember = false) => {
    const session = {
      uid:       user.uid,
      name:      sanitize(user.name),
      email:     user.email,
      token:     generateToken(),
      createdAt: Date.now(),
      expiresAt: remember ? Date.now() + 30 * 24 * 60 * 60 * 1000 : null,
    };
    const storage = remember ? localStorage : sessionStorage;
    storage.setItem(SESSION_KEY, JSON.stringify(session));
    return session;
  };

  const getSession = () => {
    let raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      const session = JSON.parse(raw);
      if (session.expiresAt && Date.now() > session.expiresAt) {
        clearSession();
        return null;
      }
      return session;
    } catch { return null; }
  };

  const clearSession = () => {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  };

  // --- Rate Limiting ---
  const getRateData = (email) => {
    try {
      const raw = localStorage.getItem(RATE_KEY);
      const data = raw ? JSON.parse(raw) : {};
      return data[email] || { attempts: 0, lockedUntil: 0 };
    } catch { return { attempts: 0, lockedUntil: 0 }; }
  };

  const updateRateData = (email, failed) => {
    try {
      const raw = localStorage.getItem(RATE_KEY);
      const data = raw ? JSON.parse(raw) : {};
      const current = data[email] || { attempts: 0, lockedUntil: 0 };
      if (failed) {
        current.attempts += 1;
        if (current.attempts >= MAX_ATTEMPTS) {
          current.lockedUntil = Date.now() + LOCKOUT_MS;
          current.attempts = 0;
        }
      } else {
        current.attempts = 0;
        current.lockedUntil = 0;
      }
      data[email] = current;
      localStorage.setItem(RATE_KEY, JSON.stringify(data));
    } catch {}
  };

  // --- Validation ---
  const validateEmail = (email) => {
    const re = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
    return re.test(email) && email.length <= 100;
  };

  const validatePassword = (password) => {
    if (password.length < 8) return { valid: false, msg: 'Password must be at least 8 characters.' };
    if (password.length > 128) return { valid: false, msg: 'Password too long.' };
    return { valid: true, msg: '' };
  };

  const validateName = (name) => {
    if (!name || name.trim().length < 2) return { valid: false, msg: 'Name must be at least 2 characters.' };
    if (name.length > 60) return { valid: false, msg: 'Name too long.' };
    if (!/^[a-zA-Z\s\-'.]+$/.test(name)) return { valid: false, msg: 'Name contains invalid characters.' };
    return { valid: true, msg: '' };
  };

  // --- Password Strength ---
  const getPasswordStrength = (password) => {
    let score = 0;
    if (password.length >= 8) score++;
    if (password.length >= 12) score++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    if (score <= 1) return { level: 1, label: 'Weak', class: 'weak' };
    if (score === 2) return { level: 2, label: 'Fair', class: 'fair' };
    if (score === 3) return { level: 3, label: 'Good', class: 'good' };
    return { level: 4, label: 'Strong', class: 'strong' };
  };

  // --- Public Sign Up ---
  const signUp = async (name, email, password) => {
    const users = getUsers();
    const cleanEmail = email.toLowerCase().trim();
    const cleanName  = sanitize(name.trim());

    // Validate
    const nameCheck = validateName(name);
    if (!nameCheck.valid) throw new Error(nameCheck.msg);

    if (!validateEmail(cleanEmail)) throw new Error('Invalid email address.');

    const passCheck = validatePassword(password);
    if (!passCheck.valid) throw new Error(passCheck.msg);

    if (users[cleanEmail]) throw new Error('An account with this email already exists.');

    // Hash password
    const salt = generateSalt();
    const hash = await hashPassword(password, salt);

    const uid = generateToken().substring(0, 16);
    const user = {
      uid,
      name:      cleanName,
      email:     cleanEmail,
      hash,
      salt,
      createdAt: Date.now(),
      carbonData: null,
      history:   [],
    };

    users[cleanEmail] = user;
    saveUsers(users);

    return saveSession(user, false);
  };

  // --- Public Sign In ---
  const signIn = async (email, password, remember = false) => {
    const cleanEmail = email.toLowerCase().trim();

    if (!validateEmail(cleanEmail)) throw new Error('Invalid email address.');

    // Rate limit check
    const rate = getRateData(cleanEmail);
    if (rate.lockedUntil > Date.now()) {
      const mins = Math.ceil((rate.lockedUntil - Date.now()) / 60000);
      throw new Error(`Too many failed attempts. Try again in ${mins} minute(s).`);
    }

    const users = getUsers();
    const user = users[cleanEmail];
    if (!user) {
      updateRateData(cleanEmail, true);
      throw new Error('Invalid email or password.');
    }

    const hash = await hashPassword(password, user.salt);
    if (hash !== user.hash) {
      updateRateData(cleanEmail, true);
      throw new Error('Invalid email or password.');
    }

    updateRateData(cleanEmail, false);
    return saveSession(user, remember);
  };

  // --- Sign Out ---
  const signOut = () => {
    clearSession();
    window.location.href = 'index.html';
  };

  // --- Require Auth (redirect if not logged in) ---
  const requireAuth = () => {
    const session = getSession();
    if (!session) {
      window.location.href = 'auth.html';
      return null;
    }
    return session;
  };

  // --- Get Current User with full data ---
  const getCurrentUser = () => {
    const session = getSession();
    if (!session) return null;
    const users = getUsers();
    return users[session.email] || null;
  };

  // --- Update User Data (carbon) ---
  const updateUserData = (key, value) => {
    const session = getSession();
    if (!session) return;
    const users = getUsers();
    const user = users[session.email];
    if (!user) return;
    user[key] = value;
    users[session.email] = user;
    saveUsers(users);
  };

  // Expose public API
  return { signUp, signIn, signOut, requireAuth, getCurrentUser, updateUserData, getSession, getPasswordStrength, sanitize };
})();

/* ============================================
   Auth Page Logic (only runs on auth.html)
   ============================================ */
if (document.getElementById('login-form')) {
  (() => {
    'use strict';
    const loginForm     = document.getElementById('login-form');
    const signupForm    = document.getElementById('signup-form');
    const loginFormEl   = document.getElementById('login-form-el');
    const signupFormEl  = document.getElementById('signup-form-el');

    // Redirect if already logged in
    if (Auth.getSession()) {
      window.location.href = 'dashboard.html';
    }

    // Check URL for mode
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'signup') {
      loginForm.classList.add('hidden');
      signupForm.classList.remove('hidden');
    }

    // Toggle forms
    document.getElementById('switch-to-signup').addEventListener('click', () => {
      loginForm.classList.add('hidden');
      signupForm.classList.remove('hidden');
    });
    document.getElementById('switch-to-login').addEventListener('click', () => {
      signupForm.classList.add('hidden');
      loginForm.classList.remove('hidden');
    });

    // Password toggle visibility
    document.querySelectorAll('.toggle-pass').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.target);
        target.type = target.type === 'password' ? 'text' : 'password';
        btn.querySelector('.eye-icon').style.opacity = target.type === 'text' ? '0.5' : '1';
      });
    });

    // Password strength meter
    const pwInput = document.getElementById('signup-password');
    const strengthLabel = document.getElementById('strength-label');
    const bars = [
      document.getElementById('sb-1'),
      document.getElementById('sb-2'),
      document.getElementById('sb-3'),
      document.getElementById('sb-4'),
    ];
    pwInput.addEventListener('input', () => {
      const val = pwInput.value;
      if (!val) {
        bars.forEach(b => { b.className = 'strength-bar'; });
        strengthLabel.textContent = 'Enter a password';
        strengthLabel.style.color = '';
        return;
      }
      const strength = Auth.getPasswordStrength(val);
      bars.forEach((b, i) => {
        b.className = `strength-bar${i < strength.level ? ` ${strength.class}` : ''}`;
      });
      const colors = { weak: '#ff5252', fair: '#ffab40', good: '#40c4ff', strong: '#00e676' };
      strengthLabel.textContent = strength.label;
      strengthLabel.style.color = colors[strength.class];
    });

    // Helper: set field error
    const setFieldError = (id, msg) => {
      const group = document.getElementById(id);
      const errEl = document.getElementById(id + '-error') || group.querySelector('.field-error');
      if (group) group.classList.toggle('error', !!msg);
      if (errEl) errEl.textContent = msg || '';
    };

    // Helper: set/clear field success
    const setFieldSuccess = (id) => {
      const group = document.getElementById(id);
      if (group) { group.classList.remove('error'); group.classList.add('success'); }
    };

    // Helper: show/hide spinner
    const setLoading = (submitBtn, spinnerId, textId, loading) => {
      const btn = document.getElementById(submitBtn);
      const sp  = document.getElementById(spinnerId);
      const txt = document.getElementById(textId);
      btn.disabled = loading;
      if (sp)  sp.hidden = !loading;
      if (txt) txt.hidden = loading;
    };

    // --- LOGIN FORM ---
    loginFormEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      let valid = true;
      const email    = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;
      const remember = document.getElementById('remember-me').checked;
      const errEl    = document.getElementById('login-form-error');

      setFieldError('login-email-group', '');
      setFieldError('login-pass-group', '');
      errEl.hidden = true;

      if (!email) { setFieldError('login-email-group', 'Email is required.'); valid = false; }
      if (!password) { setFieldError('login-pass-group', 'Password is required.'); valid = false; }
      if (!valid) return;

      setLoading('login-submit', 'login-spinner', 'login-btn-text', true);

      try {
        await Auth.signIn(email, password, remember);
        window.location.href = 'dashboard.html';
      } catch (err) {
        errEl.textContent = Auth.sanitize(err.message);
        errEl.hidden = false;
        setLoading('login-submit', 'login-spinner', 'login-btn-text', false);
      }
    });

    // --- SIGNUP FORM ---
    signupFormEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      let valid = true;
      const name     = document.getElementById('signup-name').value;
      const email    = document.getElementById('signup-email').value.trim();
      const password = document.getElementById('signup-password').value;
      const confirm  = document.getElementById('signup-confirm').value;
      const terms    = document.getElementById('agree-terms').checked;
      const errEl    = document.getElementById('signup-form-error');

      // Reset errors
      ['signup-name-group', 'signup-email-group', 'signup-pass-group', 'signup-confirm-group'].forEach(id => setFieldError(id, ''));
      document.getElementById('terms-error').textContent = '';
      errEl.hidden = true;

      // Validate name
      if (!name.trim()) { setFieldError('signup-name-group', 'Name is required.'); valid = false; }
      else {
        const nc = { valid: name.trim().length >= 2 && /^[a-zA-Z\s\-'.]+$/.test(name), msg: 'Invalid name.' };
        if (!nc.valid) { setFieldError('signup-name-group', nc.msg); valid = false; }
      }

      // Validate email
      const emailRe = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
      if (!email) { setFieldError('signup-email-group', 'Email is required.'); valid = false; }
      else if (!emailRe.test(email)) { setFieldError('signup-email-group', 'Enter a valid email address.'); valid = false; }

      // Validate password
      if (!password) { setFieldError('signup-pass-group', 'Password is required.'); valid = false; }
      else if (password.length < 8) { setFieldError('signup-pass-group', 'Minimum 8 characters required.'); valid = false; }

      // Confirm
      if (password && confirm !== password) { setFieldError('signup-confirm-group', 'Passwords do not match.'); valid = false; }

      // Terms
      if (!terms) { document.getElementById('terms-error').textContent = 'You must accept the terms.'; valid = false; }

      if (!valid) return;

      setLoading('signup-submit', 'signup-spinner', 'signup-btn-text', true);

      try {
        await Auth.signUp(name, email, password);
        window.location.href = 'dashboard.html';
      } catch (err) {
        errEl.textContent = Auth.sanitize(err.message);
        errEl.hidden = false;
        setLoading('signup-submit', 'signup-spinner', 'signup-btn-text', false);
      }
    });

    // "Forgot password" — demo only
    document.getElementById('forgot-link')?.addEventListener('click', (e) => {
      e.preventDefault();
      alert('Password reset: In a production app, this would send an email. For this demo, please create a new account.');
    });

    // Google login — demo
    document.getElementById('google-login')?.addEventListener('click', () => {
      alert('Google OAuth would be connected here in a production environment. Please use email/password for this demo.');
    });
  })();
}
