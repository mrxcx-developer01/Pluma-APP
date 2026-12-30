$(function () {
  'use strict';

  var API = (window.PLUMA_API || '').replace(/\/$/, '');
  var SCHOOL = window.PLUMA_SCHOOL || 'demo-school';
  var DEMO = !API;
  var ADMIN_PASSWORD = 'PlumaAdmin2026!';
  var DEMO_SESSION_KEY = 'pluma.demo-user';

  var reg = false;
  var adminMode = false;
  var user = null;
  var lang = 'en';
  var refreshRequest = null;

  var DEFAULT_BG = '#F6F7F9';

  var VIEWS = ['home', 'inbox', 'classes', 'subjects', 'teach', 'quiz', 'cards', 'notes', 'team', 'plan', 'make', 'watch', 'settings', 'people', 'content', 'activity', 'progress', 'announcements'];
  var ALL_ROLES = ['student', 'teacher', 'parent', 'school_admin'];
  var STAFF_ROLES = ['teacher', 'school_admin'];
  var VIEW_ALIASES = { people: 'watch', content: 'teach', activity: 'watch', progress: 'classes', announcements: 'inbox' };
  var VIEW_ROLES = {
    home: ALL_ROLES,
    inbox: ['student', 'parent'],
    classes: ALL_ROLES,
    subjects: ALL_ROLES,
    teach: STAFF_ROLES,
    quiz: ['student', 'teacher'],
    cards: ['student'],
    notes: ['student', 'teacher'],
    team: ['student', 'teacher'],
    plan: ['student'],
    make: STAFF_ROLES,
    watch: ['school_admin'],
    settings: ALL_ROLES,
    people: ['school_admin'],
    content: STAFF_ROLES,
    activity: ['school_admin'],
    progress: ['parent', 'school_admin'],
    announcements: ['parent', 'school_admin']
  };

  var ROLE_LABEL = {
    school_admin: 'School administrator',
    teacher: 'Teacher',
    student: 'Student',
    parent: 'Parent'
  };

  var ROLE_SHORT = {
    school_admin: 'Admin',
    teacher: 'Teacher',
    student: 'Student',
    parent: 'Parent'
  };

  var ROLE_CODE = {
    school_admin: 'A',
    teacher: 'T',
    student: 'S',
    parent: 'P'
  };

  var NAV_ROLE = {
    school_admin: 'admin',
    teacher: 'teacher',
    student: 'student',
    parent: 'parent'
  };

  var AUTH_TEXT = {
    en: {
      signin: 'Sign in',
      registerTitle: 'Create your account',
      create: 'Create account',
      switchToRegister: 'New here? Create an account',
      switchToLogin: 'Already have an account? Sign in',
      adminTitle: 'Administrator sign in',
      adminSignin: 'Sign in as admin',
      adminOnly: 'Only the holder of the school administrator account can sign in here.',
      demoLogin: 'Demo mode: sign in as a student, teacher or parent with any email and password. Administrator access requires the school admin account. Nothing leaves this device.',
      demoRegister: 'Demo mode: create a student, teacher or parent account. Administrator accounts cannot be created here. Nothing leaves this device.',
      apiLogin: 'Use your school account. Contact your school administrator if you need access.',
      apiRegister: 'Create a student, teacher, or parent account. Administrator accounts are issued only by the school.',
      joinDemo: 'Your teacher gives you the code. Try SCI8.',
      joinApi: 'Enter the class code provided by your teacher.'
    },
    fil: {
      signin: 'Mag-sign in',
      registerTitle: 'Gumawa ng account',
      create: 'Gumawa ng account',
      switchToRegister: 'Bago ka ba? Gumawa ng account',
      switchToLogin: 'May account na? Mag-sign in',
      adminTitle: 'Admin sign in',
      adminSignin: 'Mag-sign in bilang admin',
      adminOnly: 'Ang may hawak lang ng admin account ng school ang pwedeng mag-sign in dito.',
      demoLogin: 'Demo mode: pwedeng mag-sign in bilang student, teacher o parent gamit ang kahit anong email at password. Para sa admin, kailangan ang admin account ng school. Walang lumalabas sa device na ito.',
      demoRegister: 'Demo mode: gumawa ng account bilang student, teacher o parent. Hindi pwedeng gumawa ng admin account dito. Walang lumalabas sa device na ito.',
      apiLogin: 'Gamitin ang account mo sa school. Kausapin ang admin ng school kung kailangan mo ng access.',
      apiRegister: 'Gumawa ng account bilang student, teacher, o parent. Ang admin account ay ibinibigay lang ng school.',
      joinDemo: 'Ibigay ng teacher ang code. Subukan ang SCI8.',
      joinApi: 'Ilagay ang class code na ibinigay ng teacher.'
    }
  };

  // Exact Filipino / English messages for sign-in validation and lockout notices.
  var MSG = {
    en: {
      invalidEmail: 'Enter a valid email address and your password.',
      enterName: 'Enter your full name.',
      shortDemoPw: 'Enter a password of at least 8 characters.',
      weakApiPw: 'Use at least 10 characters with upper-case, lower-case and a number.',
      notConfigured: 'Pluma is not configured for a school yet. Ask your school administrator.',
      noAdminSignup: 'Administrator accounts cannot be created here. Only the school administrator may use them.',
      reservedEmail: 'That email is reserved for the school administrator.',
      badCredentials: 'Email or password is incorrect.',
      serviceDown: 'Cannot reach the Pluma service. Please try again.',
      genericSignin: 'Could not sign in. Check your email and password.',
      genericRegister: 'Could not create the account. Check your details and try again.',
      adminOnlyDenied: 'This account is not authorized for administrator access.',
      adminHint: 'Administrator sign-in: use the school admin account. Other accounts cannot access admin features.',
      useAdminButton: 'Use the Admin button in the header to sign in as the school administrator.',
      rateTitle: 'Too many sign-in attempts. Access is temporarily locked.',
      rateStreak: 'Too many failed sign-in attempts. Access is temporarily locked.',
      tryAgainIn: 'Try again in {time}.',
      min: 'minute',
      mins: 'minutes',
      sec: 'second',
      secs: 'seconds',
      and: 'and'
    },
    fil: {
      invalidEmail: 'Ilagay ang tamang email at password.',
      enterName: 'Ilagay ang buong pangalan mo.',
      shortDemoPw: 'Gumamit ng password na hindi bababa sa 8 character.',
      weakApiPw: 'Gumamit ng hindi bababa sa 10 character na may malaking titik, maliit na titik at numero.',
      notConfigured: 'Wala pang naka-set na school ang Pluma. Tanungin ang admin ng school.',
      noAdminSignup: 'Hindi pwedeng gumawa ng admin account dito. Ang admin ng school lang ang pwedeng gumamit nito.',
      reservedEmail: 'Reserved ang email na ito para sa admin ng school.',
      badCredentials: 'Mali ang email o password.',
      serviceDown: 'Hindi ma-reach ang Pluma ngayon. Subukan ulit.',
      genericSignin: 'Hindi maka-sign in. I-check ang email at password.',
      genericRegister: 'Hindi magawa ang account. I-check ang mga detalye at subukan ulit.',
      adminOnlyDenied: 'Hindi allowed ang account na ito para sa admin access.',
      adminHint: 'Admin sign-in: gamitin ang admin account ng school. Hindi maka-access ng admin features ang ibang account.',
      useAdminButton: 'Gamitin ang Admin button sa taas para mag-sign in bilang admin ng school.',
      rateTitle: 'Sobrang daming attempt na mag-sign in. Naka-lock muna ang access.',
      rateStreak: 'Sobrang daming maling attempt na mag-sign in. Naka-lock muna ang access.',
      tryAgainIn: 'Subukan ulit pagkatapos ng {time}.',
      min: 'minuto',
      mins: 'minuto',
      sec: 'segundo',
      secs: 'segundo',
      and: 'at'
    }
  };

  function m(key) {
    return (MSG[lang] || MSG.en)[key] || MSG.en[key] || key;
  }

  function durationText(seconds) {
    var mins = Math.floor(seconds / 60);
    var secs = seconds % 60;
    var parts = [];
    if (mins > 0) parts.push(mins + ' ' + m(mins === 1 ? 'min' : 'mins'));
    if (secs > 0) parts.push(secs + ' ' + m(secs === 1 ? 'sec' : 'secs'));
    if (!parts.length) parts.push('1 ' + m('sec'));
    return parts.length > 1 ? parts.join(' ' + m('and') + ' ') : parts[0];
  }

  function ld(k, d) {
    try {
      var v = localStorage.getItem('pluma.' + k);
      return v === null ? d : JSON.parse(v);
    } catch (e) {
      return d;
    }
  }

  function sv(k, v) {
    try {
      localStorage.setItem('pluma.' + k, JSON.stringify(v));
    } catch (e) {}
  }

  // One-time cleanup of the old sample/demo data so every account starts empty.
  // Only data the user creates from now on is stored (in this browser for now;
  // a real deployment stores it in the school database instead).
  if (!ld('clean-v2', false)) {
    try {
      ['tasks', 'rates', 'saved', 'due', 'feed', 'users', 'log', 'customs', 'best'].forEach(function (k) {
        localStorage.removeItem('pluma.' + k);
      });
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf('pluma.seen.') === 0) localStorage.removeItem(k);
      });
    } catch (e) {}
    sv('clean-v2', true);
  }

  function cap(s) {
    s = String(s || '');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function roleLabel(role) {
    return ROLE_LABEL[role] || cap(role);
  }

  function roleShort(role) {
    return ROLE_SHORT[role] || cap(role);
  }

  function navRole(role) {
    return NAV_ROLE[role] || role;
  }

  function canView(view) {
    return !!user && !!VIEW_ROLES[view] && VIEW_ROLES[view].indexOf(user.role) > -1;
  }

  function normalizeUser(u) {
    if (!u || !u.name) return null;

    var r = String(u.role || '').toLowerCase();
    if (r === 'admin' || r === 'school administrator' || r === 'school_admin') r = 'school_admin';
    else if (r === 'teacher') r = 'teacher';
    else if (r === 'parent') r = 'parent';
    else r = 'student';

    return { name: u.name, role: r };
  }

  function call(method, path, data) {
    if (!API) return $.Deferred().reject({ status: 0 }).promise();

    var route = path;
    if (route === '/login') route = '/api/v1/auth/login';
    else if (route === '/register') route = '/api/v1/auth/register';
    else if (route === '/register/verify') route = '/api/v1/auth/register/verify';
    else if (route === '/register/resend') route = '/api/v1/auth/register/resend';
    else if (route === '/password/forgot') route = '/api/v1/auth/password/forgot';
    else if (route === '/password/reset') route = '/api/v1/auth/password/reset';
    else if (route === '/auth/google') route = '/api/v1/auth/google';
    else if (route === '/auth/google/complete') route = '/api/v1/auth/google/complete';
    else if (route === '/logout' || route === '/auth/logout') route = '/api/v1/auth/logout';
    else if (route === '/refresh' || route === '/auth/refresh') route = '/api/v1/auth/refresh';
    else if (route === '/join') route = '/api/v1/classes/join';
    else if (route === '/classes') route = '/api/v1/classes';
    else if (route === '/tasks') route = '/api/v1/tasks';
    else if (route === '/notes') route = '/api/v1/notes';
    else if (route === '/me') route = '/api/v1/me';
    else if (route === '/admin/users') route = '/api/v1/admin/users';
    else route = '/api/v1' + route;

    function send() {
      var token = sessionStorage.getItem('pluma.access-token');
      var headers = { 'X-Requested-With': 'pluma' };
      if (token) headers.Authorization = 'Bearer ' + token;

      return $.ajax({
        url: API + route,
        method: method,
        contentType: 'application/json',
        data: data ? JSON.stringify(data) : undefined,
        headers: headers
      });
    }

    function refresh() {
      var refreshToken = sessionStorage.getItem('pluma.refresh-token');
      if (!refreshToken) return $.Deferred().reject().promise();

      if (!refreshRequest) {
        refreshRequest = $.ajax({
          url: API + '/api/v1/auth/refresh',
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({ refreshToken: refreshToken })
        }).done(function (response) {
          sessionStorage.setItem('pluma.access-token', response.token);
          sessionStorage.setItem('pluma.refresh-token', response.refreshToken);
        }).fail(function () {
          sessionStorage.removeItem('pluma.access-token');
          sessionStorage.removeItem('pluma.refresh-token');
          user = null;
          render();
        }).always(function () {
          refreshRequest = null;
        });
      }

      return refreshRequest;
    }

    if (route.indexOf('/api/v1/auth/') === 0 && route !== '/api/v1/auth/logout') {
      return send();
    }

    if (!sessionStorage.getItem('pluma.access-token')) {
      if (!sessionStorage.getItem('pluma.refresh-token')) return send();
      return refresh().then(send, function (xhr) {
        return $.Deferred().reject(xhr).promise();
      });
    }

    var request = send();
    return request.then(null, function (xhr) {
      if (xhr.status !== 401) return $.Deferred().reject(xhr).promise();
      return refresh().then(send, function () {
        return $.Deferred().reject(xhr).promise();
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Language
  // ---------------------------------------------------------------------------

  var T = {
    en: {
      nTeam: 'Group project',
      nPlan: 'Study plan',
      nMake: 'Make a quiz',
      nSet: 'Settings',
      nHome: 'Home',
      nHub: 'My features',
      nInbox: 'Inbox',
      nTeach: 'Lessons and activities',
      nWatch: 'Monitoring',
      nCards: 'Flashcards',
      nClasses: 'Classes',
      nSubjects: 'Subjects',
      nQuiz: 'Quizzes',
      nNotes: 'Notes',
      subjTitle: 'Subjects by grade',
      subjLead: 'Choose a grade to see its subjects.',
      jhsTitle: 'Junior High School',
      shsTitle: 'Senior High School',
      gradeLabel: 'Grade',
      signin: 'Sign in',
      createAccount: 'Create an account',
      getStarted: 'Get started',
      explorePluma: 'Explore PLUMA',
      adminPrompt: 'School admin?',
      adminLink: 'Use admin sign-in',
      backHome: 'Back to home',
      authEyebrow: 'Your school workspace',
      authSub: 'Use your Pluma account to continue.',
      authFoot: "By continuing, you agree to Pluma's",
      authAnd: 'and',
      termsLink: 'Terms',
      privacyLink: 'Privacy Policy',
      fullName: 'Full name',
      email: 'Email',
      password: 'Password',
      forgotPw: 'Forgot password?',
      continueGoogle: 'Continue with Google',
      iamA: 'I am a',
      verifyCode: 'Verification code',
      verifyEmail: 'Verify email',
      resendCode: 'Resend code',
      resetPw: 'Reset password',
      resetMsg: "Enter your email and we'll send a 6-digit reset code.",
      sendCode: 'Send code',
      newPassword: 'New password',
      backToSignIn: 'Back to sign in',
      googleChoose: 'Choose your account type to finish Google sign-in.',
      continueBtn: 'Continue',
      out: 'Sign out',
      rStudent: 'Student',
      rStudentSub: 'Get lessons and activities',
      rTeacher: 'Teacher',
      rTeacherSub: 'Make lessons, give activities',
      rParent: 'Parent',
      rParentSub: 'Follow your child’s progress',
      h1: 'Education deserves a better workspace.',
      sub: 'PLUMA brings students, teachers, parents, and school administrators together in one accessible platform for classes, learning activities, and school coordination.'
    },
    fil: {
      nTeam: 'Group project',
      nPlan: 'Study plan',
      nMake: 'Gumawa ng quiz',
      nSet: 'Mga setting',
      nHome: 'Home',
      nHub: 'Mga feature ko',
      nInbox: 'Inbox',
      nTeach: 'Mga lesson at activity',
      nWatch: 'Monitoring',
      nCards: 'Mga flashcard',
      nClasses: 'Mga klase',
      nSubjects: 'Mga subject',
      nQuiz: 'Mga quiz',
      nNotes: 'Mga notes',
      subjTitle: 'Mga subject ayon sa grade',
      subjLead: 'Pumili ng grade para makita ang mga subject.',
      backHome: 'Bumalik sa home',
      authEyebrow: 'Workspace ng iyong paaralan',
      authSub: 'Gamitin ang iyong Pluma account para magpatuloy.',
      authFoot: 'Sa pagpapatuloy, sumasang-ayon ka sa',
      authAnd: 'at',
      termsLink: 'Mga Tuntunin',
      privacyLink: 'Patakaran sa Privacy',
      fullName: 'Buong pangalan',
      email: 'Email',
      password: 'Password',
      forgotPw: 'Nakalimutan ang password?',
      continueGoogle: 'Magpatuloy gamit ang Google',
      iamA: 'Ako ay',
      verifyCode: 'Verification code',
      verifyEmail: 'I-verify ang email',
      resendCode: 'Ipadala ulit ang code',
      resetPw: 'I-reset ang password',
      resetMsg: 'Ilagay ang email mo at magpapadala kami ng 6-digit reset code.',
      sendCode: 'Ipadala ang code',
      newPassword: 'Bagong password',
      backToSignIn: 'Bumalik sa sign in',
      googleChoose: 'Piliin ang uri ng account mo para matapos ang Google sign-in.',
      continueBtn: 'Magpatuloy',
      signin: 'Mag-sign in',
      createAccount: 'Gumawa ng account',
      jhsTitle: 'Junior High School',
      shsTitle: 'Senior High School',
      gradeLabel: 'Grade',
      signin: 'Mag-sign in',
      createAccount: 'Gumawa ng account',
      getStarted: 'Magsimula',
      explorePluma: 'Tingnan ang PLUMA',
      adminPrompt: 'Admin ng school?',
      adminLink: 'Gamitin ang admin sign-in',
      backHome: 'Bumalik sa home',
      authEyebrow: 'Workspace ng iyong school',
      authSub: 'Gamitin ang Pluma account mo para magpatuloy.',
      authFoot: 'Sa pagpapatuloy, sumasang-ayon ka sa',
      authAnd: 'at',
      termsLink: 'Terms',
      privacyLink: 'Privacy Policy',
      out: 'Mag-sign out',
      rStudent: 'Mag-aaral',
      rStudentSub: 'Kumuha ng mga aralin at gawain',
      rTeacher: 'Guro',
      rTeacherSub: 'Gumawa ng aralin at magbigay ng gawain',
      rParent: 'Magulang',
      rParentSub: 'Subaybayan ang pag-unlad ng iyong anak',
      h1: 'Mas magandang workspace para sa edukasyon.',
      sub: 'Pinagsasama ng PLUMA ang mga mag-aaral, guro, magulang, at admin ng paaralan sa isang accessible na platform para sa klase, gawain, at koordinasyon sa paaralan.'
    }
  };

  function refreshAuthText() {
    var a = AUTH_TEXT[lang] || AUTH_TEXT.en;

    $('#ltitle').text(adminMode ? a.adminTitle : (reg ? a.registerTitle : a.signin));
    $('#login button[type=submit]').text(adminMode ? a.adminSignin : (reg ? a.create : a.signin));
    $('#swmode').text(reg ? a.switchToLogin : a.switchToRegister).prop('hidden', adminMode);
    $('#authNotice').text('').prop('hidden', true);
    $('#jmsg').text(DEMO ? a.joinDemo : a.joinApi);

    $('#nm').attr('placeholder', lang === 'fil' ? 'Buong pangalan' : 'Full name');
    $('#em').attr('placeholder', lang === 'fil' ? 'Email address' : 'Email address');
    $('#pw').attr('placeholder', lang === 'fil' ? 'Password' : 'Password');
    $('#forgotBtn').prop('hidden', reg || adminMode || resetMode || !!pendingVerify);
    $('#googleBtn').prop('hidden', adminMode || !!pendingVerify || resetMode || !!pendingGoogleSignup);
  }

  function applyLang() {
    var t = T[lang] || T.en;
    $('[data-i]').each(function () {
      var key = $(this).data('i');
      if (t[key]) $(this).text(t[key]);
    });
    // auth screen labels/placeholders
    $('label[for="nm"]').text(t.fullName || 'Full name');
    $('label[for="em"]').text(t.email || 'Email');
    $('label[for="pw"]').text(t.password || 'Password');
    $('#forgotBtn').text(t.forgotPw || 'Forgot password?');
    $('#googleBtn').text(t.continueGoogle || 'Continue with Google');
    $('#rolebox .lbl').text(t.iamA || 'I am a');
    $('label[for="vcode"]').text(t.verifyCode || 'Verification code');
    $('#verifyBtn').text(t.verifyEmail || 'Verify email');
    $('#resendBtn').text(t.resendCode || 'Resend code');
    $('#sendResetBtn').text(t.sendCode || 'Send code');
    $('#doResetBtn').text(t.resetPw || 'Reset password');
    $('#resendResetBtn').text(t.resendCode || 'Resend code');
    $('#cancelResetBtn').text(t.backToSignIn || 'Back to sign in');
    $('label[for="rcode"]').text(t.verifyCode || 'Verification code');
    $('label[for="npw"]').text(t.newPassword || 'New password');
    $('#resetMsg').text(t.resetMsg || "Enter your email and we'll send a 6-digit reset code.");
    $('#googleRoleMsg').text(t.googleChoose || 'Choose your account type to finish Google sign-in.');
    $('#googleCompleteBtn').text(t.continueBtn || 'Continue');

    $('#lang').text(lang === 'en' ? 'Filipino' : 'English').attr('aria-pressed', lang === 'fil' ? 'true' : 'false').toggleClass('is-active', lang === 'fil');
    $('#len').attr('aria-pressed', lang === 'en' ? 'true' : 'false').toggleClass('is-active', lang === 'en');
    $('#lfil').attr('aria-pressed', lang === 'fil' ? 'true' : 'false').toggleClass('is-active', lang === 'fil');
    $('#liteTop').contents().filter(function(){ return this.nodeType===3; }).remove();
    // set text node for liteTop
    if ($('#liteTop').length) { $('#liteTop').text(lang === 'fil' ? 'Mababang data' : 'Low data mode'); }
    $('#adminBtn').text('Admin');
    var isDarkNow = ($('html').attr('data-theme')||'dark') === 'dark';
    $('#themeLabel, #themeLabelTop').text(isDarkNow ? (lang==='fil'?'Maliwanag na mode':'Light mode') : (lang==='fil'?'Madilim na mode':'Dark mode'));
    $('html').attr('lang', lang === 'en' ? 'en' : 'fil');
    var a = T[lang];
    $('.rc[data-role=student] b').text(a.rStudent);
    $('.rc[data-role=student] span').text(a.rStudentSub);
    $('.rc[data-role=teacher] b').text(a.rTeacher);
    $('.rc[data-role=teacher] span').text(a.rTeacherSub);
    $('.rc[data-role=parent] b').text(a.rParent);
    $('.rc[data-role=parent] span').text(a.rParentSub);
    $('#subjPubTitle').text(a.subjTitle);
    $('#subjPubLead').text(a.subjLead);
    renderSubjectsAll();
    refreshAuthText();
    paintLock();
  }

  $('#lang').on('click', function () {
    lang = lang === 'en' ? 'fil' : 'en';
    sv('lang', lang);
    applyLang();
  });
  $(document).on('click', '#len', function () { lang = 'en'; sv('lang', lang); applyLang(); });
  $(document).on('click', '#lfil', function () { lang = 'fil'; sv('lang', lang); applyLang(); });

  function applyLite(on) {
    $('body').toggleClass('lite', !!on);
    $('#lite, #liteTop').attr('aria-pressed', on ? 'true' : 'false').toggleClass('is-active', !!on);
    var link = document.getElementById('fontLink');
    if (link) link.media = on ? 'not all' : 'all';
  }

  $(document).on('click', '#lite, #liteTop', function () {
    var on = !$('body').hasClass('lite');
    applyLite(on);
    sv('lite', on);
  });

  // ---------------------------------------------------------------------------
  // Sign in / register
  // ---------------------------------------------------------------------------

  function selectRole(role) {
    if (['student', 'teacher', 'parent'].indexOf(role) < 0) role = 'student';
    $('#role').val(role);
    $('.rc').each(function () {
      $(this).attr('aria-pressed', $(this).data('role') === role ? 'true' : 'false');
    });
  }

  function roleVis() {
    // Only the school administrator credential can grant administrator access;
    // public registration and demo sign-in never offer the school_admin role.
    $('#rolebox').prop('hidden', adminMode || (!!API && !reg));
    $('.rc').each(function () {
      var role = $(this).data('role');
      $(this).prop('hidden', role === 'school_admin');
    });
    if ($('#role').val() === 'school_admin') selectRole('student');
    if (!$('.rc:not([hidden])[aria-pressed=true]').length) selectRole('student');
  }

  var pendingVerify = null;
  var resetMode = false;

  function showVerifyBox(show, message) {
    $('#verifyBox').prop('hidden', !show);
    $('#authSubmit').prop('hidden', show || resetMode);
    $('#swmode').prop('hidden', show || resetMode || adminMode);
    $('#forgotBtn').prop('hidden', show || resetMode || reg || adminMode);
    if (message) $('#lerr').text(message);
    if (!show) $('#vcode').val('');
  }

  function showResetBox(show, message, step) {
    resetMode = !!show;
    var s = step || 1;
    $('#resetBox').prop('hidden', !show);
    $('#authSubmit').prop('hidden', show);
    $('#swmode').prop('hidden', show || adminMode);
    $('#googleBtn').prop('hidden', show || adminMode || !!pendingVerify || !!pendingGoogleSignup);
    $('#googleRoleBox').prop('hidden', true);
    $('#em').prop('readonly', show && s === 2);
    $('#forgotBtn').prop('hidden', show || reg || adminMode);
    $('#namerow').prop('hidden', true);
    $('#rolebox').prop('hidden', true);
    $('#pw').closest('.field-password').prop('hidden', show);
    $('#resetStep2').prop('hidden', !(show && s === 2));
    $('#sendResetBtn').prop('hidden', !(show && s === 1));
    $('#doResetBtn').prop('hidden', !(show && s === 2));
    $('#resendResetBtn').prop('hidden', !(show && s === 2));
    var t = (window.T && T[lang]) || (typeof T !== 'undefined' ? T.en : {});
    $('#ltitle').text(show ? (t.resetPw || 'Reset password') : (adminMode ? (AUTH_TEXT[lang] || AUTH_TEXT.en).adminTitle : (reg ? (AUTH_TEXT[lang] || AUTH_TEXT.en).registerTitle : (AUTH_TEXT[lang] || AUTH_TEXT.en).signin)));
    if (message) $('#resetMsg').text(message);
    if (!show) { $('#rcode').val(''); $('#npw').val(''); $('#resetStep2').prop('hidden', true); }
  }

  function setAuthMode(mode) {
    reg = mode === 'register';
    if (reg) adminMode = false;
    pendingVerify = null;
    showResetBox(false);
    $('#googleRoleBox').prop('hidden', true);
    pendingGoogleSignup = null;
    $('#em').prop('readonly', false);
    $('#pw').closest('.field-password').prop('hidden', false);
    $('#namerow').prop('hidden', !reg);
    $('#nm').prop('required', reg);
    $('#pw').attr('autocomplete', reg ? 'new-password' : 'current-password');
    showVerifyBox(false);
    roleVis();
    refreshAuthText();
    $('#lerr').text('');
    $('#authNotice').text('').prop('hidden', true).css('color', '');
    paintLock();
  }

  // Escalating lockout: 1 min -> 2 -> 3 -> 4 -> 5 min when the user keeps trying.
  // Persisted in localStorage so a page refresh cannot reset the timer.
  var LOCK_KEY = 'pluma.auth-lock';
  var retryTimer = null;
  var failStreak = 0;
  var MAX_FAIL_STREAK = 5;
  var authBusy = false;

  function setAuthBusy(busy) {
    authBusy = busy;
    $('#login').attr('aria-busy', busy ? 'true' : 'false');
    paintLock();
  }

  function loadLock() {
    var s = ld(LOCK_KEY, null);
    return s && typeof s.until === 'number' && typeof s.level === 'number'
      ? { until: s.until, level: Math.max(0, Math.min(5, s.level)), reason: s.reason || 'rateTitle' }
      : { until: 0, level: 0, reason: 'rateTitle' };
  }

  function saveLock(s) {
    sv(LOCK_KEY, s);
  }

  function paintLock() {
    var s = loadLock();
    var left = Math.ceil((s.until - Date.now()) / 1000);
    if (left <= 0) {
      clearRetryNotice();
      $('#login button[type=submit]').prop('disabled', authBusy);
      return;
    }
    var text = m(s.reason) + ' ' + m('tryAgainIn').replace('{time}', durationText(left));
    $('#retryNotice').text(text).prop('hidden', false);
    $('#login button[type=submit]').prop('disabled', true);
  }

  function clearRetryNotice() {
    if (retryTimer) {
      window.clearInterval(retryTimer);
      retryTimer = null;
    }
    saveLock({ until: 0, level: 0, reason: 'rateTitle' });
    $('#retryNotice').prop('hidden', true).text('');
    $('#login button[type=submit]').prop('disabled', authBusy);
  }

  function applyCooldown(seconds, reasonKey, escalate) {
    var s = loadLock();
    var now = Date.now();
    if (escalate) {
      s.level = Math.min(5, s.level + 1);
      seconds = Math.max(seconds, 60 * s.level);
      s.until = now + seconds * 1000;
    } else {
      if (s.until <= now) s.level = 0;
      s.until = Math.max(s.until, now + seconds * 1000);
    }
    s.reason = reasonKey;
    saveLock(s);
    paintLock();
    if (retryTimer) window.clearInterval(retryTimer);
    retryTimer = window.setInterval(paintLock, 1000);
  }

  function rateLimitSeconds(x) {
    var ra = x.getResponseHeader && x.getResponseHeader('Retry-After');
    var n = parseInt(ra, 10);
    return isFinite(n) && n > 0 ? Math.min(n, 300) : 60;
  }

  $('.roles').on('click', '.rc', function () {
    $('#lerr').text('');
    selectRole($(this).data('role'));
  });

  $('#login input').on('input change', function () {
    $(this).removeAttr('aria-invalid');
    $('#lerr').text('');
  });

  $('#swmode').on('click', function () {
    setAuthMode(reg ? 'login' : 'register');
  });

  $('#pwToggle').on('click', function () {
    var $pw = $('#pw');
    var show = $pw.attr('type') === 'password';
    $pw.attr('type', show ? 'text' : 'password');
    $(this).attr('aria-pressed', show ? 'true' : 'false');
    $(this).attr('aria-label', show ? 'Hide password' : 'Show password');
    $(this).attr('title', show ? 'Hide password' : 'Show password');
    $(this).toggleClass('on', show);
    $(this).html(show
      ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.7a2 2 0 1 0 2.8 2.8"/><path d="M9.5 5.1A11.4 11.4 0 0 1 12 4.8c6.5 0 10 7.2 10 7.2a15.6 15.6 0 0 1-3.8 4.7M6.2 6.3C2.8 8.2 1 12 1 12s3.5 7.2 10 7.2c1.8 0 3.4-.5 4.8-1.1"/></svg>'
      : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.8"/></svg>');
  });

  $(document).on('click', '.settings-nav-btn', function () {
    var tab = $(this).data('settab');
    $('.settings-nav-btn').removeClass('on').attr('aria-pressed', 'false');
    $(this).addClass('on').attr('aria-pressed', 'true');
    $('.settings-panel').prop('hidden', true).filter('[data-setpanel="' + tab + '"]').prop('hidden', false);
  });

  function setPreviewTab(name) {
    $('.mac-tab[data-preview-tab]').removeClass('on').filter('[data-preview-tab="' + name + '"]').addClass('on');
    $('.preview-pane[data-preview-pane]').prop('hidden', true).filter('[data-preview-pane="' + name + '"]').prop('hidden', false);
    var sideMap = { workspace: 'Home', features: 'FeaturesTab', guide: 'GuideTab', classes: 'Classes', subjects: 'Subjects', quizzes: 'Quizzes', notes: 'Notes' };
    // For top tabs, don't force a wrong sidebar item; keep sidebar highlight in sync when appropriate.
    if (name === 'workspace') {
      $('.preview-nav-item').removeClass('on').filter(function () { return $(this).text().trim() === 'Home'; }).addClass('on');
    } else if (name === 'classes' || name === 'subjects' || name === 'quizzes' || name === 'notes') {
      var label = name.charAt(0).toUpperCase() + name.slice(1);
      $('.preview-nav-item').removeClass('on').filter(function () { return $(this).text().trim() === label; }).addClass('on');
    } else {
      $('.preview-nav-item').removeClass('on');
    }
  }

  function setPreviewSide(name) {
    var labelMap = { home: 'Home', classes: 'Classes', subjects: 'Subjects', quizzes: 'Quizzes', notes: 'Notes' };
    var label = labelMap[name] || 'Home';
    $('.preview-nav-item').removeClass('on').filter(function () { return $(this).text().trim() === label; }).addClass('on');
    $('.mac-tab[data-preview-tab]').removeClass('on');
    var pane = (name === 'home') ? 'workspace' : name;
    $('.preview-pane[data-preview-pane]').prop('hidden', true).filter('[data-preview-pane="' + pane + '"]').prop('hidden', false);
    // no top Workspace tab (Home represents workspace)
  }

  $(document).on('click', '.mac-tab[data-preview-tab]', function () {
    setPreviewTab($(this).data('preview-tab'));
  });
  $(document).on('click', '.preview-nav-item', function () {
    var t = $(this).text().trim().toLowerCase();
    if (t === 'home') setPreviewSide('home');
    else if (t === 'classes') setPreviewSide('classes');
    else if (t === 'subjects') setPreviewSide('subjects');
    else if (t === 'quizzes') setPreviewSide('quizzes');
    else if (t === 'notes') setPreviewSide('notes');
  });

  function runDemoCursor() {
    return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var $cursor = $('.demo-cursor');
    var $panel = $('.hero-panel');
    if (!$cursor.length || !$panel.length) return;

    var paused = false;
    var resumeTimer = null;
    var stepTimer = null;
    var pressTimer = null;
    var afterTimer = null;
    var i = 0;

    var order = [
      { type: 'tab', key: 'features' },
      { type: 'tab', key: 'guide' },
      { type: 'side', key: 'home' },
      { type: 'side', key: 'classes' },
      { type: 'side', key: 'subjects' },
      { type: 'side', key: 'quizzes' },
      { type: 'side', key: 'notes' }
    ];

    function clearTimers() {
      clearTimeout(stepTimer); stepTimer = null;
      clearTimeout(pressTimer); pressTimer = null;
      clearTimeout(afterTimer); afterTimer = null;
    }

    function panelRect() { return $panel[0].getBoundingClientRect(); }

    function targetFor(item) {
      if (item.type === 'tab') return $('.mac-tab[data-preview-tab="' + item.key + '"]');
      var label = item.key.charAt(0).toUpperCase() + item.key.slice(1);
      return $('.preview-nav-item').filter(function () { return $(this).text().trim() === label; }).first();
    }

    function moveCursorTo(x, y, animate) {
      $cursor.css({
        transition: animate ? 'left .75s ease, top .75s ease, transform .12s ease' : 'none',
        left: x + 'px',
        top: y + 'px'
      });
    }

    function homePos(animate) {
      var p = panelRect();
      // Place cursor at a neutral resting spot inside the preview.
      var x = Math.max(20, p.width * 0.62);
      var y = Math.max(20, p.height * 0.52);
      $cursor.css('transform', 'scale(1)');
      moveCursorTo(x, y, animate !== false);
    }

    function pauseDemo() {
      paused = true;
      clearTimeout(resumeTimer);
      clearTimers();
      $('.demo-hover').removeClass('demo-hover');
      $cursor.css('transform', 'scale(1)');
      homePos(true);
    }

    function scheduleNext(delay) {
      clearTimeout(stepTimer);
      stepTimer = setTimeout(runStep, delay);
    }

    function runStep() {
      if (paused || !$('#phome').is(':visible')) { scheduleNext(1200); return; }
      var item = order[i];
      i = (i + 1) % order.length;
      var $target = targetFor(item);
      if (!$target.length || !$target.is(':visible')) { homePos(true); scheduleNext(1200); return; }

      var p = panelRect();
      var t = $target[0].getBoundingClientRect();
      // Cursor SVG tip is near the top-left of the cursor element.
      var tipOffsetX = 4;
      var tipOffsetY = 3;
      var x = (t.left - p.left) + (t.width / 2) - tipOffsetX;
      var y = (t.top - p.top) + (t.height / 2) - tipOffsetY;

      $cursor.css('transform', 'scale(1)');
      moveCursorTo(x, y, true);

      clearTimeout(pressTimer);
      clearTimeout(afterTimer);

      // Wait until cursor arrives, then press, then activate.
      pressTimer = setTimeout(function () {
        if (paused || !$('#phome').is(':visible')) return;
        // Recalculate at press time in case layout changed during movement.
        var p2 = panelRect();
        var t2 = $target[0].getBoundingClientRect();
        var x2 = (t2.left - p2.left) + (t2.width / 2) - tipOffsetX;
        var y2 = (t2.top - p2.top) + (t2.height / 2) - tipOffsetY;
        moveCursorTo(x2, y2, false);
        $cursor.css('transform', 'scale(.78)');
        $target.addClass('demo-hover');

        afterTimer = setTimeout(function () {
          if (paused || !$('#phome').is(':visible')) { $target.removeClass('demo-hover'); $cursor.css('transform', 'scale(1)'); return; }
          // Activate only after arrival + press.
          $target[0].click();
          $cursor.css('transform', 'scale(1)');
          setTimeout(function () { $target.removeClass('demo-hover'); }, 180);
          homePos(true);
          scheduleNext(1700);
        }, 180);
      }, 800);
    }

    // Pause when the user's real mouse is over the preview window.
    $panel.on('mouseenter', function () {
      pauseDemo();
    });
    $panel.on('mouseleave', function () {
      clearTimeout(resumeTimer);
      clearTimers();
      $('.demo-hover').removeClass('demo-hover');
      $cursor.css('transform', 'scale(1)');
      homePos(true);
      resumeTimer = setTimeout(function () {
        paused = false;
        scheduleNext(600);
      }, 2500);
    });

    $(window).on('resize', function () {
      if (!paused) homePos(false);
    });

    $cursor.css({ animation: 'none', transform: 'scale(1)' });
    homePos(false);
    scheduleNext(1000);
  }
  runDemoCursor();

  (function () {
    var $area = $('.preview-main');
    if (!$area.length) return;
    var startX = 0;
    var dx = 0;
    var down = false;
    var tabs = ['workspace', 'features', 'guide', 'classes', 'subjects', 'quizzes', 'notes'];

    function currentTab() {
      var side = $('.preview-nav-item.on').text().trim().toLowerCase();
      if (side === 'home') return 'workspace';
      if (side) return side;
      return $('.mac-tab.on[data-preview-tab]').data('preview-tab') || 'workspace';
    }

    $area.on('pointerdown', function (e) {
      down = true;
      startX = e.clientX;
      dx = 0;
      $area.css('cursor', 'grabbing');
    });
    $(window).on('pointermove', function (e) {
      if (!down) return;
      dx = e.clientX - startX;
    });
    $(window).on('pointerup', function () {
      if (!down) return;
      down = false;
      $area.css('cursor', '');
      if (Math.abs(dx) < 40) return;
      var idx = tabs.indexOf(currentTab());
      if (idx < 0) idx = 0;
      if (dx < 0) idx = Math.min(tabs.length - 1, idx + 1);
      else idx = Math.max(0, idx - 1);
      var next = tabs[idx];
      if (next === 'workspace' || next === 'features' || next === 'guide') setPreviewTab(next);
      else setPreviewSide(next);
    });
  })();

  $('#goin').on('click', function () {
    adminMode = false;
    setAuthMode('login');
    location.hash = '#signin';
    route();
  });

  $('#heroSignin').on('click', function (e) {
    e.preventDefault();
    adminMode = false;
    setAuthMode('login');
    location.hash = '#signin';
    route();
  });

  $('#heroRegister').on('click', function (e) {
    e.preventDefault();
    location.hash = '#features';
    route();
  });

  $('#adminSignupLink').on('click', function (e) {
    e.preventDefault();
    openAdminSignIn();
  });

  $('#schoolSignup').on('click', function (e) {
    e.preventDefault();
    adminMode = false;
    setAuthMode('register');
    location.hash = '#register';
    route();
  });

  function finishSignedIn(r) {
    sessionStorage.setItem('pluma.access-token', r.token);
    if (r.refreshToken) sessionStorage.setItem('pluma.refresh-token', r.refreshToken);
    user = { name: r.user.name, role: r.user.role };
    setAuthBusy(false);
    $('#pw').val('');
    $('#vcode').val('');
    $('#lerr').text('');
    failStreak = 0;
    adminMode = false;
    pendingVerify = null;
    pendingGoogleSignup = null;
    $('#googleRoleBox').prop('hidden', true);
    showVerifyBox(false);
    clearRetryNotice();
    enter();
    location.hash = '#home';
    render();
    loadData();
  }

  function showVerifyPending(email, schoolSlug, message) {
    pendingVerify = { email: email, schoolSlug: schoolSlug };
    reg = false;
    adminMode = false;
    $('#namerow').prop('hidden', true);
    $('#nm').prop('required', false);
    $('#em').val(email).prop('readonly', true);
    $('#rolebox').prop('hidden', true);
    $('#pw').closest('.pw-wrap').prop('hidden', true);
    $('#pw').closest('.pw-wrap').prev('label[for="pw"]').prop('hidden', true);
    $('#forgotBtn').prop('hidden', true);
    $('#swmode').prop('hidden', true);
    $('#authSubmit').prop('hidden', true);
    $('#verifyBox').prop('hidden', false);
    $('#authNotice').text(message || 'We sent a 6-digit code to your email.').prop('hidden', false).css('color', 'var(--muted)');
    $('#ltitle').text(lang === 'fil' ? 'I-verify ang email' : 'Verify your email');
    $('#lerr').text('');
  }

  function doVerifyEmail(codeOverride) {
    if (!pendingVerify) return;
    var code = String(codeOverride || $('#vcode').val() || '').trim();
    if (!/^\d{6}$/.test(code)) {
      $('#lerr').text('Enter the 6-digit code from your email.');
      return;
    }
    setAuthBusy(true);
    call('POST', '/register/verify', {
      email: pendingVerify.email,
      schoolSlug: pendingVerify.schoolSlug,
      code: code
    }).done(function (r) {
      setAuthBusy(false);
      if (r && r.token && r.user) {
        finishSignedIn(r);
        return;
      }
      pendingVerify = null;
      setAuthMode('login');
      $('#authNotice').text('Email verified. You can now sign in.').prop('hidden', false).css('color', 'var(--muted)');
      $('#lerr').text('');
    }).fail(function (x) {
      setAuthBusy(false);
      var msg = (x.responseJSON && x.responseJSON.error) || 'Could not verify the code. Please try again.';
      $('#lerr').text(msg);
    });
  }

  $('#verifyBtn').on('click', function () { doVerifyEmail(); });
  $('#resendBtn').on('click', function () {
    if (!pendingVerify) return;
    setAuthBusy(true);
    call('POST', '/register/resend', { email: pendingVerify.email, schoolSlug: pendingVerify.schoolSlug })
      .done(function (r) {
        setAuthBusy(false);
        var msg = (r && r.message) || 'We sent a 6-digit code to your email.';
        $('#authNotice').text(msg).prop('hidden', false).css('color', 'var(--muted)');
        $('#lerr').text('');
      })
      .fail(function (x) {
        setAuthBusy(false);
        $('#lerr').text((x.responseJSON && x.responseJSON.error) || 'Could not resend the code.');
      });
  });

  $('#forgotBtn').on('click', function () {
    if (!SCHOOL) { $('#lerr').text(m('notConfigured')); return; }
    showVerifyBox(false);
    pendingVerify = null;
    adminMode = false;
    reg = false;
    setAuthMode('login');
    $('#em').prop('readonly', false);
    showResetBox(true, 'Enter your email and we’ll send a 6-digit reset code.', 1);
    $('#lerr').text('');
    $('#authNotice').prop('hidden', true).text('');
  });

  $('#cancelResetBtn').on('click', function () {
    showResetBox(false);
    setAuthMode('login');
    $('#lerr').text('');
    $('#authNotice').prop('hidden', true).text('');
  });

  $('#npwToggle').on('click', function () {
    var $pw = $('#npw');
    var show = $pw.attr('type') === 'password';
    $pw.attr('type', show ? 'text' : 'password');
    $(this).attr('aria-pressed', show ? 'true' : 'false');
    $(this).attr('aria-label', show ? 'Hide password' : 'Show password');
    $(this).attr('title', show ? 'Hide password' : 'Show password');
    $(this).toggleClass('on', show);
    $(this).html(show
      ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.7a2 2 0 1 0 2.8 2.8"/><path d="M9.5 5.1A11.4 11.4 0 0 1 12 4.8c6.5 0 10 7.2 10 7.2a15.6 15.6 0 0 1-3.8 4.7M6.2 6.3C2.8 8.2 1 12 1 12s3.5 7.2 10 7.2c1.8 0 3.4-.5 4.8-1.1"/></svg>'
      : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.8"/></svg>');
  });

  function sendResetCode(isResend) {
    var em = String($('#em').val() || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { $('#lerr').text(m('invalidEmail')); return; }
    if (!SCHOOL) { $('#lerr').text(m('notConfigured')); return; }
    setAuthBusy(true);
    call('POST', '/password/forgot', { email: em, schoolSlug: SCHOOL })
      .done(function (r) {
        setAuthBusy(false);
        var msg = 'Enter the code sent to your email.';
        $('#resetMsg').text(msg);
        $('#authNotice').text(isResend ? 'We sent a new code to your email.' : 'We sent a 6-digit code to your email.').prop('hidden', false).css('color', 'var(--muted)');
        showResetBox(true, msg, 2);
        $('#lerr').text('');
      })
      .fail(function (x) {
        setAuthBusy(false);
        $('#lerr').text((x.responseJSON && x.responseJSON.error) || 'Could not send the reset code.');
      });
  }

  $('#sendResetBtn').on('click', function () { sendResetCode(false); });
  $('#resendResetBtn').on('click', function () { sendResetCode(true); });

  $('#doResetBtn').on('click', function () {
    var em = String($('#em').val() || '').trim().toLowerCase();
    var code = String($('#rcode').val() || '').trim();
    var npw = $('#npw').val();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { $('#lerr').text(m('invalidEmail')); return; }
    if (!/^\d{6}$/.test(code)) { $('#lerr').text(lang === 'fil' ? 'Ilagay ang 6-digit na code.' : 'Enter the 6-digit code.'); return; }
    if (!(npw && npw.length >= 10 && /[A-Z]/.test(npw) && /[a-z]/.test(npw) && /\d/.test(npw))) {
      $('#lerr').text(m('weakApiPw')); return;
    }
    setAuthBusy(true);
    call('POST', '/password/reset', { email: em, schoolSlug: SCHOOL, code: code, newPassword: npw })
      .done(function (r) {
        setAuthBusy(false);
        showResetBox(false);
        setAuthMode('login');
        $('#pw').val('');
        $('#authNotice').text((r && r.message) || (lang === 'fil' ? 'Na-reset na ang password. Maaari ka nang mag-sign in.' : 'Password reset. You can now sign in.')).prop('hidden', false);
        $('#lerr').text('');
      })
      .fail(function (x) {
        setAuthBusy(false);
        $('#lerr').text((x.responseJSON && x.responseJSON.error) || (lang === 'fil' ? 'Hindi ma-reset ang password.' : 'Could not reset the password.'));
      });
  });

  var GOOGLE_CLIENT_ID = ($('meta[name="pluma-google-client-id"]').attr('content') || '').trim();
  var pendingGoogleSignup = null;

  function showGoogleRolePicker(show, message) {
    $('#googleRoleBox').prop('hidden', !show);
    if (message) $('#googleRoleMsg').text(message);
    if (!show) pendingGoogleSignup = null;
  }

  $(document).on('click', '.grole', function () {
    $('.grole').attr('aria-pressed', 'false');
    $(this).attr('aria-pressed', 'true');
    $('#grole').val($(this).data('grole') || 'student');
  });

  function handleGoogleCredential(response) {
    if (!response || !response.credential) {
      $('#lerr').text('Google sign-in could not be completed.');
      return;
    }
    if (!SCHOOL) { $('#lerr').text(m('notConfigured')); return; }
    setAuthBusy(true);
    call('POST', '/auth/google', { credential: response.credential, schoolSlug: SCHOOL })
      .done(function (r) {
        setAuthBusy(false);
        if (r && r.token && r.user) { finishSignedIn(r); return; }
        if (r && r.needsRole && r.googleSignupToken) {
          pendingGoogleSignup = { token: r.googleSignupToken, email: r.email || '', name: r.name || '' };
          $('#em').val(pendingGoogleSignup.email);
          $('#authNotice').text('Signed in with Google as ' + (pendingGoogleSignup.email || 'your account') + '. Choose your account type to continue.').prop('hidden', false).css('color', 'var(--muted)');
          showGoogleRolePicker(true);
          $('#lerr').text('');
          return;
        }
        $('#lerr').text('Google sign-in could not be completed.');
      })
      .fail(function (x) {
        setAuthBusy(false);
        $('#lerr').text((x.responseJSON && x.responseJSON.error) || 'Google sign-in could not be completed.');
      });
  }

  $('#googleBtn').on('click', function () {
    if (!GOOGLE_CLIENT_ID) {
      $('#lerr').text('Google sign-in is not configured yet. Add your Google Client ID.');
      return;
    }
    if (!window.google || !google.accounts || !google.accounts.id) {
      $('#lerr').text('Google sign-in is still loading. Please try again.');
      return;
    }
    $('#lerr').text('');
    google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: handleGoogleCredential,
      ux_mode: 'popup',
      context: 'signin'
    });
    google.accounts.id.prompt();
  });

  $('#googleCompleteBtn').on('click', function () {
    if (!pendingGoogleSignup || !pendingGoogleSignup.token) {
      $('#lerr').text('Google sign-in expired. Please try again.');
      return;
    }
    var role = $('#grole').val() || 'student';
    if (['student','teacher','parent'].indexOf(role) === -1) {
      $('#lerr').text('Choose a valid account type.');
      return;
    }
    setAuthBusy(true);
    call('POST', '/auth/google/complete', { googleSignupToken: pendingGoogleSignup.token, schoolSlug: SCHOOL, role: role })
      .done(function (r) {
        setAuthBusy(false);
        if (r && r.token && r.user) { finishSignedIn(r); return; }
        $('#lerr').text('Could not complete Google sign-up.');
      })
      .fail(function (x) {
        setAuthBusy(false);
        $('#lerr').text((x.responseJSON && x.responseJSON.error) || 'Could not complete Google sign-up.');
      });
  });


  function handleVerifyEmailLink() {
    var raw = location.hash || '';
    if (raw.indexOf('#verify-email') !== 0) return false;
    var q = raw.split('?')[1] || '';
    var params = new URLSearchParams(q);
    var email = String(params.get('email') || '').trim().toLowerCase();
    var school = String(params.get('school') || '').trim().toLowerCase();
    var code = String(params.get('code') || '').trim();
    if (!email || !school || !code) return false;
    $('#phome, #pg, #pf, #pb, #ps, #pauth').prop('hidden', true);
    $('#pauth').prop('hidden', false);
    adminMode = false;
    setAuthMode('login');
    $('#em').val(email);
    showVerifyPending(email, school, lang === 'fil' ? 'Kinukumpirma ang email mo...' : 'Confirming your email...');
    $('#vcode').val(code);
    doVerifyEmail(code);
    return true;
  }

  $('#login').on('submit', function (e) {
    e.preventDefault();
    if (authBusy) return;

    if (pendingVerify) {
      doVerifyEmail();
      return;
    }
    if (resetMode) {
      return;
    }

    var em = String($('#em').val()).trim();
    $('#em').val(em);
    var pw = $('#pw').val();
    var nm = String($('#nm').val()).trim();
    var role = $('#role').val();
    // Still trying during an active lockout? Escalate by one step up to 5 minutes.
    var lock = loadLock();
    if (lock.until > Date.now()) {
      applyCooldown(0, lock.reason, true);
      return;
    }

    $('#login input').removeAttr('aria-invalid');
    if (!$('#em')[0].checkValidity() || !pw) {
      $('#lerr').text(m('invalidEmail'));
      if (!$('#em')[0].checkValidity()) $('#em').attr('aria-invalid', 'true').trigger('focus');
      else $('#pw').attr('aria-invalid', 'true').trigger('focus');
      return;
    }

    if (role === 'school_admin' && (reg || DEMO)) {
      $('#lerr').text(m('noAdminSignup'));
      return;
    }

    if (reg && !nm) {
      $('#lerr').text(m('enterName'));
      $('#nm').attr('aria-invalid', 'true').trigger('focus');
      return;
    }

    if (reg && DEMO && pw.length < 8) {
      $('#lerr').text(m('shortDemoPw'));
      $('#pw').attr('aria-invalid', 'true').trigger('focus');
      return;
    }

    if (reg && !DEMO && !(pw.length >= 10 && /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /\d/.test(pw))) {
      $('#lerr').text(m('weakApiPw'));
      $('#pw').attr('aria-invalid', 'true').trigger('focus');
      return;
    }

    if (DEMO) {
      if (adminMode) {
        if (pw !== ADMIN_PASSWORD) {
          $('#lerr').text(m('badCredentials'));
          failStreak += 1;
          if (failStreak >= MAX_FAIL_STREAK) applyCooldown(60, 'rateStreak', true);
          return;
        }
        user = { name: 'School Admin', role: 'school_admin' };
      } else {
        var name = reg && nm ? nm : em.split('@')[0].replace(/[._-]/g, ' ');
        name = cap(name);
        user = { name: name, role: role };
      }
      $('#pw').val('');
      $('#lerr').text('');
      failStreak = 0;
      adminMode = false;
      clearRetryNotice();
      try {
        sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(user));
      } catch (e) {
        user = null;
        $('#lerr').text(lang === 'fil'
          ? 'Hindi ma-save ng browser ang sign-in para sa tab na ito. Tingnan ang storage settings at subukan ulit.'
          : 'This browser could not save your sign-in for this tab. Check its storage settings and try again.');
        return;
      }
      enter();
      location.hash = '#home';
      render();
      loadData();
      return;
    }

    if (!SCHOOL) {
      $('#lerr').text(m('notConfigured'));
      return;
    }

    // The admin-only API route rejects every non-school_admin account (403).
    var schoolSlug = SCHOOL;
    var path = reg ? '/register'
      : (adminMode ? '/auth/admin/login' : '/login');
    var body = reg
      ? { name: nm, email: em, password: pw, schoolSlug: schoolSlug, role: role }
      : { email: em, password: pw, schoolSlug: schoolSlug };

    setAuthBusy(true);
    call('POST', path, body)
      .done(function (r) {
        if (r && r.verificationRequired) {
          setAuthBusy(false);
          $('#pw').val('');
          var msg = (r && r.message) || 'We sent a 6-digit code to your email.';
          showVerifyPending(em, schoolSlug, msg);
          return;
        }
        if (r && r.token && r.user) {
          finishSignedIn(r);
          return;
        }
        setAuthBusy(false);
        $('#lerr').text(reg ? m('genericRegister') : m('genericSignin'));
      })
      .fail(function (x) {
        setAuthBusy(false);
        var msg = x.responseJSON && x.responseJSON.error;
        if (!msg) {
          if (x.status === 429) msg = m('rateTitle');
          else if (x.status === 0) msg = m('serviceDown');
          else if (x.status === 403 && adminMode) msg = m('adminOnlyDenied');
          else if (x.status === 401) msg = m('badCredentials');
          else if (x.status === 409) msg = lang === 'fil' ? 'Ginagamit na ang email na ito o hindi magawa ang account gamit ang mga detalye.' : 'That email is already in use, or the account could not be created with these details.';
          else msg = reg ? m('genericRegister') : m('genericSignin');
        }
        $('#lerr').text(msg);

        var limited = x.status === 429 || /too many|rate limit|many failed attempts/i.test(msg || '');
        if (limited) {
          failStreak = MAX_FAIL_STREAK;
          applyCooldown(rateLimitSeconds(x), 'rateTitle', true);
          return;
        }

        if (x.status === 401 || x.status === 403 || x.status === 0) {
          failStreak += 1;
          if (failStreak >= MAX_FAIL_STREAK) {
            applyCooldown(60, 'rateStreak', true);
          }
        }
      });
  });

  $('#out').on('click', function () {
    var logoutRequest = !DEMO && user && sessionStorage.getItem('pluma.access-token')
      ? call('POST', '/logout')
      : null;

    user = null;
    adminMode = false;
    sessionStorage.removeItem('pluma.access-token');
    sessionStorage.removeItem('pluma.refresh-token');
    sessionStorage.removeItem(DEMO_SESSION_KEY);
    failStreak = 0;
    $('#lerr').text('');
    paintLock();
    render();

    if (logoutRequest) {
      logoutRequest.fail(function () {
        if (!user) {
          $('#lerr').text('This tab is signed out, but the service could not confirm that the server session was ended.');
        }
      });
    }
  });

  // sign out handled by profile menu (#out)

  // Mobile app shell: grouped "More" sheet and desktop developer preview
  function closeMore() {
    $('#mmore, #mmoreBack').prop('hidden', true);
    $('#mmoreBtn').attr('aria-expanded', 'false');
    $('body').removeClass('mmore-open');
  }

  $('#mmoreBtn').on('click', function () {
    var open = $('#mmore').prop('hidden');
    $('#mmore, #mmoreBack').prop('hidden', !open);
    $('#mmoreBtn').attr('aria-expanded', open ? 'true' : 'false');
    $('body').toggleClass('mmore-open', open);
  });

  $('#mmoreClose, #mmoreBack').on('click', closeMore);
  $('#mmore').on('click', 'a', closeMore);

  $(document).on('keydown', function (e) {
    if (e.key === 'Escape') {
      closeMore();
      $('#profilePop').prop('hidden', true);
      $('#profileBtn').attr('aria-expanded', 'false');
      $('#notifPop').prop('hidden', true);
      $('#notifBtn').attr('aria-expanded', 'false');
    }
  });

  $('#mobilePreview').on('click', function () {
    var on = $('body').toggleClass('mpreview').hasClass('mpreview');
    $(this).attr('aria-pressed', on ? 'true' : 'false');
    $('#previewBar').prop('hidden', !on);
    closeMore();
  });

  $('#previewClose').on('click', function () {
    $('body').removeClass('mpreview');
    $('#mobilePreview').attr('aria-pressed', 'false');
    $('#previewBar').prop('hidden', true);
    closeMore();
  });

  function openAdminSignIn() {
    adminMode = true;
    setAuthMode('login');
    $('#em, #pw, #nm, #vcode, #rcode, #npw').val('');
    $('#lerr').text('');
    $('#authNotice').text('').prop('hidden', true);
    location.hash = '#admin';
    route();
  }

  $('#adminBtn').on('click', function () {
    // Already a verified admin: open the admin panel.
    if (user && user.role === 'school_admin') {
      location.hash = '#watch';
      route();
      return;
    }
    // The ordinary Sign in form does not accept the administrator account.
    openAdminSignIn();
  });

  // ---------------------------------------------------------------------------
  // Local activity log, demo inbox, monitoring
  // ---------------------------------------------------------------------------

  function ago(t) {
    var s = (Date.now() - t) / 1000;
    return s < 60 ? 'just now'
      : s < 3600 ? Math.floor(s / 60) + ' min ago'
      : s < 86400 ? Math.floor(s / 3600) + ' h ago'
      : new Date(t).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
  }

  function fmt(d) {
    return d ? new Date(d + 'T00:00:00').toLocaleDateString('en-PH', {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    }) : '';
  }

  function anim($e, to, suf) {
    var from = +$e.data('v') || 0;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var t0 = null;
    suf = suf || '';
    $e.data('v', to);

    if (reduce || from === to) {
      $e.text(to + suf);
      return;
    }

    window.requestAnimationFrame(function step(t) {
      if (t0 === null) t0 = t;
      var p = Math.min((t - t0) / 600, 1);
      $e.text(Math.round(from + (to - from) * p) + suf);
      if (p < 1) window.requestAnimationFrame(step);
    });
  }

  function logEv(k, what) {
    var l = ld('log', []);
    l.unshift({
      k: k,
      who: user ? user.name : '',
      role: user ? roleShort(user.role) : '',
      what: what,
      at: Date.now()
    });
    sv('log', l.slice(0, 60));

    if (user && user.role === 'school_admin' && $('#v-watch').is(':visible')) watch();
  }

  function enter() {
    if (!user) return;

    var shortRole = roleShort(user.role);
    var u = $.grep(ld('users', []), function (x) {
      return x.name !== user.name || x.role !== shortRole;
    });

    u.unshift({ name: user.name, role: shortRole, at: Date.now() });
    sv('users', u.slice(0, 50));
    logEv('in', 'signed in');
  }

  function seenKey() {
    return 'seen.' + (user ? user.name : 'guest');
  }

  function badge() {
    if (!user) return;

    var seen = ld(seenKey(), []);
    var n = $.grep(ld('feed', []), function (x) {
      return seen.indexOf(x.id) < 0;
    }).length;

    var showBadge = n > 0 && user.role !== 'teacher';
    $('#bdg, #mbdg, [data-badge-mirror]').text(n).prop('hidden', !showBadge);
    $('#notifDot').prop('hidden', !showBadge);
    homeStats();
  }

  function inbox() {
    if (!user) return;

    var feed = ld('feed', []);
    var seen = ld(seenKey(), []);
    var done = ld('done.' + user.name, []);
    var ro = user.role !== 'student';
    var $b = $('#inbox').empty();

    $('#inone').prop('hidden', feed.length > 0);

    $.each(feed, function (i, x) {
      var isNew = seen.indexOf(x.id) < 0;
      var $h = $('<div class="mh">')
        .append($('<span class="tagc">').text(x.k === 'lesson' ? 'Lesson' : 'Activity'));

      if (isNew) $h.append($('<span class="newt">').text('New'));

      $h.append($('<span class="muted">').text(x.cls + ' \u00b7 ' + x.from + ' \u00b7 ' + ago(x.at)));

      var $m = $('<article class="msg">')
        .css('animation-delay', i * 50 + 'ms')
        .toggleClass('new', isNew)
        .append($h, $('<h3>').text(x.title), $('<p>').text(x.body));

      if (x.k === 'activity') {
        var $c = $('<input type="checkbox">')
          .prop('checked', done.indexOf(x.id) > -1)
          .prop('disabled', ro)
          .data('id', x.id)
          .data('title', x.title);

        $m.append(
          $('<div class="mf">').append(
            $('<span class="due-text">').text('Due ' + fmt(x.due)),
            $('<label class="chk2">').append($c, document.createTextNode(' Done'))
          )
        );
      }

      $b.append($m);
    });

    sv(seenKey(), $.map(feed, function (x) { return x.id; }));
    badge();
  }

  $('#inbox').on('change', 'input', function () {
    if (!user) return;

    var id = $(this).data('id');
    var k = 'done.' + user.name;
    var a = ld(k, []);
    var i = a.indexOf(id);

    if (this.checked && i < 0) a.push(id);
    if (!this.checked && i > -1) a.splice(i, 1);

    sv(k, a);
    logEv('task', (this.checked ? 'finished' : 'reopened') + ' the activity "' + $(this).data('title') + '"');
  });

  // ---------------------------------------------------------------------------
  // Home, quiz, classes and due tasks
  // ---------------------------------------------------------------------------

  function homeCards() {
    if (!user) return;

    var RC = {
      Student: [
        ['Inbox', 'See lessons and activities from your teachers.', '#inbox'],
        ['Classes', 'Check your tasks and progress.', '#classes'],
        ['Quick quiz', 'Practice with a timer.', '#quiz']
      ],
      Teacher: [
        ['Send a lesson', 'Write a lesson for a class.', '#teach'],
        ['Give an activity', 'Set a task with a due date.', '#teach'],
        ['Make a quiz', 'Share a class code with students.', '#make']
      ],
      Parent: [
        ['Your child’s progress', 'See classes and tasks, read only.', '#classes'],
        ['Activities from teachers', 'See what has been sent to the class.', '#inbox'],
        ['Text reminders', 'Add a number in Settings.', '#settings']
      ],
      Admin: [
        ['Monitoring', 'Watch activity as it happens.', '#watch'],
        ['All features', 'Every role at a glance.', '#hub'],
        ['Lessons and activities', 'Everything teachers have sent.', '#teach']
      ]
    };

    var r = roleShort(user.role);
    var $c = $('.cont').empty();

    $.each(RC[r] || [], function (_, x) {
      $c.append(
        $('<div class="card">').append(
          $('<h3>').text(x[0]),
          $('<p>').text(x[1]),
          $('<a class="btn sm">').attr('href', x[2]).text('Open')
        )
      );
    });

    $('#conth').text({
      Student: 'Continue learning',
      Teacher: 'Your tools',
      Parent: 'For your family',
      Admin: 'Overview'
    }[r] || 'Continue learning');
  }

  function classCount() {
    return $('#v-classes tbody tr').filter(function () {
      return $(this).children('td').length >= 4;
    }).length;
  }

  var DEMO_CLASS_CODES = {
    SCI8: { name: 'Science 8', section: '8-A', teacher: 'Ms. Reyes' },
    MATH7: { name: 'Mathematics 7', section: '7-A', teacher: 'Mr. Santos' },
    ENG9: { name: 'English 9', section: '9-A', teacher: 'Ms. Reyes' },
    FIL8: { name: 'Filipino 8', section: '8-B', teacher: 'Mr. Santos' }
  };

  function demoClassesKey() {
    return 'joined-classes.' + encodeURIComponent(user ? user.name : 'guest');
  }

  function renderDemoClasses() {
    if (!DEMO) return;

    var classes = user ? ld(demoClassesKey(), []) : [];
    if (!Array.isArray(classes)) classes = [];
    var $rows = $('#classRows').empty();

    $.each(classes, function (_, c) {
      $rows.append(
        $('<tr>').append(
          $('<td>').text(c.name),
          $('<td>').text(c.section),
          $('<td>').text(c.teacher),
          $('<td>').text('Joined')
        )
      );
    });

    if (!classes.length) {
      $rows.append($('<tr>').append(
        $('<td colspan="4" class="hint">').text('No classes yet. Join a class with the code from your teacher.')
      ));
    }
  }

  function unreadFeedCount() {
    if (!user) return 0;

    var seen = ld(seenKey(), []);
    return $.grep(ld('feed', []), function (x) {
      return seen.indexOf(x.id) < 0;
    }).length;
  }

  function countDue() {
    var $inputs = $('#due input');

    $('#dueCount').text($inputs.length
      ? $inputs.filter(':checked').length + ' of ' + $inputs.length + ' done'
      : 'No tasks assigned.');

    if (user && user.role === 'student') {
      $('#left').text($inputs.filter(':not(:checked)').length);
    }
  }

  function homeStats() {
    if (!user) return;

    if (user.role === 'student') {
      $('#leftLabel').text('tasks due this week');
      $('#ptsLabel').text('best quiz score');
      countDue();
      $('#pts').text(best);
    } else if (user.role === 'teacher') {
      $('#leftLabel').text('classes');
      $('#ptsLabel').text('sent items');
      $('#left').text(classCount());
      $('#pts').text(ld('feed', []).length);
    } else if (user.role === 'parent') {
      $('#leftLabel').text('classes followed');
      $('#ptsLabel').text('unread updates');
      $('#left').text(classCount());
      $('#pts').text(unreadFeedCount());
    } else {
      $('#leftLabel').text('classes in school');
      $('#ptsLabel').text('activity events');
      $('#left').text(classCount());
      $('#pts').text(ld('log', []).length);
    }
  }

  $('#due').on('change', 'input', function () {
    countDue();
    if (user && user.role === 'student') {
      sv('due', $('#due input').map(function () { return this.checked; }).get());
    }
  });

  // SCI8 opens this built-in practice quiz; teachers can also share custom quizzes.
  var Q = [];
  var DEF = [
    { q: 'Which gas do plants take in during photosynthesis?', a: ['Oxygen', 'Carbon dioxide', 'Nitrogen', 'Hydrogen'], c: 1 },
    { q: 'What is the main source of energy for Earth?', a: ['The Moon', 'The Sun', 'The ocean', 'The wind'], c: 1 },
    { q: 'Which part of a plant absorbs most water from the soil?', a: ['Flower', 'Leaf', 'Root', 'Stem'], c: 2 },
    { q: 'Water changes into vapor through which process?', a: ['Freezing', 'Condensation', 'Evaporation', 'Melting'], c: 2 }
  ];

  var i = 0;
  var score = 0;
  var t = 15;
  var tm = null;
  var locked = false;
  var best = ld('best', 0);

  function resetBar() {
    $('#bar').css({ transition: 'none', width: '100%' });
    void $('#bar')[0].offsetWidth;
    $('#bar').css('transition', 'width 1s linear');
  }

  function show() {
    locked = false;
    t = 15;
    clearInterval(tm);

    $('#qn').text('Question ' + (i + 1) + ' of ' + Q.length);
    $('#qtext').text(Q[i].q);
    $('#time').text(t);
    $('#fb').text('');
    $('#next').prop('hidden', true);
    $('#opts').empty();

    $.each(Q[i].a, function (k, v) {
      $('#opts').append(
        $('<button>', { type: 'button', 'class': 'opt', 'data-k': k })
          .append($('<b>').text('ABCD'.charAt(k) + '.'))
          .append($('<span>').text(v))
      );
    });

    resetBar();

    tm = setInterval(function () {
      t--;
      $('#time').text(t);
      $('#bar').css('width', (t / 15 * 100) + '%');
      if (t <= 0) answer(-1);
    }, 1000);
  }

  function answer(k) {
    if (locked) return;
    locked = true;
    clearInterval(tm);

    var ok = k === Q[i].c;
    var right = Q[i].a[Q[i].c];

    $('.opt').prop('disabled', true).eq(Q[i].c).addClass('ok');
    if (k >= 0 && !ok) $('.opt').eq(k).addClass('bad');

    if (ok) {
      var p = 100 + t * 10;
      score += p;
      $('#fb').text('Correct. +' + p + ' points');
    } else {
      $('#fb').text((k < 0 ? 'Time is up. ' : 'Not quite. ') + 'The answer is ' + right + '.');
    }

    $('#score').text(score);
    $('#next').text(i === Q.length - 1 ? 'See results' : 'Next question').prop('hidden', false);
  }

  $('#opts').on('click', '.opt', function () {
    answer($(this).data('k'));
  });

  $(document).on('keydown', function (e) {
    if (!$('#play').is(':visible') || locked || !e.key) return;

    var k = '1234'.indexOf(e.key);
    if (k < 0) k = 'abcd'.indexOf(e.key.toLowerCase());

    if (e.key.length === 1 && k >= 0 && k < $('.opt').length) answer(k);
  });

  $('#next').on('click', function () {
    i++;

    if (i >= Q.length) {
      $('#play').prop('hidden', true);
      $('#final').text(score);
      $('#end').prop('hidden', false);

      best = Math.max(best, score);
      sv('best', best);
      if (user && user.role === 'student') $('#pts').text(best);
      logEv('quiz', 'finished a quiz with ' + score + ' points');
    } else {
      show();
    }
  });

  $('.go').on('click', function () {
    if (!Q.length) {
      $('#qempty').prop('hidden', false);
      return;
    }
    $('#qempty').prop('hidden', true);
    i = 0;
    score = 0;
    $('#score').text(0);
    $('#intro, #end').prop('hidden', true);
    $('#play').prop('hidden', false);
    show();
  });

  $('#jn').on('submit', function (e) {
    e.preventDefault();

    var c = String($('#code').val()).trim().toUpperCase().replace(/[\s-]/g, '');
    var cs = ld('customs', {});

    if (!c) {
      $('#jmsg').css('color', 'var(--bad)').text('Enter a class or quiz code.');
      return;
    }

    if (DEMO) {
      var codes = { SCI8: 'quiz', MATH7: 'classes', ENG9: 'classes', FIL8: 'notes' };
      var dest = codes[c];

      if (dest) {
        if (c === 'SCI8') Q = DEF.slice();
        var demoClass = DEMO_CLASS_CODES[c];
        if (demoClass && user && user.role === 'student') {
          var joined = ld(demoClassesKey(), []);
          if (!Array.isArray(joined)) joined = [];
          if (!joined.some(function (item) { return item.name === demoClass.name; })) {
            joined.push(demoClass);
            sv(demoClassesKey(), joined);
          }
          renderDemoClasses();
          homeStats();
        }
      }
      else if (cs[c]) {
        Q = cs[c];
        dest = 'quiz';
      }

      if (!dest) {
        $('#jmsg').css('color', 'var(--bad)').text('We could not find that code. Check it with your teacher and try again.');
        return;
      }

      $('#jmsg').css('color', 'var(--ok)').text(
        dest === 'quiz' ? 'Opening your practice quiz.'
          : dest === 'notes' ? 'Opening your notes.'
          : 'Joined. Opening your class.'
      );
      $('#code').val('');
      location.hash = '#' + dest;
      return;
    }

    call('POST', '/join', { code: c })
      .done(function () {
        $('#jmsg').css('color', 'var(--ok)').text('You joined the class. Opening your classes.');
        $('#code').val('');
        loadData();
        location.hash = '#classes';
      })
      .fail(function (x) {
        if (cs[c]) {
          Q = cs[c];
          $('#jmsg').css('color', 'var(--ok)').text('Opening your saved practice quiz.');
          $('#code').val('');
          location.hash = '#quiz';
          return;
        }
        $('#jmsg').css('color', 'var(--bad)').text(
          (x.responseJSON && x.responseJSON.error) ||
          'We could not verify that class code. Check with your teacher and try again.'
        );
      });
  });

  // ---------------------------------------------------------------------------
  // Notes
  // ---------------------------------------------------------------------------

  var nf = 'all';

  function nfilt() {
    var q = String($('#nsearch').val()).trim().toLowerCase();
    var n = 0;

    $('#notes li').each(function () {
      var s = (nf === 'all' || $(this).data('s') === nf) &&
        $(this).find('.t').text().toLowerCase().indexOf(q) > -1;

      $(this).toggle(s);
      if (s) n++;
    });

    var total = $('#notes li').length;
    $('#nempty').prop('hidden', n > 0 || total === 0);
    $('#nfirst').prop('hidden', total > 0);
  }

  function renderNotes(rows) {
    var visibleRows = Array.isArray(rows) ? rows.slice() : [];
    var offlineNotes = ld('offline-notes', []);
    if (Array.isArray(offlineNotes)) {
      $.each(offlineNotes, function (_, offlineNote) {
        var alreadyVisible = visibleRows.some(function (note) {
          return String(note.id) === String(offlineNote.id);
        });
        if (!alreadyVisible) visibleRows.unshift(offlineNote);
      });
    }

    var $n = $('#notes').empty();

    $.each(visibleRows, function (_, note) {
      var subject = note.subject || 'General';
      var visibility = note.visibility || 'private';
      var $item = $('<li>').attr('data-s', subject).append(
        $('<div class="t">').append(
          $('<b>').text(note.title),
          $('<span>').text(subject + ' · ' + (visibility === 'class' ? 'Shared with class' : 'Private'))
        ),
        $('<span class="tag">').text(visibility === 'class' ? 'Class note' : 'Private note')
      ).data('note', note);

      if (note.content) $item.append($('<p>').text(note.content));
      $item.append(
        $('<button type="button" class="btn sec sm save" aria-pressed="false">')
          .data('note-id', String(note.id || note.title + ':' + (note.content || '')))
          .text('Save offline')
      );
      $n.append($item);
    });

    $('#nfirst').prop('hidden', visibleRows.length > 0);
    applySavedNotes();
    nfilt();
  }

  function applySavedNotes() {
    var saved = ld('saved', []);
    if (!Array.isArray(saved)) saved = [];

    if (saved.some(function (entry) { return typeof entry === 'boolean'; })) {
      var migrated = [];
      $('.save').each(function (idx) {
        if (saved[idx] === true) migrated.push(String($(this).data('note-id')));
      });
      saved = migrated;
      sv('saved', saved);
    }

    $('.save').each(function () {
      var on = saved.indexOf(String($(this).data('note-id'))) > -1;
      $(this)
        .attr('aria-pressed', on ? 'true' : 'false')
        .text(on ? 'Saved on this device' : 'Save offline');
    });
  }

  $('#nsearch').on('input', nfilt);

  $('#noteForm').on('submit', function (e) {
    e.preventDefault();

    var title = String($('#noteTitle').val()).trim();
    var content = String($('#noteContent').val()).trim();
    if (!title || !content) {
      $('#noteMessage').css('color', 'var(--bad)').text('Add a title and note before saving.');
      return;
    }

    if (DEMO) {
      var notes = ld('notes', []);
      if (!Array.isArray(notes)) notes = [];
      notes.unshift({
        id: Date.now(),
        title: title,
        content: content,
        subject: 'General',
        visibility: 'private'
      });
      sv('notes', notes);
      this.reset();
      $('#noteMessage').css('color', 'var(--ok)').text('Private note saved on this device.');
      renderNotes(notes);
      return;
    }

    call('POST', '/notes', {
      title: title,
      content: content,
      classId: null,
      visibility: 'private'
    })
      .done(function () {
        $('#noteForm')[0].reset();
        $('#noteMessage').css('color', 'var(--ok)').text('Private note saved.');
        loadData();
      })
      .fail(function (x) {
        $('#noteMessage').css('color', 'var(--bad)').text(
          (x.responseJSON && x.responseJSON.error) || 'Could not save the note. Please try again.'
        );
      });
  });

  $('#chips').on('click', '.btn', function () {
    var f = $(this).data('f');
    $('#chips .btn').attr('aria-pressed', 'false');
    $(this).attr('aria-pressed', 'true');
    nf = f;
    nfilt();
  });

  $('#notes').on('click', '.save', function () {
    var on = $(this).attr('aria-pressed') !== 'true';
    var id = String($(this).data('note-id'));
    var saved = ld('saved', []);
    if (!Array.isArray(saved)) saved = [];
    var idx = saved.indexOf(id);
    if (on && idx < 0) saved.push(id);
    if (!on && idx > -1) saved.splice(idx, 1);
    sv('saved', saved);
    var offlineNotes = ld('offline-notes', []);
    if (!Array.isArray(offlineNotes)) offlineNotes = [];
    var cachedIndex = offlineNotes.findIndex(function (note) { return String(note.id) === id; });
    if (on && cachedIndex < 0) offlineNotes.push($(this).closest('li').data('note'));
    if (!on && cachedIndex > -1) offlineNotes.splice(cachedIndex, 1);
    sv('offline-notes', offlineNotes);
    applySavedNotes();
  });

  // ---------------------------------------------------------------------------
  // Flashcards
  // ---------------------------------------------------------------------------

  // No sample cards: the deck starts empty for every new user.
  var C = ld('cards', []);
  if (!Array.isArray(C)) C = [];
  var D = C.slice();
  var flip = false;

  function card() {
    flip = false;

    if (!C.length) {
      $('#fc').removeClass('back').text('No flashcards yet.');
      $('#fcn').text('');
      $('#fcgot, #fcagain, #fcrest').hide();
      return;
    }

    if (!D.length) {
      $('#fc').removeClass('back').text('Deck complete. You reviewed all ' + C.length + ' cards.');
      $('#fcn').text('');
      $('#fcgot, #fcagain').hide();
      $('#fcrest').show();
      return;
    }

    $('#fc').removeClass('back').text(D[0][0]);
    $('#fcn').text(D.length + ' of ' + C.length + ' left');
    $('#fcgot, #fcagain').show();
    $('#fcrest').hide();
  }

  $('#fcForm').on('submit', function (e) {
    e.preventDefault();

    var front = String($('#fcFront').val()).trim();
    var back = String($('#fcBack').val()).trim();
    if (!front || !back) {
      $('#fcmsg').css('color', 'var(--bad)').text('Enter text for both sides of the card.');
      return;
    }

    var newCard = [front, back];
    C.push(newCard);
    sv('cards', C);
    if (D.length) D.push(newCard);
    else D = C.slice();
    this.reset();
    $('#fcmsg').css('color', 'var(--ok)').text('Flashcard saved on this device.');
    card();
  });

  $('#fc').on('click keydown', function (e) {
    if (e.type === 'keydown' && e.key !== ' ' && e.key !== 'Enter') return;

    e.preventDefault();
    if (!D.length) return;

    flip = !flip;
    $(this).toggleClass('back', flip).text(flip ? D[0][1] : D[0][0]);
  });

  $('#fcgot').on('click', function () {
    D.shift();
    card();
  });

  $('#fcagain').on('click', function () {
    D.push(D.shift());
    card();
  });

  $('#fcrest').on('click', function () {
    D = C.slice();
    card();
  });

  // ---------------------------------------------------------------------------
  // Group project
  // ---------------------------------------------------------------------------

  // Group members and tasks start empty; only what the user adds is stored.
  var M = ld('members', []);

  var SN = ['To do', 'In progress', 'Done'];

  var TK = ld('tasks', []);

  var RT = ld('rates', [[], [], [], []]);
  if (!Array.isArray(M)) M = [];
  if (!Array.isArray(TK)) TK = [];
  if (!Array.isArray(RT)) RT = [];

  function team() {
    var $l = $('#tasks').empty();
    $('#teamEmpty').prop('hidden', M.length > 0 || TK.length > 0);

    $.each(TK, function (idx, task) {
      var $s = $('<select>', { 'class': 'own', 'data-i': idx, 'aria-label': 'Owner' });

      $.each(M, function (k, m) {
        $s.append($('<option>', { value: k }).text(m[0]).prop('selected', k === task.o));
      });

      $l.append(
        $('<li>').append(
          $('<div class="t">')
            .append($('<b>').text(task.n))
            .append($('<span>').text(M[task.o] ? M[task.o][1] : '')),
          $s,
          $('<button>', { type: 'button', 'class': 'btn sec sm st', 'data-i': idx }).text(SN[task.s])
        )
      );
    });

    var $contrib = $('#contrib').empty();

    $.each(M, function (k, m) {
      var d = 0;
      var all = 0;

      $.each(TK, function (_, task) {
        if (task.o === k) {
          all++;
          if (task.s === 2) d++;
        }
      });

      RT[k] = Array.isArray(RT[k]) ? RT[k] : [];
      var avg = RT[k].length
        ? (RT[k].reduce(function (a, b) { return a + b; }, 0) / RT[k].length).toFixed(1)
        : 'none yet';
      $contrib.append(
        $('<div>').css('margin-bottom', '10px').append(
          $('<span>').text(m[0] + ': ' + d + ' of ' + all + ' done, peer score ' + avg),
          $('<span class="bar">').css({ display: 'block', width: '100%', marginTop: '4px' })
            .append($('<i>').css('width', (all ? d / all * 100 : 0) + '%'))
        )
      );
    });

    var $rmem = $('#rmem').empty();
    var $taskOwner = $('#taskOwner').empty();
    $.each(M, function (k, m) {
      $rmem.append($('<option>').val(k).text(m[0]));
      $taskOwner.append($('<option>').val(k).text(m[0]));
    });
    $('#taskForm button[type=submit], #rsend').prop('disabled', !M.length);
  }

  $('#memberForm').on('submit', function (e) {
    e.preventDefault();
    var name = String($('#memberName').val()).trim();
    if (!name) {
      $('#memberMessage').css('color', 'var(--bad)').text('Enter a teammate name.');
      return;
    }
    if (M.some(function (member) { return String(member[0]).toLowerCase() === name.toLowerCase(); })) {
      $('#memberMessage').css('color', 'var(--bad)').text('That teammate is already on the project.');
      return;
    }

    M.push([name, 'Teammate']);
    RT.push([]);
    sv('members', M);
    sv('rates', RT);
    this.reset();
    $('#memberMessage').css('color', 'var(--ok)').text(name + ' added to the project.');
    team();
  });

  $('#taskForm').on('submit', function (e) {
    e.preventDefault();
    var name = String($('#taskName').val()).trim();
    if (!name || !M.length) {
      $('#taskMessage').css('color', 'var(--bad)').text(
        M.length ? 'Enter a task name.' : 'Add a teammate before creating a task.'
      );
      return;
    }

    TK.push({ n: name, o: +$('#taskOwner').val(), s: 0 });
    sv('tasks', TK);
    this.reset();
    $('#taskMessage').css('color', 'var(--ok)').text('Task added to the project.');
    team();
  });

  $('#tasks').on('click', '.st', function () {
    var task = TK[$(this).data('i')];
    task.s = (task.s + 1) % 3;
    sv('tasks', TK);
    team();
  });

  $('#tasks').on('change', '.own', function () {
    TK[$(this).data('i')].o = +this.value;
    sv('tasks', TK);
    team();
  });

  $('#rsend').on('click', function () {
    var k = +$('#rmem').val();
    if (!M.length || !M[k]) {
      $('#rmsg').text('Add a teammate first.');
      return;
    }
    RT[k] = RT[k] || [];
    RT[k].push(+$('#rscore').val());
    sv('rates', RT);
    $('#rmsg').text('Review sent for ' + M[k][0] + '. Thank you.');
    team();
  });

  // ---------------------------------------------------------------------------
  // Study plan
  // ---------------------------------------------------------------------------

  $('#mkplan').on('click', function () {
    var v = $('#exdate').val();

    if (!v) {
      $('#planerr').text('Choose your exam date first.');
      return;
    }

    var d = new Date(v + 'T00:00:00');
    var t0 = new Date();
    t0.setHours(0, 0, 0, 0);

    var n = Math.round((d - t0) / 864e5);

    if (n < 0) {
      $('#planerr').text('That date has passed. Choose today or a later date.');
      return;
    }

    $('#planerr').text('');

    var $o = $('#planout').empty().prop('hidden', false);
    var k = Math.min(n, 14);
    var locale = { weekday: 'short', month: 'short', day: 'numeric' };

    function row(b, s) {
      $o.append(
        $('<li>').append(
          $('<div class="t">')
            .append($('<b>').text(b))
            .append($('<span>').text(s))
        )
      );
    }

    row(
      n + (n === 1 ? ' day' : ' days') + ' until your ' + $('#exsub').val() + ' exam',
      d.toLocaleDateString('en-PH', locale)
    );

    for (var j = k; j >= 1; j--) {
      var dt = new Date(d);
      dt.setDate(d.getDate() - j);

      var r = (k - j) / k;

      row(
        dt.toLocaleDateString('en-PH', locale),
        j === 1 ? 'Short review, then rest early'
          : r < 0.5 ? 'Read your notes'
          : 'Practice with flashcards and a quiz'
      );
    }

    row(d.toLocaleDateString('en-PH', locale), 'Exam day. You are ready.');
  });

  // ---------------------------------------------------------------------------
  // Make a practice quiz
  // ---------------------------------------------------------------------------

  var MQ = [];

  function syncCorrectAnswer() {
    var v = String($('input[name="correctAnswer"]:checked').val() || $('#mc').val() || '0');
    $('#mc').val(v);
    $('input[name="correctAnswer"][value="' + v + '"]').prop('checked', true);
  }
  $(document).on('change', 'input[name="correctAnswer"]', syncCorrectAnswer);
  $(document).on('change', '#mc', function () {
    $('input[name="correctAnswer"][value="' + $(this).val() + '"]').prop('checked', true);
  });

  function renderMakeList() {
    var $l = $('#mqList').empty();
    $('#mqEmpty').prop('hidden', MQ.length > 0);
    $.each(MQ, function (i, item) {
      var $li = $('<li>').append($('<div class="t">').append($('<b>').text((i+1) + '. ' + item.q), $('<span>').text('Correct: ' + (item.a[item.c] || ''))));
      var $actions = $('<div style="display:flex;gap:8px;flex-wrap:wrap">');
      $actions.append($('<button type="button" class="btn sec sm">').text('Up').on('click', function(){ if(i===0) return; var t=MQ[i-1]; MQ[i-1]=MQ[i]; MQ[i]=t; renderMakeList(); }));
      $actions.append($('<button type="button" class="btn sec sm">').text('Down').on('click', function(){ if(i===MQ.length-1) return; var t=MQ[i+1]; MQ[i+1]=MQ[i]; MQ[i]=t; renderMakeList(); }));
      $actions.append($('<button type="button" class="btn sec sm">').text('Remove').on('click', function(){ MQ.splice(i,1); renderMakeList(); $('#mmsg').css('color','').text(MQ.length + (MQ.length===1?' question':' questions') + ' in quiz.'); }));
      $li.append($actions);
      $l.append($li);
    });
  }

  $('#madd').on('click', function () {
    syncCorrectAnswer();
    var q = String($('#mq').val()).trim();
    var a = $.map([0, 1, 2, 3], function (k) {
      return String($('#ma' + k).val()).trim();
    });

    if (!q || $.inArray('', a) > -1) {
      $('#mmsg').css('color', 'var(--bad)').text('Fill in the question and all four answers.');
      return;
    }

    MQ.push({ q: q, a: a, c: +$('#mc').val() });
    $('#mq, #ma0, #ma1, #ma2, #ma3').val('');
    $('#mmsg').css('color', '').text(MQ.length + (MQ.length === 1 ? ' question' : ' questions') + ' added.');
    renderMakeList();
  });

  $('#mpub').on('click', function () {
    if (!MQ.length) {
      $('#mmsg').css('color', 'var(--bad)').text('Add at least one question first.');
      return;
    }

    var code = 'Q' + Math.random().toString(36).slice(2, 6).toUpperCase();
    var cs = ld('customs', {});

    cs[code] = MQ;
    sv('customs', cs);
    MQ = [];
    renderMakeList();

    $('#mmsg').css('color', 'var(--ok)').text('Saved on this device. Quiz code: ' + code + '. Students can type it on Home (local quiz). Not published to a school class yet.');
  });

  // ---------------------------------------------------------------------------
  // Lessons and activities
  // ---------------------------------------------------------------------------

  var tk = 'lesson';

  $('#ttabs').on('click', '.btn', function () {
    tk = $(this).data('k');
    $('#ttabs .btn').attr('aria-pressed', 'false');
    $(this).attr('aria-pressed', 'true');
    $('#tdue').prop('hidden', tk !== 'activity');
    $('#tsend').text(tk === 'lesson' ? 'Send lesson to class' : 'Give activity to class');
  });

  $('#tsend').on('click', function () {
    if (!user) return;

    var title = String($('#tti').val()).trim();
    var body = String($('#tbo').val()).trim();
    var due = $('#tdd').val();
    var cls = $('#tcls option:selected').text();

    if (!title || !body || (tk === 'activity' && !due)) {
      $('#tmsg').css('color', 'var(--bad)').text(
        tk === 'activity'
          ? 'Add a title, instructions and a due date.'
          : 'Add a title and the lesson content.'
      );
      return;
    }

    var feed = ld('feed', []);
    feed.unshift({
      id: Date.now(),
      k: tk,
      cls: cls,
      title: title,
      body: body,
      due: tk === 'activity' ? due : '',
      from: user.name,
      at: Date.now()
    });
    sv('feed', feed);

    logEv(tk, 'sent ' + (tk === 'lesson' ? 'a lesson' : 'an activity') + ' to ' + cls + ': ' + title);

    $('#tti, #tbo, #tdd').val('');
    $('#tmsg').css('color', 'var(--ok)').text('Sent to ' + cls + '. Students will see it in their Inbox.');
    sent();
    badge();
  });

  function sent() {
    if (!user) return;

    var mine = $.grep(ld('feed', []), function (x) {
      return user.role === 'school_admin' || x.from === user.name;
    });

    var $l = $('#tsent').empty();
    $('#tnone').prop('hidden', mine.length > 0);

    $.each(mine.slice(0, 10), function (_, x) {
      $l.append(
        $('<li>').append(
          $('<div class="t">').append(
            $('<b>').text(x.title),
            $('<span>').text(x.cls + ' · ' + ago(x.at))
          ),
          $('<span class="tagc">').text(x.k === 'lesson' ? 'Lesson' : 'Activity')
        )
      );
    });
  }

  // ---------------------------------------------------------------------------
  // Admin monitoring
  // ---------------------------------------------------------------------------

  var SU = [];
  var PEOPLE_FILTER = { role: 'all', q: '', sort: 'name' };

  function loadAdminDashboard() {
    if (!user || user.role !== 'school_admin') return;

    function applyCounts(people, classCount) {
      var students = $.grep(people, function (p) { return (p.role || '').toLowerCase() === 'student'; }).length;
      var teachers = $.grep(people, function (p) { return (p.role || '').toLowerCase() === 'teacher'; }).length;
      var parents = $.grep(people, function (p) { return (p.role || '').toLowerCase() === 'parent'; }).length;
      $('#countStudents').text(students);
      $('#countTeachers').text(teachers);
      $('#countParents').text(parents);
      $('#countClasses').text(classCount);

      $('#checkTeachers').toggleClass('done', teachers > 0);
      $('#checkClasses').toggleClass('done', classCount > 0);
      $('#checkStudents').toggleClass('done', students > 0);
    }

    function renderRecent() {
      var log = ld('log', []).slice().reverse().slice(0, 6);
      var $r = $('#adminRecent').empty();
      if (!log.length) { $('#adminRecentEmpty').prop('hidden', false); return; }
      $('#adminRecentEmpty').prop('hidden', true);
      $.each(log, function (_, e) {
        $r.append($('<li>').append(
          $('<div class="t">').append($('<b>').text((e.who || 'User') + ' (' + (e.role || '') + ')'), $('<span>').text(e.what || '')),
          $('<span class="muted">').text(ago(e.at))
        ));
      });
    }

    function loadClassesCount(cb) {
      if (DEMO) { cb((ld('demoClasses', []) || []).length || 0); return; }
      call('GET', '/classes').done(function (rows) { cb((rows || []).length); }).fail(function () { cb(0); });
    }

    function loadPeople(cb) {
      if (!DEMO) {
        call('GET', '/admin/users').done(function (r) { cb((r && r.users) || []); }).fail(function () {
          var local = $.map(ld('users', []), function (u) { return { name:u.name, role:u.role, email:'', joinedAt:null }; });
          cb(local);
        });
      } else {
        cb($.map(ld('users', []), function (u) { return { name:u.name, role:u.role, email:'', joinedAt:null }; }));
      }
    }

    loadPeople(function (people) {
      loadClassesCount(function (classCount) {
        applyCounts(people, classCount);
        renderRecent();
      });
    });
  }

  $(document).on('click', '#statStudents', function () { PEOPLE_FILTER.role = 'student'; location.hash = '#people'; });
  $(document).on('click', '#statTeachers', function () { PEOPLE_FILTER.role = 'teacher'; location.hash = '#people'; });
  $(document).on('click', '#statParents', function () { PEOPLE_FILTER.role = 'parent'; location.hash = '#people'; });
  $(document).on('click', '#statClasses', function () { location.hash = '#classes'; });


  $(document).on('click', '#makeCodeBtn', function () {
    var classId = String($('#codeClass').val() || '').trim();
    if (!classId) { $('#classCodeMsg').text('Create or select a class first.'); return; }
    $('#makeCodeBtn').prop('disabled', true);
    call('POST', '/classes/' + encodeURIComponent(classId) + '/join-codes', {})
      .done(function (r) {
        var code = (r && (r.code || r.joinCode)) || '';
        $('#classCodeMsg').text(code ? ('Join code: ' + code) : 'Join code created.');
      })
      .fail(function (x) { $('#classCodeMsg').text((x.responseJSON && x.responseJSON.error) || 'Could not generate join code.'); })
      .always(function () { $('#makeCodeBtn').prop('disabled', false); });
  });


  $(document).on('click', '#createClassBtn', function () {
    var name = String($('#className').val() || '').trim();
    var section = String($('#classSection').val() || '').trim();
    if (!name) { $('#createClassMsg').text('Enter a class name.'); return; }
    $('#createClassBtn').prop('disabled', true);
    call('POST', '/classes', { name: name, subject: '', section: section, grade: null })
      .done(function () {
        $('#createClassMsg').text('Class created.');
        $('#className').val(''); $('#classSection').val('');
        if (typeof loadData === 'function') loadData();
        loadAdminDashboard();
      })
      .fail(function (x) {
        $('#createClassMsg').text((x.responseJSON && x.responseJSON.error) || 'Could not create class.');
      })
      .always(function () { $('#createClassBtn').prop('disabled', false); });
  });

  $(document).on('input change', '#activityRole, #activityAction, #activityDate', function () {
    if ($('#v-watch').is(':visible')) watch();
  });
  $(document).on('click', '#activityReset', function () {
    $('#activityRole').val('all'); $('#activityAction').val('all'); $('#activityDate').val('');
    if ($('#v-watch').is(':visible')) watch();
  });

  $(document).on('input change', '#peopleSearch, #peopleRole, #peopleSort', function () {
    if ($('#v-watch').is(':visible')) {
      PEOPLE_FILTER.role = $('#peopleRole').val() || 'all';
      PEOPLE_FILTER.q = $('#peopleSearch').val() || '';
      PEOPLE_FILTER.sort = $('#peopleSort').val() || 'name';
      watch();
    }
  });

  function watch() {
    if (!user) return;

    var regd = ld('users', []);
    var log = ld('log', []);
    var feed = ld('feed', []);
    var seenN = {};
    var localPeople = [];

    $.each(regd, function (_, u) {
      seenN[String(u.name).toLowerCase()] = 1;
      localPeople.push([u.name, u.role, ago(u.at)]);
    });

    function countRole(list, r) {
      return $.grep(list, function (u) { return String(u.role || u[1] || '').toLowerCase() === r; }).length;
    }

    function countKind(a, k) {
      return $.grep(a, function (x) { return x.k === k; }).length;
    }

    function renderStats(people) {
      var st = [
        ['Students', countRole(people, 'student')],
        ['Teachers', countRole(people, 'teacher')],
        ['Parents', countRole(people, 'parent')],
        ['Lessons sent', countKind(feed, 'lesson')],
        ['Activities given', countKind(feed, 'activity')],
        ['Quizzes finished', countKind(log, 'quiz')]
      ];

      var $s = $('#wstats');
      if (!$s.children().length) {
        $.each(st, function () {
          $s.append($('<div class="sc">').append($('<b>').text('0'), $('<span>')));
        });
      }
      $s.children().each(function (idx) {
        $(this).find('span').text(st[idx][0]);
        anim($(this).find('b'), st[idx][1]);
      });
    }

    function renderUsers(people) {
      SU = people || [];
      var q = String($('#peopleSearch').val() || PEOPLE_FILTER.q || '').trim().toLowerCase();
      var role = String($('#peopleRole').val() || PEOPLE_FILTER.role || 'all');
      var sort = String($('#peopleSort').val() || PEOPLE_FILTER.sort || 'name');
      PEOPLE_FILTER = { q:q, role:role, sort:sort };
      var list = SU.slice();
      if (role !== 'all') list = $.grep(list, function (u) { return String(u.role || '').toLowerCase() === role; });
      if (q) list = $.grep(list, function (u) { return ((u.name||'') + ' ' + (u.email||'')).toLowerCase().indexOf(q) > -1; });
      list.sort(function (a,b) {
        if (sort === 'role') return String(a.role||'').localeCompare(String(b.role||'')) || String(a.name||'').localeCompare(String(b.name||''));
        if (sort === 'date') return String(b.joinedAt||'').localeCompare(String(a.joinedAt||''));
        return String(a.name||'').localeCompare(String(b.name||''));
      });
      var $u = $('#wusers').empty();
      if (!list.length) {
        $u.append($('<tr>').append($('<td colspan="4" class="muted">').text('No users match this filter.')));
        return;
      }
      $.each(list.slice(0, 100), function (_, u) {
        var joined = u.joinedAt ? new Date(u.joinedAt).toLocaleDateString() : '-';
        $u.append(
          $('<tr>').append(
            $('<td>').text(u.name || ''),
            $('<td>').text(u.email || '-'),
            $('<td>').text(roleLabel(u.role || '')),
            $('<td>').text(joined)
          )
        );
      });
      labelTables();
    }

    renderStats(localPeople.map(function (u) { return { role: u[1] }; }));

    // Load real registered users from the backend (admin-only, server-checked).
    if (!DEMO && user.role === 'school_admin') {
      call('GET', '/admin/users')
        .done(function (r) {
          var people = (r && r.users) ? r.users : [];
          renderUsers(people);
          renderStats(people);
        })
        .fail(function () {
          // Fall back to local view only if the API is unavailable.
          var $u = $('#wusers').empty();
          $u.append($('<tr>').append($('<td colspan="4" class="muted">').text('Could not load registered users.')));
        });
    } else {
      // Demo/local mode: show local users without fake sample accounts.
      var demoUsers = [];
      $.each(localPeople, function (_, u) { demoUsers.push({ name: u[0], email: '—', role: u[1], joinedAt: null }); });
      renderUsers(demoUsers);
    }

    var roleF = String($('#activityRole').val() || 'all');
    var actionF = String($('#activityAction').val() || 'all');
    var dateF = String($('#activityDate').val() || '');
    var actions = [];
    $.each(log, function (_, e) { var a = String(e.what || 'Activity'); if (actions.indexOf(a) < 0) actions.push(a); });
    var $af = $('#activityAction');
    var cur = $af.val() || 'all';
    $af.find('option:not([value="all"])').remove();
    $.each(actions.slice(0,20), function (_, a) { $af.append($('<option>').val(a).text(a)); });
    $af.val(actions.indexOf(cur) > -1 ? cur : 'all');
    if (actionF !== 'all' && actions.indexOf(actionF) < 0) actionF = 'all';

    var filteredLog = $.grep(log, function (e) {
      if (roleF !== 'all' && String(e.role || '').toLowerCase() !== roleF) return false;
      if (actionF !== 'all' && String(e.what || '') !== actionF) return false;
      if (dateF) {
        var d = e.at ? new Date(e.at) : null;
        var iso = d ? d.toISOString().slice(0,10) : '';
        if (iso !== dateF) return false;
      }
      return true;
    });

    var $l = $('#wlog').empty();
    $.each(filteredLog.slice(0, 20), function (_, e) {
      $l.append(
        $('<li>').toggleClass('fresh', Date.now() - e.at < 3000).append(
          $('<span class="dot t-' + String(e.role || '').toLowerCase() + '">'),
          $('<div class="t">').append(
            $('<b>').text(e.who + ' (' + e.role + ')'),
            $('<span>').text(e.what)
          ),
          $('<span class="muted">').text(ago(e.at))
        )
      );
    });
    if (!filteredLog.length) {
      $l.append($('<li>').append($('<div class="empty-state"><b>No activity found</b><p>Try a different role, action, or date.</p></div>')));
    }

    var $f = $('#wfeed').empty();
    $.each(feed.slice(0, 6), function (_, x) {
      $f.append(
        $('<li>').append(
          $('<div class="t">').append(
            $('<b>').text(x.title),
            $('<span>').text(x.cls + ' — ' + x.from + ' — ' + ago(x.at))
          ),
          $('<span class="tagc">').text(x.k === 'lesson' ? 'Lesson' : 'Activity')
        )
      );
    });
    if (!feed.length) $f.append($('<li>').text('Nothing sent yet.'));
  }

  $(window).on('storage', function (e) {
    var k = (e.originalEvent && e.originalEvent.key) || '';
    if (!user) return;

    if (/pluma\.(log|users|feed)$/.test(k) && user.role === 'school_admin' && $('#v-watch').is(':visible')) {
      watch();
    }

    if (/pluma\.feed$/.test(k)) {
      badge();
      if ($('#v-inbox').is(':visible')) inbox();
    }
  });

  setInterval(function () {
    if (user && user.role === 'school_admin' && $('#v-watch').is(':visible')) watch();
  }, 15000);

  // ---------------------------------------------------------------------------
  // Feature hub
  // ---------------------------------------------------------------------------

  var HF = $.map([
    // Shared
    'Filipino and English interface|Use PLUMA in Filipino or English anytime from the menu.|Language button|Ready|H|#home',
    'Accessibility options|Make reading easier with larger text, dyslexia-friendly font, high contrast, and read aloud in Settings.|Settings|Ready|H|#settings',
    'Offline mode|Use saved notes and key pages even with weak or no internet. Full sync is not built yet.|Settings|Planned|H|#settings',

    // Student
    'Join classes with a code|Enter the class code from your teacher to open your class.|Home|Ready|S|#home',
    'My tasks and deadlines|See what you need to finish and what is due next.|Classes|Ready|S|#classes',
    'Answer quizzes and flashcards|Practice with quizzes and flashcards and see your score.|Quizzes / Flashcards|Ready|S|#quiz',
    'Study plan|Pick an exam date and get a simple day-by-day plan.|Study plan|Ready|S|#plan',
    'Submit group work and peer evaluation|Work with your group, track tasks, and send peer feedback.|Group project|Demo|S|#team',
    'SMS reminders|Get reminders about deadlines even without steady internet.|Settings|Planned|S|#settings',
    'Student portfolio|Keep a record of your finished projects and skills.|My projects|Planned|S|#home',

    // Teacher
    'Make a lesson|Write a lesson and share it with your class.|Lessons and activities|Demo|T|#teach',
    'Give an activity|Create a task with instructions and a due date for your students.|Lessons and activities|Demo|T|#teach',
    'Make a quiz with a class code|Create quiz questions and share a code for your students.|Make a quiz|Demo|T|#make',
    'Check and grade submissions|Review student work and give scores or feedback.|Lessons and activities|Planned|T|#teach',
    'Manage group projects|See group tasks and help students track their group work.|Group project|Demo|T|#team',
    'Upload class notes|Share notes for your class to read and study.|Notes|Demo|T|#notes',
    'Reusable task templates|Reuse activities and track progress by section.|Lessons and activities|Planned|T|#teach',

    // Parent
    "View child's progress|See how your child is doing in class and activities.|Classes|Ready|P|#classes",
    "View child's deadlines (read only)|Check upcoming due dates for your child without editing anything.|Classes|Ready|P|#classes",
    'Messages from teachers|Read lessons and updates sent by your child’s teachers.|Inbox|Ready|P|#inbox',
    "SMS reminders about their child|Get text reminders about your child’s deadlines and updates.|Settings|Planned|P|#settings",

    // Admin
    'Manage user accounts and roles|View registered users and manage school access by role.|Monitoring|Ready|A|#watch',
    'Approve notes|Review notes before they are shared with students.|Notes|Planned|A|#notes',
    'Live monitoring|See school activity, users, and updates in one place.|Monitoring|Demo|A|#watch',
    'School and division hierarchy|Manage school and division levels for oversight.|Monitoring|Planned|A|#watch',
    'School reports|View school-level reports on usage and progress.|Monitoring|Planned|A|#watch'
  ], function (s) {
    return [s.split('|')];
  });

  var ht = 'all';

  function hub() {
    if (!user) return;

    var isAdmin = user.role === 'school_admin';
    var rl = ROLE_CODE[user.role] || 'S';

    var roleTabs = isAdmin
      ? [['all', 'All'], ['H', 'Shared'], ['S', 'Student'], ['T', 'Teacher'], ['P', 'Parent'], ['A', 'Admin']]
      : [['all', 'All'], ['H', 'Shared'], [rl, roleShort(user.role)]];

    var allowed = $.map(roleTabs, function (x) { return x[0]; });
    if (allowed.indexOf(ht) < 0) ht = 'all';

    $('#hubsub').text({
      Student: 'Features for you as a student, plus shared tools everyone uses.',
      Teacher: 'Features for you as a teacher, plus shared tools everyone uses.',
      Parent: 'Features for you as a parent, plus shared tools everyone uses.',
      Admin: 'Browse features by role. Shared tools are separated from role-specific features.'
    }[roleShort(user.role)]);

    var $t = $('#hubtabs').empty().prop('hidden', false);
    $.each(roleTabs, function (_, x) {
      $t.append(
        $('<button type="button" class="btn sec sm">')
          .attr('aria-pressed', ht === x[0] ? 'true' : 'false')
          .data('k', x[0])
          .text(x[1])
      );
    });

    var f = $.grep(HF, function (r) {
      if (ht === 'all') {
        return isAdmin ? true : (r[4] === 'H' || r[4] === rl);
      }
      return r[4] === ht;
    });

    var $b = $('#hubrows').empty();
    var c = { Ready: 0, Demo: 0, Planned: 0 };

    $.each(f, function (idx, r) {
      c[r[3]]++;
      $b.append(
        $('<tr class="row">').attr('style', '--i:' + idx).append(
          $('<td>').text(idx + 1),
          $('<td>').append($('<button type="button" class="lk" aria-expanded="false">').text(r[0])),
          $('<td>').text(r[1]),
          $('<td>').text(r[2]),
          $('<td>').append($('<span class="tag st-' + r[3].charAt(0).toLowerCase() + '">').text(r[3]))
        )
      );

      $b.append(
        $('<tr class="det" hidden>').append(
          $('<td colspan="5">').append(
            document.createTextNode(r[1] + ' '),
            $('<a class="btn sm">').attr('href', r[5]).text('Open this screen')
          )
        )
      );
    });

    var n = f.length;
    var pct = n ? Math.round(c.Ready / n * 100) : 0;
    var v = [n, c.Ready, c.Demo, c.Planned, pct];
    var labels = ['features', 'Ready', 'Demo', 'Planned', 'ready'];

    $('#hubsum').empty().append($.map(labels, function (label) {
      return $('<div>').append($('<b>'), $('<span>').text(label))[0];
    }));

    $('#hubsum b').each(function (idx) {
      anim($(this), v[idx], idx === 4 ? '%' : '');
    });

    var $bar = $('#hubbar').css('width', 0);
    window.setTimeout(function () {
      $bar.css('width', pct + '%');
    }, 30);
  }

  $('#hubrows').on('click', '.lk', function () {
    var open = $(this).attr('aria-expanded') !== 'true';
    $(this).attr('aria-expanded', open ? 'true' : 'false');
    $(this).closest('tr').next('.det').prop('hidden', !open);
  });

  $('#hubtabs').on('click', '.btn', function () {
    ht = $(this).data('k');
    hub();
  });

  // ---------------------------------------------------------------------------
  // Guide, features and tips (public pages)
  // ---------------------------------------------------------------------------

  var L = [
    ['Getting started', 'Create your account',        'Choose student, teacher, parent or admin, then use your email and a password. Admin accounts open the monitoring tools.'],
    ['Getting started', 'Join a class with a code',   'On Home, type the code your teacher gave you and press Join. Your class appears under Classes.'],
    ['Getting started', 'Find your way around',       'Home shows what to do next. The menu on the left opens Classes, Quizzes, Flashcards and Notes.'],
    ['Your first week', 'Finish a task',              'Open Classes and tick a task when it is done. The count on Home goes down.'],
    ['Your first week', 'Play a quiz',                'Open Quizzes and press Start. Press 1 to 4 or A to D to answer fast.'],
    ['Your first week', 'Study with flashcards',      'Flip a card, then choose Got it or Review again. Cards you miss come back at the end.'],
    ['Going further',   'Make a study plan',          'Pick your exam date and Pluma lists what to do each day.'],
    ['Going further',   'Work on a group project',    'Take a task, update its status and send a fair review to your teammates.'],
    ['Going further',   'Study without a signal',     'Use Save offline on the notes you need, then read them without a signal.']
  ];
  var gi = 0;
  var gd = ld('guide', []);

  function guide() {
    var $l = $('#glist').empty();
    var last = '';

    $.each(L, function (idx, x) {
      if (x[0] !== last) {
        $l.append($('<h3>').text(x[0]));
        last = x[0];
      }

      $l.append(
        $('<button type="button" class="gl">')
          .toggleClass('on', idx === gi)
          .toggleClass('done', gd.indexOf(idx) > -1)
          .data('i', idx)
          .append($('<i>'), $('<span>').text((idx + 1) + '. ' + x[1]))
      );
    });

    $('#gcount').text(gd.length + ' of ' + L.length);
    $('#gbar').css('width', gd.length / L.length * 100 + '%');
    $('#gtag').text(L[gi][0] + ', lesson ' + (gi + 1) + ' of ' + L.length);
    $('#gtitle').text(L[gi][1]);
    $('#gbody').text(L[gi][2]);
    $('#gdone').text(gd.indexOf(gi) > -1 ? 'Completed. Undo' : 'Mark as complete');
  }

  $('#glist').on('click', '.gl', function () {
    gi = $(this).data('i');
    guide();
  });

  $('#gdone').on('click', function () {
    var k = gd.indexOf(gi);
    if (k > -1) gd.splice(k, 1);
    else gd.push(gi);
    sv('guide', gd);
    guide();
  });

  $('#gnext').on('click', function () {
    gi = (gi + 1) % L.length;
    guide();
  });

  var FG = [
    ['At a glance', 'Your whole school day on one screen.', 'Classes, tasks and quiz scores sit together, so students always know what to do next.', [
      ['Join with a code',      'Type the code from your teacher and your class appears.'],
      ['Classes and progress',  'See every class, its teacher and how far along you are.'],
      ['Tasks due this week',   'Tick tasks off and watch the count go down.'],
      ['Parent view', 'Parents follow progress without messaging teachers.']
    ]],
    ['Study', 'Study the way that works for you.', 'Short quizzes, flashcards and notes help students practice a little every day.', [
      ['Timed quizzes',          'Fifteen seconds a question, with keyboard shortcuts.'],
      ['Flashcards',             'Cards you miss come back at the end of the deck.'],
      ['Teacher-approved notes', 'Search by subject and save the ones you need.'],
      ['Study plan',             'Pick an exam date and get a day-by-day plan.']
    ]],
    ['Together', 'Group work that stays fair.', 'Everyone can see who is doing what, and every teammate gets a say.', [
      ['Task board',        'Give each task an owner and move it from To do to Done.'],
      ['Contribution bars', 'See how much each member has finished.'],
      ['Peer review',       'Rate teammates from 1 to 5 at the end.'],
      ['Quiz maker',        'Teachers write a quiz and share a class code.']
    ]],
    ['For everyone', 'Built for weak signals and every learner.', 'Pluma adapts to slow connections and to how each student reads.', [
      ['Low data mode',       'Skips the web font and moving strip to save data.'],
      ['Filipino and English', 'Switch the language at any time.'],
      ['Accessibility',       'Larger text, dyslexia-friendly font, high contrast and read aloud.'],
      ['Printable pages',     'Print any page for students without a device.']
    ]]
  ];

  $.each(FG, function (_, g) {
    var $c = $('<div class="fc4">');

    $.each(g[3], function (__, c) {
      $c.append($('<div>').append($('<b>').text(c[0]), $('<span>').text(c[1])));
    });

    $('#fgroups').append(
      $('<div class="fg">').append(
        $('<div class="ft">').append(
          $('<span class="tg">').text(g[0]),
          $('<h2>').text(g[1]),
          $('<p>').text(g[2])
        ),
        $c
      )
    );
  });

  var TP = [
    ['Planning', '4 min read', 'Make a study plan you will really follow',  'Start from your exam date and work backward. Give each day one small job, like reading one note or doing ten flashcards. A short plan you finish beats a long plan you drop.'],
    ['Studying', '5 min read', 'Use flashcards without cramming',            'Test yourself instead of rereading. Say the answer out loud before you flip the card. Review the cards you missed again later in the week.'],
    ['Teamwork', '4 min read', 'Group projects: fair roles from day one',    'Write down who does what before you start. Update your task when it changes. Give honest peer reviews at the end so effort is seen.'],
    ['Offline',  '3 min read', 'Study when the signal is weak',              'Save your notes while you have Wi-Fi or data. Then read them anywhere. Let your progress sync when you are back online.'],
    ['Reading',  '5 min read', 'Notes that stick',                           'After class, rewrite three key ideas in your own words. Add one question you still have. Ask your teacher or a classmate.'],
    ['Family',   '3 min read', 'Talk with your parents about school',        'Share your due dates and look at your progress page together. A short weekly chat helps more than a long talk before exams.']
  ];

  $.each(TP, function (_, tip) {
    var short = tip[3].split('. ')[0] + '.';
    var $p = $('<p>').text(short);
    var $b = $('<button type="button" class="btn sec sm" aria-expanded="false">').text('Read more');

    $b.on('click', function () {
      var open = $b.attr('aria-expanded') !== 'true';
      $b.attr('aria-expanded', open ? 'true' : 'false').text(open ? 'Show less' : 'Read more');
      $p.text(open ? tip[3] : short);
    });

    $('#tips').append(
      $('<article class="tip">').append(
        $('<small>').text(tip[0] + ' · ' + tip[1]),
        $('<h3>').text(tip[2]),
        $p,
        $b
      )
    );
  });

  var SC = [
    ['Join with a code', 'Your class in seconds'],
    ['Today',            '3 tasks due this week'],
    ['Quick quiz',       '4 questions, 15 seconds each'],
    ['Flashcards',       'Review the cards you missed'],
    ['Group project',    '2 of 5 tasks done'],
    ['Study plan',       '7 days to your exam'],
    ['Read aloud',       'Listen to any page'],
    ['Saved notes',      'Ready without a signal']
  ];

  $.each(SC, function (_, s) {
    $('#track').append($('<div class="it">').append($('<b>').text(s[0]), $('<span>').text(s[1])));
  });

  // ---------------------------------------------------------------------------
  // Settings and accessibility
  // ---------------------------------------------------------------------------

  var S = $.extend({ size: '100', dys: false, hc: false, sms: false, phone: '' }, ld('set', {}));

  function applySet() {
    $('html').css('font-size', S.size + '%');
    $('body').toggleClass('dys', !!S.dys).toggleClass('hc', !!S.hc);

    $('#fsize').val(S.size);
    $('#dys').prop('checked', !!S.dys);
    $('#hc').prop('checked', !!S.hc);
    $('#sms').prop('checked', !!S.sms);
    $('#phone').prop('hidden', !S.sms).val(S.phone || '');
  }

  $('#fsize').on('change', function () {
    S.size = this.value;
    sv('set', S);
    applySet();
  });

  $('#dys').on('change', function () {
    S.dys = this.checked;
    sv('set', S);
    applySet();
  });

  $('#hc').on('change', function () {
    S.hc = this.checked;
    sv('set', S);
    applySet();
  });

  $('#sms').on('change', function () {
    S.sms = this.checked;
    sv('set', S);
    applySet();
    $('#smsmsg').css('color', '').text('Text reminders are unavailable until your school enables a messaging provider.');
  });

  $('#phone').on('change', function () {
    var p = this.value.replace(/[\s-]/g, '');

    if (!/^(09|\+639)\d{9}$/.test(p)) {
      $('#smsmsg').css('color', 'var(--bad)').text('Enter a Philippine mobile number, for example 09171234567.');
      return;
    }

    S.phone = p;
    sv('set', S);
    $('#smsmsg').css('color', 'var(--ok)').text('Saved. Reminders will go to ' + p + ' once texting is connected.');
  });

  $('#prn').on('click', function () {
    window.print();
  });

  $('#say').on('click', function () {
    var ss = window.speechSynthesis;
    var b = $(this);

    if (!ss) {
      b.text('Read aloud not supported');
      return;
    }

    if (ss.speaking) {
      ss.cancel();
      b.text('Read aloud');
      return;
    }

    var u = new SpeechSynthesisUtterance($('.view:visible').text().replace(/\s+/g, ' ').slice(0, 1500));
    u.lang = lang === 'fil' ? 'fil-PH' : 'en-PH';
    u.onend = function () {
      b.text('Read aloud');
    };

    ss.speak(u);
    b.text('Stop reading');
  });

  var THEME_PRESETS = { default: '#F6F7F9', paper: '#FFFFFF', slate: '#EEF2F6', warm: '#F7F4EF' };

  function setCustomBg(color) {
    if (color) document.documentElement.style.setProperty('--custom-bg', color);
    else document.documentElement.style.removeProperty('--custom-bg');
  }

  function presetNameForColor(color) {
    var c = String(color || '').toUpperCase();
    var found = 'default';
    $.each(THEME_PRESETS, function (k, v) { if (v.toUpperCase() === c) found = k; });
    return found;
  }

  function applyTheme(mode) {
    var theme = mode === 'dark' ? 'dark' : 'light';
    var isDark = theme === 'dark';
    var customBg = ld('customBg', DEFAULT_BG);
    if (!/^#[0-9A-Fa-f]{6}$/.test(customBg)) customBg = DEFAULT_BG;

    $('html').attr('data-theme', theme);
    setCustomBg(isDark ? '' : customBg);

    $('.theme-icon').text(isDark ? '☀' : '☾');
    var tDark = (typeof lang !== 'undefined' && lang === 'fil') ? 'Madilim na mode' : 'Dark mode';
    var tLight = (typeof lang !== 'undefined' && lang === 'fil') ? 'Maliwanag na mode' : 'Light mode';
    $('#themeLabel, #themeLabelTop').text(isDark ? tLight : tDark);
    $('#themeToggle, #themeToggleTop').attr({
      'aria-label': isDark ? 'Switch to light mode' : 'Switch to dark mode',
      'title': isDark ? 'Switch to light mode' : 'Switch to dark mode',
      'aria-pressed': isDark ? 'true' : 'false'
    }).toggleClass('is-active', isDark);

    $('#customBg').val(customBg);
    $('#colorValue').text(customBg.toUpperCase());
    $('.preset').attr('aria-pressed', 'false').removeClass('on');
    $('.preset[data-preset="' + presetNameForColor(customBg) + '"]').attr('aria-pressed', 'true').addClass('on');
    $('meta[name="theme-color"]').attr('content', isDark ? '#11151C' : customBg);

    sv('theme', theme);
  }

  $(document).on('click', '#themeToggle, #themeToggleTop', function () {
    var current = $('html').attr('data-theme') || 'dark';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  $(document).on('click', '.preset[data-preset]', function () {
    var preset = $(this).data('preset');
    var color = THEME_PRESETS[preset] || DEFAULT_BG;
    sv('customBg', color);
    $('#customBg').val(color);
    $('#colorValue').text(color.toUpperCase());
    $('.preset').attr('aria-pressed', 'false').removeClass('on');
    $(this).attr('aria-pressed', 'true').addClass('on');
    if (($('html').attr('data-theme') || 'light') === 'light') {
      setCustomBg(color);
      $('meta[name="theme-color"]').attr('content', color);
    }
    $('#themeMessage').text('Theme preset saved on this device.');
  });

  $('#resetTheme').on('click', function () {
    sv('customBg', DEFAULT_BG);
    $('#customBg').val(DEFAULT_BG);
    $('#colorValue').text(DEFAULT_BG);
    $('.preset').attr('aria-pressed', 'false').removeClass('on');
    $('.preset[data-preset="default"]').attr('aria-pressed', 'true').addClass('on');
    if (($('html').attr('data-theme') || 'light') === 'light') {
      setCustomBg(DEFAULT_BG);
      $('meta[name="theme-color"]').attr('content', DEFAULT_BG);
    }
    $('#themeMessage').text('Default theme preset restored.');
  });

  // ---------------------------------------------------------------------------
  // Subjects by grade (Junior High School and Senior High School)
  // ---------------------------------------------------------------------------

  // Subject names stay in English (as used by the curriculum); only the
  // surrounding labels switch language.
  var SUBJECT_ICONS = {
    'English': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16"/><path d="M4 9h10"/><path d="M4 13h16"/><path d="M4 17h10"/></svg>',
    'Mathematics': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 6h14"/><path d="M7 12h10"/><path d="M12 6v12"/><path d="M7 18h10"/></svg>',
    'Filipino': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h9a2 2 0 0 1 2 2v14l-4-2-4 2V6a2 2 0 0 1 2-2Z"/><path d="M9 8h4"/></svg>',
    'Science': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6"/><path d="M10 9V3h4v6l4.2 7.3A1 1 0 0 1 17.3 18H6.7a1 1 0 0 1-.9-1.7L10 9Z"/><path d="M8.5 13h7"/></svg>',
    'Personal Development': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3"/><path d="M5 20a7 7 0 0 1 14 0"/><path d="M18.5 8.5v3M17 10h3"/></svg>',
    'Practical Research': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/><path d="M8.5 10.5h4M10.5 8.5v4"/></svg>',
    'KomPan': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 10h8M8 14h5"/><path d="M20 14a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2Z"/></svg>',
    'GenMath': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4z"/><path d="M16.5 13v7M13 16.5h7"/></svg>',
    'Stats and Prob': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16"/><path d="M7 16V9"/><path d="M12 16V5"/><path d="M17 16v-7"/></svg>',
    'Earth Science': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M3.5 12h17"/><path d="M12 4c2.5 2.2 4 4.9 4 8s-1.5 5.8-4 8c-2.5-2.2-4-4.9-4-8s1.5-5.8 4-8Z"/></svg>',
    'MIL': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="14" height="14" rx="2"/><path d="m17 9 4-2v10l-4-2z"/><path d="m9 9 4 3-4 3z"/></svg>',
    '21st Lit': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h10A2.5 2.5 0 0 1 17.5 7v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z"/><path d="M7.5 17h10"/></svg>',
    'UCSP': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2"/><path d="M17 13a4 4 0 0 1 4 4"/></svg>',
    'Oral Communication': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M19 11a7 7 0 0 1-14 0"/><path d="M12 18v3"/></svg>',
    'Reading & Writing Skills': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4 20 10"/><path d="m13 5 6 6-8 8H5v-6z"/></svg>',
    'Philosophy': '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M8.5 14c-1.6-1.2-2.5-3-2.5-5a6 6 0 1 1 12 0c0 2-0.9 3.8-2.5 5-.7.5-1 1.1-1 2h-5c0-.9-.3-1.5-1-2Z"/></svg>'
  };

  function subjectIcon(name) {
    return SUBJECT_ICONS[name] || '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></svg>';
  }

  var SUBJECT_GROUPS = [
    {
      key: 'jhs',
      titleKey: 'jhsTitle',
      grades: [7, 8, 9, 10],
      subjects: [
        ['English', 'book'],
        ['Mathematics', 'math'],
        ['Filipino', 'lang'],
        ['Science', 'science']
      ]
    },
    {
      key: 'shs',
      titleKey: 'shsTitle',
      grades: [11, 12],
      subjects: [
        ['Personal Development', 'growth'],
        ['Practical Research', 'research'],
        ['KomPan', 'comm'],
        ['GenMath', 'math'],
        ['Stats and Prob', 'stats'],
        ['Earth Science', 'earth'],
        ['MIL', 'media'],
        ['21st Lit', 'lit'],
        ['UCSP', 'people'],
        ['Oral Communication', 'speech'],
        ['Reading & Writing Skills', 'write'],
        ['Philosophy', 'think']
      ]
    }
  ];

  var selectedGrade = { jhs: 7, shs: 11 };

  function renderNoteChips() {
    var $c = $('#chips').empty();
    if (!$c.length) return;
    $c.append($('<button class="btn sec sm" type="button" data-f="all" aria-pressed="true">All</button>'));
    var names = [];
    $.each(SUBJECT_GROUPS, function (_, g) {
      $.each(g.subjects, function (_, s) { if (names.indexOf(s[0]) < 0) names.push(s[0]); });
    });
    $.each(names, function (_, n) {
      $c.append($('<button class="btn sec sm" type="button">').attr('data-f', n).attr('aria-pressed', 'false').text(n));
    });
  }

  var SUBJECT_COLORS = {
    'English':'#3B82F6','Mathematics':'#10B981','Filipino':'#F59E0B','Science':'#8B5CF6',
    'Personal Development':'#EC4899','Practical Research':'#14B8A6','KomPan':'#F97316','GenMath':'#22C55E',
    'Stats and Prob':'#06B6D4','Earth Science':'#84CC16','MIL':'#6366F1','21st Lit':'#EAB308',
    'UCSP':'#EF4444','Oral Communication':'#0EA5E9','Reading & Writing Skills':'#A855F7','Philosophy':'#64748B'
  };

  function buildSubjects(host) {
    var $host = $(host).empty();
    if (!$host.length) return;

    $.each(SUBJECT_GROUPS, function (_, g) {
      var activeGrade = selectedGrade[g.key];
      var $group = $('<div class="subj-group">').attr('data-group', g.key);

      var $head = $('<div class="subj-group-head">');
      $head.append(
        $('<div class="subj-group-copy">').append(
          $('<p class="subj-kicker">').text(g.key === 'jhs' ? 'Junior High' : 'Senior High'),
          $('<h2 class="subj-h">').text(T[lang][g.titleKey])
        )
      );
      $head.append($('<span class="subj-count">').text(g.subjects.length + ' ' + (lang === 'fil' ? 'subject' : 'subjects')));
      $group.append($head);

      var $chips = $('<div class="grade-chips" role="group">').attr('aria-label', T[lang][g.titleKey]);
      $.each(g.grades, function (__, grade) {
        var on = selectedGrade[g.key] === grade;
        $chips.append(
          $('<button type="button" class="chip">')
            .attr('data-group', g.key)
            .attr('data-grade', grade)
            .attr('aria-pressed', on ? 'true' : 'false')
            .toggleClass('on', on)
            .append(document.createTextNode(T[lang].gradeLabel + ' ' + grade))
        );
      });
      $group.append($chips);

      var $meta = $('<p class="subj-meta">').text((lang === 'fil' ? 'Pinapakita ang Grade ' : 'Showing Grade ') + activeGrade);
      $group.append($meta);

      var $list = $('<ul class="subj-list">');
      $.each(g.subjects, function (i, s) {
        var color = SUBJECT_COLORS[s[0]] || '#3B82F6';
        $list.append(
          $('<li class="subj-card">').append(
            $('<div class="subj-card-top">').append(
              $('<span class="subj-ico" aria-hidden="true">').css({ color: color, background: color + '1A', borderColor: color + '55' }).html(subjectIcon(s[0]))
            ),
            $('<span class="subj-name">').text(s[0])
          )
        );
      });
      $group.append($list);
      $host.append($group);
    });
  }

  function renderSubjectsAll() {
    buildSubjects('#subjPub');
    buildSubjects('#subjApp');
  }

  $(document).on('click', '.chip[data-grade]', function () {
    var group = String($(this).attr('data-group'));
    var grade = parseInt($(this).attr('data-grade'), 10);
    if (!selectedGrade.hasOwnProperty(group) || !isFinite(grade)) return;
    selectedGrade[group] = grade;
    renderSubjectsAll();
  });

  // ---------------------------------------------------------------------------
  // Routing and rendering
  // ---------------------------------------------------------------------------

  function labelTables() {
    $('table').each(function () {
      var heads = [];
      $(this).find('thead th').each(function () { heads.push($.trim($(this).text())); });
      $(this).find('tbody tr').each(function () {
        $(this).find('td').each(function (i) { if (heads[i]) $(this).attr('data-label', heads[i]); });
      });
    });
  }

  function route() {
    if (!user) {
      var rawHash = (location.hash || '');
      var h = rawHash.slice(1).toLowerCase();
      var pv = { guide: 'pg', features: 'pf', tips: 'pb', schools: 'ps', login: 'pauth', signin: 'pauth', register: 'pauth', admin: 'pauth', 'verify-email': 'pauth' };
      var hKey = h.indexOf('verify-email') === 0 ? 'verify-email' : h;
      $('#phome, #pg, #pf, #pb, #ps, #pauth').prop('hidden', true);
      var page = pv[hKey] || 'phome';
      $('#' + page).prop('hidden', false);
      $('.pnav a').removeClass('on').filter('[href="#' + (pv[hKey] ? hKey : 'home') + '"], [href="#' + hKey + '"]').addClass('on');

      if (page === 'pauth') {
        if (hKey === 'verify-email') {
          adminMode = false;
          // handleVerifyEmailLink() will set state and submit the code.
        } else if (h === 'register') {
          adminMode = false;
          setAuthMode('register');
          $('#em, #pw, #nm, #vcode, #rcode, #npw').val('');
        } else if (h === 'admin') {
          adminMode = true;
          setAuthMode('login');
          $('#em, #pw, #nm, #vcode, #rcode, #npw').val('');
          $('#lerr').text('');
          $('#authNotice').text('').prop('hidden', true);
        } else {
          adminMode = false;
          setAuthMode('login');
          $('#em, #pw, #nm, #vcode, #rcode, #npw').val('');
        }
        window.setTimeout(function () {
          var $first = $('#pauth').find('input:visible').first();
          if ($first.length) $first.trigger('focus');
        }, 0);
      } else {
        adminMode = false;
      }
      window.scrollTo(0, 0);

      if (hKey === 'verify-email') {
        handleVerifyEmailLink();
      }
      return;
    }

    closeMore();

    var requested = location.hash.slice(1);
    if (VIEWS.indexOf(requested) < 0 || !canView(requested)) requested = 'home';
    var h = VIEW_ALIASES[requested] || requested;

    $('.view').prop('hidden', true);
    $('#v-' + h).prop('hidden', false);

    var printable = ['notes','plan','quiz','classes','team','progress'];
    var isAdmin = user && user.role === 'school_admin';
    $('#prn').prop('hidden', isAdmin || printable.indexOf(h) < 0);

    $('.side-links a')
      .removeClass('on')
      .removeAttr('aria-current')
      .filter('[href="#' + requested + '"]')
      .addClass('on')
      .attr('aria-current', 'page');

    var primaryTab = $('.mbnav .side-links a[href="#' + requested + '"]').length > 0;
    $('#mmoreBtn').toggleClass('on', !primaryTab);

    if (h !== 'quiz') {
      clearInterval(tm);
      $('#play, #end').prop('hidden', true);
      $('#intro').prop('hidden', false);
    }

    if (h === 'home') { homeStats(); loadAdminDashboard(); }

    if (h === 'inbox') inbox();
    if (h === 'teach') sent();
    if (h === 'watch') watch();
    if (requested === 'people') {
      $('#watchTitle').text('People');
      $('#watchSub').text('Search, filter, and review registered users.');
      $('#userSectionTitle').text('People');
      $('#eventsSectionTitle').text('Recent activity');
      $('#peopleTools').prop('hidden', false);
      $('#peopleRole').val(PEOPLE_FILTER.role || 'all');
      $('#peopleSearch').val(PEOPLE_FILTER.q || '');
      $('#peopleSort').val(PEOPLE_FILTER.sort || 'name');
    } else if (requested === 'activity') {
      $('#watchTitle').text('Activity');
      $('#watchSub').text('Sign-ins and school activity in one place.');
      $('#userSectionTitle').text('Registered users');
      $('#eventsSectionTitle').text('Activity log');
    } else if (h === 'watch') {
      $('#watchTitle').text('Live monitoring');
      $('#watchSub').text('See who signs in and what is happening across the school.');
      $('#userSectionTitle').text('Registered users');
      $('#eventsSectionTitle').text('Live activity');
    }

    labelTables();
    setTimeout(labelTables, 400);
    window.scrollTo(0, 0);
  }

  var NAV_ICONS = {
    home: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.8V21h13V9.8"/></svg>',
    people: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="3.5"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    classes: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7h18v10H3z"/><path d="M7 7V5h10v2"/></svg>',
    subjects: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 5h10a2 2 0 0 1 2 2v12H6a2 2 0 0 0-2 2V5Z"/><path d="M6 19h10"/></svg>',
    content: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h5"/><path d="M9 13h6M9 17h6"/></svg>',
    activity: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 12h-4l-3 8-6-16-3 8H2"/></svg>',
    inbox: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v7"/><path d="m22 13-4 6H6l-4-6"/><path d="M6 10h.01M12 10h.01M18 10h.01"/></svg>',
    teach: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19h16"/><path d="M6 17V7l6-3 6 3v10"/></svg>',
    quiz: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.8 2.8 0 0 1 5.1 1.5c0 1.8-2.6 2.2-2.6 4"/><path d="M12 17h.01"/></svg>',
    notes: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 3h14v18H5z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    cards: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 9h8"/></svg>',
    plan: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 2v4M16 2v4M3 9h18"/><rect x="3" y="4" width="18" height="18" rx="2"/></svg>',
    team: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    progress: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 3v18h18"/><path d="m7 14 3-3 3 3 5-7"/></svg>',
    announcements: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 11v2a2 2 0 0 0 2 2h2l3 5V6L7 11H5a2 2 0 0 0-2 2Z"/><path d="M15 9a3 3 0 0 1 0 6"/><path d="M18 6a7 7 0 0 1 0 12"/></svg>',
    settings: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1 1 0 0 0 .2 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1 1 0 0 0-1.8.2 1 1 0 0 0-.2.6V21a2 2 0 0 1-4 0v-.1a1 1 0 0 0-1.8-.2 1 1 0 0 0-1.8-.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1 1 0 0 0-.2-1.8 1 1 0 0 0-.6-.2H3a2 2 0 0 1 0-4h.1a1 1 0 0 0 .2-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1 1 0 0 0 1.8-.2 1 1 0 0 0 .2-.6V3a2 2 0 0 1 4 0v.1a1 1 0 0 0 1.8.2 1 1 0 0 0 1.8.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1 1 0 0 0 .2 1.8 1 1 0 0 0 .6.2H21a2 2 0 0 1 0 4h-.1a1 1 0 0 0-.6.2Z"/></svg>'
  };

  function navIcon(key) { return NAV_ICONS[key] || NAV_ICONS.home; }

  function navConfig(role) {
    if (role === 'school_admin') {
      return [
        { heading: 'School', items: [
          { href: '#home', label: 'Dashboard', icon: 'home' },
          { href: '#people', label: 'People', icon: 'people' },
          { href: '#classes', label: 'Classes', icon: 'classes' },
          { href: '#subjects', label: 'Subjects', icon: 'subjects' }
        ]},
        { heading: 'Management', items: [
          { href: '#content', label: 'Content', icon: 'content' },
          { href: '#activity', label: 'Activity', icon: 'activity' },
          { href: '#settings', label: 'Settings', icon: 'settings' }
        ]}
      ];
    }
    if (role === 'teacher') {
      return [
        { heading: 'Teaching', items: [
          { href: '#home', label: 'Dashboard', icon: 'home' },
          { href: '#classes', label: 'Classes', icon: 'classes' },
          { href: '#teach', label: 'Lessons and activities', icon: 'teach' },
          { href: '#quiz', label: 'Quizzes', icon: 'quiz' },
          { href: '#notes', label: 'Notes', icon: 'notes' }
        ]},
        { heading: 'Workspace', items: [
          { href: '#inbox', label: 'Inbox', icon: 'inbox', badge: true },
          { href: '#settings', label: 'Settings', icon: 'settings' }
        ]}
      ];
    }
    if (role === 'parent') {
      return [
        { heading: 'Family', items: [
          { href: '#home', label: 'Overview', icon: 'home' },
          { href: '#progress', label: "Child's progress", icon: 'progress' },
          { href: '#announcements', label: 'Announcements', icon: 'announcements', badge: true },
          { href: '#settings', label: 'Settings', icon: 'settings' }
        ]}
      ];
    }
    // student (default)
    return [
      { heading: 'Learning', items: [
        { href: '#home', label: 'Home', icon: 'home' },
        { href: '#inbox', label: 'Inbox', icon: 'inbox', badge: true },
        { href: '#classes', label: 'Classes', icon: 'classes' }
      ]},
      { heading: 'Study', items: [
        { href: '#quiz', label: 'Quizzes', icon: 'quiz' },
        { href: '#cards', label: 'Flashcards', icon: 'cards' },
        { href: '#notes', label: 'Notes', icon: 'notes' },
        { href: '#plan', label: 'Study plan', icon: 'plan' }
      ]},
      { heading: 'Workspace', items: [
        { href: '#team', label: 'Group projects', icon: 'team' },
        { href: '#settings', label: 'Settings', icon: 'settings' }
      ]}
    ];
  }

  function navCollapsed() { return ld('navcol', {}); }
  function setNavCollapsed(key, val) { var s = navCollapsed(); s[key] = !!val; st('navcol', s); }

  // Top bar: profile menu, notifications, page search
  $('#profileBtn').on('click', function (e) {
    e.stopPropagation();
    var open = $('#profilePop').prop('hidden');
    $('#profilePop').prop('hidden', !open);
    $('#profileBtn').attr('aria-expanded', open ? 'true' : 'false');
    $('#notifPop').prop('hidden', true);
  });

  $(document).on('click', function (e) {
    if (!$(e.target).closest('#profileMenu').length) {
      $('#profilePop').prop('hidden', true);
      $('#profileBtn').attr('aria-expanded', 'false');
    }
    if (!$(e.target).closest('#notifWrap').length) {
      $('#notifPop').prop('hidden', true);
      $('#notifBtn').attr('aria-expanded', 'false');
    }
  });

  // simple notifications popover
  if (!$('#notifWrap').length) {
    $('#notifBtn').wrap('<div id="notifWrap" class="notif-wrap"></div>');
    $('#notifWrap').append('<div id="notifPop" class="notif-pop" hidden><div class="notif-pop-head"><strong>Notifications</strong><a href="#inbox" id="notifOpenInbox">Open inbox</a></div><ul id="notifList" class="notif-list"></ul></div>');
  }

  function renderNotifs() {
    var items = (ld('feed', []) || []).slice().reverse().slice(0, 5);
    var $l = $('#notifList').empty();
    if (!items.length) { $l.append('<li class="muted" style="padding:12px 0">No notifications yet.</li>'); return; }
    $.each(items, function (_, it) {
      $l.append($('<li>').append($('<span class="notif-title">').text(it.title || it.kind || 'Update'), $('<span class="notif-meta">').text(it.when || it.className || '')));
    });
  }

  $('#notifBtn').on('click', function (e) {
    e.stopPropagation();
    if (!user) return;
    renderNotifs();
    var open = $('#notifPop').prop('hidden');
    $('#notifPop').prop('hidden', !open);
    $('#notifBtn').attr('aria-expanded', open ? 'true' : 'false');
    $('#profilePop').prop('hidden', true);
    $('#profileBtn').attr('aria-expanded', 'false');
  });
  $(document).on('click', '#notifOpenInbox', function () { $('#notifPop').prop('hidden', true); });

  // page search (filters visible rows/cards/lists in current view)
  function applyPageSearch() {
    var q = String($('#pageSearch').val() || '').trim().toLowerCase();
    var $view = $('.view:visible');
    if (!$view.length) return;
    var $targets = $view.find('tbody tr, .list > li, .subj-card, .qcard, .card.note, .stat-card, .fc4 > div');
    if (!q) { $targets.show(); $view.find('[data-search-empty]').remove(); return; }
    $targets.each(function () {
      var txt = $(this).text().toLowerCase();
      $(this).toggle(txt.indexOf(q) > -1);
    });
  }
  $('#pageSearch').on('input', applyPageSearch);
  $(window).on('hashchange', function () { $('#pageSearch').val(''); });

  function renderSideNav() {
    var role = user ? user.role : 'student';
    var groups = navConfig(role);
    var collapsed = navCollapsed();
    var $nav = $('#sideNav').empty();
    var $mob = $('#mobileNav').empty();

    $.each(groups, function (gi, g) {
      var key = role + ':' + g.heading;
      var isCol = !!collapsed[key];
      var $group = $('<div class="nav-group">').toggleClass('is-collapsed', isCol);
      var $head = $('<button type="button" class="nav-group-head">')
        .attr('aria-expanded', isCol ? 'false' : 'true')
        .append($('<span class="nav-group-title">').text(g.heading))
        .append($('<span class="nav-group-caret" aria-hidden="true">').text(isCol ? '▸' : '▾'));
      var $links = $('<div class="side-links">').prop('hidden', isCol);

      $.each(g.items, function (_, item) {
        var $a = $('<a>').attr('href', item.href).append($('<span class="nav-ico" aria-hidden="true">').html(navIcon(item.icon)));
        $a.append($('<span class="nav-label">').text(item.label));
        if (item.badge) $a.append($('<span class="bdg" id="bdg" hidden>0</span>'));
        $links.append($a);
      });

      $head.on('click', function () {
        var now = $group.hasClass('is-collapsed');
        $group.toggleClass('is-collapsed', !now);
        $links.prop('hidden', !now);
        $head.attr('aria-expanded', now ? 'true' : 'false');
        $head.find('.nav-group-caret').text(now ? '▾' : '▸');
        setNavCollapsed(key, !now);
      });

      $group.append($head, $links);
      $nav.append($group);

      // mobile mirror (no collapse complexity, just grouped)
      var $mg = $('<section class="mgroup">');
      $mg.append($('<h3>').text(g.heading));
      var $ml = $('<div class="side-links">');
      $.each(g.items, function (_, item) {
        var $a = $('<a>').attr('href', item.href).append($('<span class="nav-ico" aria-hidden="true">').html(navIcon(item.icon)));
        $a.append($('<span class="nav-label">').text(item.label));
        if (item.badge) $a.append($('<span class="bdg">').attr('data-badge-mirror', '1').prop('hidden', true).text('0'));
        $ml.append($a);
      });
      $mg.append($ml);
      $mob.append($mg);
    });

    // no duplicate account card in more sheet
  }

  function render() {
    $('body').toggleClass('in', !!user);
    $('#pub, #goin, #pnav').prop('hidden', !!user);
    $('#app, #say').prop('hidden', !user);
    $('#headerControls').prop('hidden', !!user);
    $('#profileMenu').prop('hidden', !user);
    $('#topSearchWrap').prop('hidden', !user);
    $('#out').prop('hidden', !user);
    $('#notifBtn').prop('hidden', !user);
    // The Admin button is only for signed-out visitors. Once signed in, hide it.
    $('#adminBtn')
      .prop('hidden', !!user)
      .attr('title', 'School administrator sign-in');

    if (user) {
      var hr = new Date().getHours();
      var par = user.role === 'parent';
      var isStudent = user.role === 'student';

      $('#who').text(user.name);
      $('#whoRole').text(roleLabel(user.role));
      $('#profileBtnLabel').text(user.name || 'Account');
      $('#topAvatar').text((user.name || 'U').charAt(0).toUpperCase());
      $('#menuAvatar').contents().first()[0].textContent = (user.name || 'U').charAt(0).toUpperCase();
      $('#out').prop('hidden', false);
      $('#createQuizLink').prop('hidden', !(user.role === 'teacher'));
      $('#settingsName').text(user.name);
      $('#settingsRole').text(roleLabel(user.role));
      $('#settingsAvatar').text((user.name || 'U').charAt(0).toUpperCase());

      renderSideNav();

      $('.side-links a').each(function () {
        var view = String($(this).attr('href') || '').replace(/^#/, '');
        $(this).prop('hidden', !canView(view));
      });

      $('.mgroup').each(function () {
        $(this).prop('hidden', !$(this).find('.side-links a:not([hidden])').length);
      });

      var isAdmin = user.role === 'school_admin';
      $('#jn').prop('hidden', !isStudent);
      $('#joinClassPanel').prop('hidden', !isStudent);
      $('#createClassPanel').prop('hidden', !(user.role === 'teacher' || user.role === 'school_admin'));
      $('#classCodePanel').prop('hidden', !(user.role === 'teacher' || user.role === 'school_admin'));
      $('#conth, .cont').prop('hidden', par || isAdmin);
      $('#pnote').prop('hidden', !par);
      $('#due input').prop('disabled', !isStudent);

      $('#adminDash').prop('hidden', !isAdmin);
      $('#defaultDash').prop('hidden', isAdmin);
      $('#homeKicker').text(isAdmin ? 'Administration' : 'Workspace');
      $('#homeSub').text(isAdmin ? 'Manage your school, people, and classes from one place.' : (par ? 'Read-only access to your child’s school information and updates.' : 'Your classes, learning tools, and progress in one place.'));

      $('#hello').text((hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + ', ' + user.name);

      renderDemoClasses();
      homeCards();
      if (isAdmin) loadAdminDashboard();
      badge();
      route();
    } else {
      $('#settingsName').text('Guest');
      $('#settingsRole').text('');
      $('#settingsAvatar').text('G');
      $('#who').text('Guest');
      $('#whoRole').text('Not signed in');
      $('#profileBtnLabel').text('Menu');
      $('#topAvatar').text('G');
      if ($('#menuAvatar').length) $('#menuAvatar').contents().first()[0].textContent = 'G';
      $('#profilePop').prop('hidden', true);
      $('#profileBtn').attr('aria-expanded', 'false');
      closeMore();
      clearInterval(tm);
      route();
      window.scrollTo(0, 0);
    }
  }

  // ---------------------------------------------------------------------------
  // API data (classes, tasks, notes)
  // ---------------------------------------------------------------------------

  function loadData() {
    if (DEMO) return;

    call('GET', '/classes').done(function (rows) {
      var $b = $('#v-classes tbody').empty();
      var classesById = {};
      var $sel = $('#tcls').empty();
      var $sub = $('#exsub').empty();
      var $code = $('#codeClass').empty();

      $.each(rows, function (_, c) {
        classesById[c.id] = c.name;

        $b.append(
          $('<tr>').append(
            $('<td>').text(c.name),
            $('<td>').text(c.section || 'Main'),
            $('<td>').text(c.teacher || 'Assigned teacher'),
            $('<td>').text('Not available')
          )
        );

        $sel.append($('<option>').val(c.id).text(c.name));
        $sub.append($('<option>').text(c.name));
        $code.append($('<option>').val(c.id).text(c.name));
      });

      if (!rows.length) {
        $b.append($('<tr>').append($('<td colspan="4">').text('No classes yet. Enter a class code on Home to join one.')));
        $sel.append($('<option>').val('').text('No classes yet'));
        $sub.append($('<option>').text('Your class'));
        $code.append($('<option>').val('').text('No classes yet'));
      }

      call('GET', '/tasks').done(function (tasks) {
        var $u = $('#due').empty();
        var saved = ld('due', []);

        $.each(tasks, function (idx, task) {
          var $c = $('<input type="checkbox">')
            .prop('checked', !!saved[idx])
            .data('id', task.id)
            .prop('disabled', !(user && user.role === 'student'));

          var dueText = task.dueAt ? ' · due ' + new Date(task.dueAt).toLocaleDateString() : '';

          $u.append(
            $('<li>').append(
              $('<label>').append(
                $c,
                $('<span>').text((classesById[task.classId] || 'Class') + ': ' + task.title + dueText)
              )
            )
          );
        });

        if (!tasks.length) {
          $u.append(
            $('<li>').text(user && user.role === 'parent'
              ? 'Linked student tasks appear in parent progress.'
              : user && user.role === 'student'
                ? 'No assigned tasks yet.'
                : 'No class tasks yet.')
          );
        }

        homeStats();
      });
    });

    call('GET', '/notes')
      .done(function (rows) {
        renderNotes(rows);
        $('#noteMessage').text('');
      })
      .fail(function () {
        renderNotes(ld('offline-notes', []));
        $('#noteMessage').css('color', 'var(--bad)').text(
          'Could not load notes from the service. Showing notes saved on this device.'
        );
      });
  }

  // ---------------------------------------------------------------------------
  // Start up
  // ---------------------------------------------------------------------------

  $(window).on('hashchange', route);

  applyTheme(ld('theme', 'dark'));
  applySet();
  team();
  guide();
  card();

  $('#pts').text(best);

  $.each(ld('due', []), function (k, v) {
    $('#due input').eq(k).prop('checked', !!v);
  });
  countDue();

  applySavedNotes();
  renderNotes(ld('notes', []));

  if (ld('lite', false)) {
    applyLite(true);
  }

  setAuthMode('login');
  renderSubjectsAll();
  renderNoteChips();

  if (ld('lang', 'en') === 'fil') {
    lang = 'fil';
    applyLang();
  }

  if (DEMO) {
    try {
      localStorage.removeItem('pluma.user');
      user = normalizeUser(JSON.parse(sessionStorage.getItem(DEMO_SESSION_KEY) || 'null'));
    } catch (e) {
      user = null;
    }

    // The ordinary-user experience is the standard, so an admin session is
    // never restored automatically: after a reload the browser is back to a
    // normal user and the admin must sign in again.
    if (user && user.role === 'school_admin') {
      user = null;
      sv('user', null);
    }

    render();
  } else if (sessionStorage.getItem('pluma.access-token') || sessionStorage.getItem('pluma.refresh-token')) {
    call('GET', '/me')
      .done(function (r) {
        user = normalizeUser({ name: r.name, role: r.role });
        render();
        loadData();
      })
      .fail(function (x) {
        user = null;
        if (x.status === 0) {
          $('#authNotice').text(m('serviceDown'));
        }
        render();
      });
  } else {
    user = null;
    render();
  }
});
