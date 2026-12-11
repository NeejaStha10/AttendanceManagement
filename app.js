const path = require('node:path');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const express = require('express');
const session = require('express-session');
const { createStore } = require('./data/store');
const {
  accountConflict,
  calculatePercentage,
  isValidDate,
  isValidStatus,
  newId,
  normalized
} = require('./lib/domain');

const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'attendance.json');

function createApp(options = {}) {
  const store = createStore(options.dataFile || DATA_FILE);
  const app = express();
  const sessionSecret = options.sessionSecret || process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.use(express.urlencoded({ extended: true, limit: '32kb' }));
  app.use(session({
    name: 'college-attendance.sid',
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 4 }
  }));
  app.use('/public', express.static(path.join(__dirname, 'public')));

  app.use((req, res, next) => {
    if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(24).toString('hex');
    res.locals.csrfToken = req.session.csrfToken;
    res.locals.currentUser = req.session.user || null;
    res.locals.roleName = req.session.user ? req.session.user.role[0].toUpperCase() + req.session.user.role.slice(1) : '';
    next();
  });

  function renderPage(res, content, title, locals = {}, status = 200) {
    return res.status(status).render('layout', {
      content, title, error: '', notice: '', username: '',
      classes: [], students: [], teachers: [], sessions: [], records: [], statuses: {},
      ...locals
    });
  }

  function requireRole(...roles) {
    return (req, res, next) => {
      if (!req.session.user) return res.redirect('/login');
      if (!roles.includes(req.session.user.role)) {
        return renderPage(res, 'pages/error', 'Access denied', {
          message: 'Your account does not have permission to open this page.'
        }, 403);
      }
      next();
    };
  }

  function requireCsrf(req, res, next) {
    const submitted = req.body && req.body._csrf;
    const expected = req.session.csrfToken;
    const valid = typeof submitted === 'string' && typeof expected === 'string' &&
      submitted.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(submitted), Buffer.from(expected));
    if (!valid) {
      return renderPage(res, 'pages/error', 'Form expired', {
        message: 'This form has expired or is invalid. Go back, reload the page, and try again.'
      }, 403);
    }
    next();
  }

  function dashboardPath(role) {
    return role === 'admin' ? '/admin' : role === 'teacher' ? '/teacher' : '/student';
  }

  function classLabel(data, classId) {
    const classSection = data.classes.find((item) => item.id === classId);
    return classSection ? `${classSection.className} / Section ${classSection.section}` : 'Class no longer available';
  }

  function activeClasses(data) {
    return data.classes.slice().sort((a, b) =>
      `${a.className} ${a.section}`.localeCompare(`${b.className} ${b.section}`)
    );
  }

  function findAccountForRecord(data, record) {
    return data.accounts.find((account) => account.id === record.accountId);
  }

  function invalid(res, content, title, message, locals = {}) {
    return renderPage(res, content, title, { ...locals, error: message }, 400);
  }

  function lookupNotice(req) {
    const notices = {
      studentAdded: 'Student added and login account created.',
      studentUpdated: 'Student information updated.',
      studentRemoved: 'Student removed from active lists; attendance history was kept.',
      teacherAdded: 'Teacher added and login account created.',
      teacherUpdated: 'Teacher information updated.',
      teacherRemoved: 'Teacher removed from active lists; attendance history was kept.',
      classAdded: 'Class and section created.',
      classUpdated: 'Class and section updated.',
      attendanceSaved: 'Attendance saved successfully.',
      attendanceUpdated: 'Attendance changes saved successfully.'
    };
    return notices[req.query.notice] || '';
  }

  app.get('/', (req, res) => res.redirect(req.session.user ? dashboardPath(req.session.user.role) : '/login'));
  app.get('/login', (req, res) => {
    if (req.session.user) return res.redirect(dashboardPath(req.session.user.role));
    return renderPage(res, 'pages/login', 'Sign in');
  });

  app.post('/login', requireCsrf, async (req, res, next) => {
    try {
      const username = String(req.body.username || '').trim();
      const password = typeof req.body.password === 'string' ? req.body.password : '';
      const data = await store.read();
      const account = data.accounts.find((item) => item.active &&
        (normalized(item.username) === normalized(username) || normalized(item.email) === normalized(username)));
      const valid = account && await bcrypt.compare(password, account.passwordHash);
      if (!valid) {
        return renderPage(res, 'pages/login', 'Sign in', {
          error: 'The username/email or password is incorrect.',
          username
        }, 401);
      }

      const profile = account.role === 'admin'
        ? { name: 'System Administrator' }
        : account.role === 'teacher'
          ? data.teachers.find((teacher) => teacher.id === account.linkedId)
          : data.students.find((student) => student.id === account.linkedId);
      if (!profile || profile.active === false) {
        return renderPage(res, 'pages/login', 'Sign in', {
          error: 'This account is no longer active.',
          username
        }, 401);
      }

      await new Promise((resolve, reject) => {
        req.session.regenerate((error) => error ? reject(error) : resolve());
      });
      req.session.user = { accountId: account.id, id: account.linkedId, role: account.role, name: profile.name };
      req.session.csrfToken = crypto.randomBytes(24).toString('hex');
      return res.redirect(dashboardPath(account.role));
    } catch (error) {
      next(error);
    }
  });

  app.post('/logout', requireCsrf, (req, res, next) => {
    req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie('college-attendance.sid');
      res.redirect('/login');
    });
  });

  app.get('/dashboard', (req, res) => req.session.user
    ? res.redirect(dashboardPath(req.session.user.role))
    : res.redirect('/login'));

  app.get('/admin', requireRole('admin'), async (req, res, next) => {
    try {
      const data = await store.read();
      return renderPage(res, 'pages/admin-dashboard', 'Admin dashboard', {
        metrics: {
          students: data.students.filter((student) => student.active).length,
          teachers: data.teachers.filter((teacher) => teacher.active).length,
          classes: data.classes.length,
          sessions: data.sessions.length
        }
      });
    } catch (error) { next(error); }
  });

  app.get('/admin/students', requireRole('admin'), async (req, res, next) => {
    try {
      const data = await store.read();
      const students = data.students.filter((student) => student.active)
        .sort((a, b) => a.studentId.localeCompare(b.studentId))
        .map((student) => {
          const account = findAccountForRecord(data, student);
          return { ...student, username: account ? account.username : '', classLabel: classLabel(data, student.classId) };
        });
      return renderPage(res, 'pages/admin-students', 'Student management', { students, notice: lookupNotice(req) });
    } catch (error) { next(error); }
  });

  app.get('/admin/students/new', requireRole('admin'), async (req, res, next) => {
    try {
      const data = await store.read();
      return renderPage(res, 'pages/student-form', 'Add student', { student: {}, classes: activeClasses(data), isEdit: false });
    } catch (error) { next(error); }
  });

  app.post('/admin/students', requireRole('admin'), requireCsrf, async (req, res, next) => {
    try {
      const studentId = String(req.body.studentId || '').trim();
      const name = String(req.body.name || '').trim();
      const classId = String(req.body.classId || '');
      const username = String(req.body.username || '').trim();
      const email = String(req.body.email || '').trim();
      const password = typeof req.body.password === 'string' ? req.body.password : '';
      const data = await store.read();
      const form = { studentId, name, classId, username, email };
      const problem = !studentId || !name || !classId || !username || !email || !password
        ? 'Complete every required field.'
        : !data.classes.some((item) => item.id === classId)
          ? 'Choose an existing class and section.'
          : data.students.some((student) => normalized(student.studentId) === normalized(studentId))
            ? 'That student ID is already in use.'
            : accountConflict(data.accounts, username, email)
              ? 'That username or email is already in use.'
              : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
                ? 'Enter a valid email address.'
                : password.length < 8
                  ? 'The initial password must be at least 8 characters.'
                  : '';
      if (problem) return invalid(res, 'pages/student-form', 'Add student', problem, { student: form, classes: activeClasses(data), isEdit: false });

      const accountId = newId('account');
      const passwordHash = await bcrypt.hash(password, 10);
      await store.update((current) => {
        const id = newId('student');
        current.students.push({ id, studentId, name, classId, accountId, active: true });
        current.accounts.push({ id: accountId, username, email, passwordHash, role: 'student', linkedId: id, active: true });
      });
      return res.redirect('/admin/students?notice=studentAdded');
    } catch (error) { next(error); }
  });

  app.get('/admin/students/:id/edit', requireRole('admin'), async (req, res, next) => {
    try {
      const data = await store.read();
      const student = data.students.find((item) => item.id === req.params.id && item.active);
      if (!student) return renderPage(res, 'pages/error', 'Student not found', { message: 'The student was not found.' }, 404);
      const account = findAccountForRecord(data, student);
      return renderPage(res, 'pages/student-form', 'Edit student', {
        student: { ...student, username: account.username, email: account.email },
        classes: activeClasses(data),
        isEdit: true
      });
    } catch (error) { next(error); }
  });

  app.post('/admin/students/:id/edit', requireRole('admin'), requireCsrf, async (req, res, next) => {
    try {
      const data = await store.read();
      const student = data.students.find((item) => item.id === req.params.id && item.active);
      if (!student) return renderPage(res, 'pages/error', 'Student not found', { message: 'The student was not found.' }, 404);
      const account = findAccountForRecord(data, student);
      const form = {
        ...student,
        studentId: String(req.body.studentId || '').trim(),
        name: String(req.body.name || '').trim(),
        classId: String(req.body.classId || ''),
        username: String(req.body.username || '').trim(),
        email: String(req.body.email || '').trim()
      };
      const problem = !form.studentId || !form.name || !form.classId || !form.username || !form.email
        ? 'Complete every required field.'
        : !data.classes.some((item) => item.id === form.classId)
          ? 'Choose an existing class and section.'
          : data.students.some((item) => item.id !== student.id && normalized(item.studentId) === normalized(form.studentId))
            ? 'That student ID is already in use.'
            : accountConflict(data.accounts, form.username, form.email, account.id)
              ? 'That username or email is already in use.'
              : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)
                ? 'Enter a valid email address.'
                : '';
      if (problem) return invalid(res, 'pages/student-form', 'Edit student', problem, { student: form, classes: activeClasses(data), isEdit: true });
      await store.update((current) => {
        const saved = current.students.find((item) => item.id === student.id);
        const savedAccount = current.accounts.find((item) => item.id === account.id);
        Object.assign(saved, { studentId: form.studentId, name: form.name, classId: form.classId });
        Object.assign(savedAccount, { username: form.username, email: form.email });
      });
      return res.redirect('/admin/students?notice=studentUpdated');
    } catch (error) { next(error); }
  });

  app.post('/admin/students/:id/delete', requireRole('admin'), requireCsrf, async (req, res, next) => {
    try {
      let found = false;
      await store.update((data) => {
        const student = data.students.find((item) => item.id === req.params.id && item.active);
        if (!student) return;
        found = true;
        student.active = false;
        const account = data.accounts.find((item) => item.id === student.accountId);
        if (account) account.active = false;
      });
      if (!found) return renderPage(res, 'pages/error', 'Student not found', { message: 'The student was not found.' }, 404);
      return res.redirect('/admin/students?notice=studentRemoved');
    } catch (error) { next(error); }
  });

  app.get('/admin/teachers', requireRole('admin'), async (req, res, next) => {
    try {
      const data = await store.read();
      const teachers = data.teachers.filter((teacher) => teacher.active)
        .sort((a, b) => a.teacherId.localeCompare(b.teacherId))
        .map((teacher) => ({ ...teacher, account: findAccountForRecord(data, teacher) }));
      return renderPage(res, 'pages/admin-teachers', 'Teacher management', { teachers, notice: lookupNotice(req) });
    } catch (error) { next(error); }
  });

  app.get('/admin/teachers/new', requireRole('admin'), (req, res) =>
    renderPage(res, 'pages/teacher-form', 'Add teacher', { teacher: {}, isEdit: false }));

  app.post('/admin/teachers', requireRole('admin'), requireCsrf, async (req, res, next) => {
    try {
      const form = {
        teacherId: String(req.body.teacherId || '').trim(),
        name: String(req.body.name || '').trim(),
        username: String(req.body.username || '').trim(),
        email: String(req.body.email || '').trim(),
        password: typeof req.body.password === 'string' ? req.body.password : ''
      };
      const data = await store.read();
      const problem = !form.teacherId || !form.name || !form.username || !form.email || !form.password
        ? 'Complete every required field.'
        : data.teachers.some((teacher) => normalized(teacher.teacherId) === normalized(form.teacherId))
          ? 'That teacher ID is already in use.'
          : accountConflict(data.accounts, form.username, form.email)
            ? 'That username or email is already in use.'
            : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)
              ? 'Enter a valid email address.'
              : form.password.length < 8
                ? 'The initial password must be at least 8 characters.'
                : '';
      if (problem) return invalid(res, 'pages/teacher-form', 'Add teacher', problem, { teacher: form, isEdit: false });
      const accountId = newId('account');
      const passwordHash = await bcrypt.hash(form.password, 10);
      await store.update((current) => {
        const id = newId('teacher');
        current.teachers.push({ id, teacherId: form.teacherId, name: form.name, accountId, active: true });
        current.accounts.push({ id: accountId, username: form.username, email: form.email, passwordHash, role: 'teacher', linkedId: id, active: true });
      });
      return res.redirect('/admin/teachers?notice=teacherAdded');
    } catch (error) { next(error); }
  });

  app.get('/admin/teachers/:id/edit', requireRole('admin'), async (req, res, next) => {
    try {
      const data = await store.read();
      const teacher = data.teachers.find((item) => item.id === req.params.id && item.active);
      if (!teacher) return renderPage(res, 'pages/error', 'Teacher not found', { message: 'The teacher was not found.' }, 404);
      const account = findAccountForRecord(data, teacher);
      return renderPage(res, 'pages/teacher-form', 'Edit teacher', {
        teacher: { ...teacher, username: account.username, email: account.email },
        isEdit: true
      });
    } catch (error) { next(error); }
  });

  app.post('/admin/teachers/:id/edit', requireRole('admin'), requireCsrf, async (req, res, next) => {
    try {
      const data = await store.read();
      const teacher = data.teachers.find((item) => item.id === req.params.id && item.active);
      if (!teacher) return renderPage(res, 'pages/error', 'Teacher not found', { message: 'The teacher was not found.' }, 404);
      const account = findAccountForRecord(data, teacher);
      const form = {
        ...teacher,
        teacherId: String(req.body.teacherId || '').trim(),
        name: String(req.body.name || '').trim(),
        username: String(req.body.username || '').trim(),
        email: String(req.body.email || '').trim()
      };
      const problem = !form.teacherId || !form.name || !form.username || !form.email
        ? 'Complete every required field.'
        : data.teachers.some((item) => item.id !== teacher.id && normalized(item.teacherId) === normalized(form.teacherId))
          ? 'That teacher ID is already in use.'
          : accountConflict(data.accounts, form.username, form.email, account.id)
            ? 'That username or email is already in use.'
            : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)
              ? 'Enter a valid email address.'
              : '';
      if (problem) return invalid(res, 'pages/teacher-form', 'Edit teacher', problem, { teacher: form, isEdit: true });
      await store.update((current) => {
        Object.assign(current.teachers.find((item) => item.id === teacher.id), { teacherId: form.teacherId, name: form.name });
        Object.assign(current.accounts.find((item) => item.id === account.id), { username: form.username, email: form.email });
      });
      return res.redirect('/admin/teachers?notice=teacherUpdated');
    } catch (error) { next(error); }
  });

  app.post('/admin/teachers/:id/delete', requireRole('admin'), requireCsrf, async (req, res, next) => {
    try {
      let found = false;
      await store.update((data) => {
        const teacher = data.teachers.find((item) => item.id === req.params.id && item.active);
        if (!teacher) return;
        found = true;
        teacher.active = false;
        const account = data.accounts.find((item) => item.id === teacher.accountId);
        if (account) account.active = false;
      });
      if (!found) return renderPage(res, 'pages/error', 'Teacher not found', { message: 'The teacher was not found.' }, 404);
      return res.redirect('/admin/teachers?notice=teacherRemoved');
    } catch (error) { next(error); }
  });

  app.get('/admin/classes', requireRole('admin'), async (req, res, next) => {
    try {
      const data = await store.read();
      const classes = activeClasses(data).map((item) => ({
        ...item,
        studentCount: data.students.filter((student) => student.active && student.classId === item.id).length
      }));
      return renderPage(res, 'pages/admin-classes', 'Classes and sections', { classes, notice: lookupNotice(req) });
    } catch (error) { next(error); }
  });

  app.get('/admin/classes/new', requireRole('admin'), (req, res) =>
    renderPage(res, 'pages/class-form', 'Add class and section', { classSection: {}, isEdit: false }));

  app.post('/admin/classes', requireRole('admin'), requireCsrf, async (req, res, next) => {
    try {
      const form = {
        className: String(req.body.className || '').trim(),
        section: String(req.body.section || '').trim()
      };
      const data = await store.read();
      const problem = !form.className || !form.section
        ? 'Enter both a class name and section.'
        : data.classes.some((item) => normalized(item.className) === normalized(form.className) &&
          normalized(item.section) === normalized(form.section))
          ? 'That class and section already exists.'
          : '';
      if (problem) return invalid(res, 'pages/class-form', 'Add class and section', problem, { classSection: form, isEdit: false });
      const created = await store.update((current) => {
        const duplicate = current.classes.some((item) =>
          normalized(item.className) === normalized(form.className) &&
          normalized(item.section) === normalized(form.section)
        );
        if (duplicate) return false;
        current.classes.push({ id: newId('class'), ...form });
        return true;
      });
      if (!created) {
        return invalid(res, 'pages/class-form', 'Add class and section',
          'That class and section was just added. Choose a different combination.',
          { classSection: form, isEdit: false });
      }
      return res.redirect('/admin/classes?notice=classAdded');
    } catch (error) { next(error); }
  });

  app.get('/admin/classes/:id/edit', requireRole('admin'), async (req, res, next) => {
    try {
      const data = await store.read();
      const classSection = data.classes.find((item) => item.id === req.params.id);
      if (!classSection) return renderPage(res, 'pages/error', 'Class not found', { message: 'The class and section was not found.' }, 404);
      return renderPage(res, 'pages/class-form', 'Edit class and section', { classSection, isEdit: true });
    } catch (error) { next(error); }
  });

  app.post('/admin/classes/:id/edit', requireRole('admin'), requireCsrf, async (req, res, next) => {
    try {
      const data = await store.read();
      const existing = data.classes.find((item) => item.id === req.params.id);
      if (!existing) return renderPage(res, 'pages/error', 'Class not found', { message: 'The class and section was not found.' }, 404);
      const form = { className: String(req.body.className || '').trim(), section: String(req.body.section || '').trim() };
      const problem = !form.className || !form.section
        ? 'Enter both a class name and section.'
        : data.classes.some((item) => item.id !== existing.id &&
          normalized(item.className) === normalized(form.className) && normalized(item.section) === normalized(form.section))
          ? 'That class and section already exists.'
          : '';
      if (problem) return invalid(res, 'pages/class-form', 'Edit class and section', problem, { classSection: { id: existing.id, ...form }, isEdit: true });
      const updated = await store.update((current) => {
        const duplicate = current.classes.some((item) => item.id !== existing.id &&
          normalized(item.className) === normalized(form.className) &&
          normalized(item.section) === normalized(form.section));
        if (duplicate) return false;
        Object.assign(current.classes.find((item) => item.id === existing.id), form);
        return true;
      });
      if (!updated) {
        return invalid(res, 'pages/class-form', 'Edit class and section',
          'That class and section was just added. Choose a different combination.',
          { classSection: { id: existing.id, ...form }, isEdit: true });
      }
      return res.redirect('/admin/classes?notice=classUpdated');
    } catch (error) { next(error); }
  });

  app.get('/teacher', requireRole('teacher'), async (req, res, next) => {
    try {
      const data = await store.read();
      return renderPage(res, 'pages/teacher-dashboard', 'Teacher dashboard', {
        metrics: {
          classes: data.classes.length,
          students: data.students.filter((student) => student.active).length,
          sessions: data.sessions.length
        }
      });
    } catch (error) { next(error); }
  });

  app.get('/teacher/attendance', requireRole('teacher'), async (req, res, next) => {
    try {
      const data = await store.read();
      const classId = String(req.query.classId || '');
      const date = String(req.query.date || '');
      let students = [];
      let selectionError = '';
      let duplicateSession = null;
      if (classId || date) {
        if (!data.classes.some((item) => item.id === classId) || !isValidDate(date)) {
          selectionError = 'Choose a class and enter a valid date.';
        } else {
          students = data.students.filter((student) => student.active && student.classId === classId)
            .sort((a, b) => a.studentId.localeCompare(b.studentId));
          duplicateSession = data.sessions.find((item) => item.classId === classId && item.date === date) || null;
          if (!students.length) selectionError = 'There are no active students enrolled in this class and section.';
        }
      }
      return renderPage(res, 'pages/attendance-mark', 'Mark attendance', {
        classes: activeClasses(data), classId, date, students, selectionError, duplicateSession,
        notice: lookupNotice(req)
      });
    } catch (error) { next(error); }
  });

  app.post('/teacher/attendance', requireRole('teacher'), requireCsrf, async (req, res, next) => {
    try {
      const data = await store.read();
      const classId = String(req.body.classId || '');
      const date = String(req.body.date || '');
      const students = data.students.filter((student) => student.active && student.classId === classId);
      const statuses = req.body.status && typeof req.body.status === 'object' ? req.body.status : {};
      const duplicate = data.sessions.find((item) => item.classId === classId && item.date === date);
      let problem = !data.classes.some((item) => item.id === classId) || !isValidDate(date)
        ? 'Choose a class and enter a valid date.'
        : duplicate ? 'Attendance already exists for this class and date. Open the saved session to edit it.'
          : !students.length ? 'There are no active students enrolled in this class and section.'
            : '';
      if (!problem) {
        const submittedIds = Object.keys(statuses);
        if (submittedIds.length !== students.length ||
            students.some((student) => !Object.prototype.hasOwnProperty.call(statuses, student.id) || !isValidStatus(statuses[student.id])) ||
            submittedIds.some((id) => !students.some((student) => student.id === id))) {
          problem = 'Choose Present or Absent for every listed student.';
        }
      }
      if (problem) {
        return invalid(res, 'pages/attendance-mark', 'Mark attendance', problem, {
          classes: activeClasses(data), classId, date, students, statuses,
          duplicateSession: duplicate || null
        });
      }
      const saved = await store.update((current) => {
        if (current.sessions.some((item) => item.classId === classId && item.date === date)) return false;
        current.sessions.push({
          id: newId('session'),
          classId,
          date,
          teacherId: req.session.user.id,
          records: students.map((student) => ({ id: newId('record'), studentId: student.id, status: statuses[student.id] }))
        });
        return true;
      });
      if (!saved) {
        const latest = await store.read();
        const duplicateSession = latest.sessions.find((item) => item.classId === classId && item.date === date);
        return invalid(res, 'pages/attendance-mark', 'Mark attendance',
          'Attendance already exists for this class and date. Open the saved session to edit it.',
          { classes: activeClasses(latest), classId, date, students, statuses, duplicateSession });
      }
      return res.redirect('/teacher/attendance?notice=attendanceSaved');
    } catch (error) { next(error); }
  });

  app.get('/teacher/attendance/edit', requireRole('teacher'), async (req, res, next) => {
    try {
      const data = await store.read();
      const sessions = data.sessions.slice().sort((a, b) => b.date.localeCompare(a.date)).map((item) => ({
        ...item, classLabel: classLabel(data, item.classId), recordCount: item.records.length
      }));
      const sessionId = String(req.query.sessionId || '');
      const selectedSession = data.sessions.find((item) => item.id === sessionId) || null;
      const selectedRecords = selectedSession ? selectedSession.records.map((record) => ({
        ...record, student: data.students.find((student) => student.id === record.studentId)
      })) : [];
      return renderPage(res, 'pages/attendance-edit', 'Edit attendance', {
        sessions, selectedSession, selectedRecords, classes: activeClasses(data),
        notice: lookupNotice(req)
      });
    } catch (error) { next(error); }
  });

  app.post('/teacher/attendance/:id/edit', requireRole('teacher'), requireCsrf, async (req, res, next) => {
    try {
      const data = await store.read();
      const savedSession = data.sessions.find((item) => item.id === req.params.id);
      if (!savedSession) return renderPage(res, 'pages/error', 'Attendance not found', { message: 'The saved attendance session was not found.' }, 404);
      const statuses = req.body.status && typeof req.body.status === 'object' ? req.body.status : {};
      const invalidStatuses = savedSession.records.some((record) => !isValidStatus(statuses[record.id])) ||
        Object.keys(statuses).length !== savedSession.records.length ||
        Object.keys(statuses).some((id) => !savedSession.records.some((record) => record.id === id));
      if (invalidStatuses) {
        const sessions = data.sessions.map((item) => ({ ...item, classLabel: classLabel(data, item.classId), recordCount: item.records.length }));
        return invalid(res, 'pages/attendance-edit', 'Edit attendance', 'Choose Present or Absent for every saved record.', {
          sessions,
          selectedSession: savedSession,
          selectedRecords: savedSession.records.map((record) => ({
            ...record,
            status: isValidStatus(statuses[record.id]) ? statuses[record.id] : record.status,
            student: data.students.find((student) => student.id === record.studentId)
          })),
          classes: activeClasses(data)
        });
      }
      await store.update((current) => {
        const sessionToUpdate = current.sessions.find((item) => item.id === savedSession.id);
        sessionToUpdate.records.forEach((record) => { record.status = statuses[record.id]; });
      });
      return res.redirect('/teacher/attendance/edit?sessionId=' + encodeURIComponent(savedSession.id) + '&notice=attendanceUpdated');
    } catch (error) { next(error); }
  });

  app.get('/teacher/reports', requireRole('teacher'), async (req, res, next) => {
    try {
      const data = await store.read();
      const classId = String(req.query.classId || '');
      const startDate = String(req.query.startDate || '');
      const endDate = String(req.query.endDate || '');
      let report = null;
      let error = '';
      if (classId || startDate || endDate) {
        if (!data.classes.some((item) => item.id === classId) || !isValidDate(startDate) || !isValidDate(endDate)) {
          error = 'Choose a class and enter both valid dates.';
        } else if (startDate > endDate) {
          error = 'The start date must be on or before the end date.';
        } else {
          const sessions = data.sessions.filter((item) => item.classId === classId &&
            item.date >= startDate && item.date <= endDate).sort((a, b) => a.date.localeCompare(b.date));
          const totals = new Map();
          sessions.forEach((item) => item.records.forEach((record) => {
            const current = totals.get(record.studentId) || { present: 0, absent: 0, records: [] };
            if (record.status === 'Present') current.present += 1;
            else current.absent += 1;
            current.records.push({ date: item.date, status: record.status });
            totals.set(record.studentId, current);
          }));
          report = {
            classLabel: classLabel(data, classId),
            sessions,
            rows: Array.from(totals, ([studentId, counts]) => {
              const student = data.students.find((item) => item.id === studentId);
              return {
                studentId,
                idLabel: student ? student.studentId : 'Removed student',
                name: student ? student.name : 'Removed student',
                ...counts,
                percentage: calculatePercentage(counts.records)
              };
            }).sort((a, b) => a.idLabel.localeCompare(b.idLabel))
          };
        }
      }
      return renderPage(res, 'pages/teacher-reports', 'Attendance reports', {
        classes: activeClasses(data), classId, startDate, endDate, report, error
      });
    } catch (error) { next(error); }
  });

  app.get('/teacher/search', requireRole('teacher'), async (req, res, next) => {
    try {
      const data = await store.read();
      const query = String(req.query.q || '').trim();
      const hasQuery = Object.prototype.hasOwnProperty.call(req.query, 'q');
      const students = query
        ? data.students.filter((student) => student.active &&
          (normalized(student.name).includes(normalized(query)) || normalized(student.studentId).includes(normalized(query))))
          .map((student) => ({ ...student, classLabel: classLabel(data, student.classId) }))
        : [];
      const error = hasQuery && !query ? 'Enter a student name or ID to search.' : '';
      return renderPage(res, 'pages/teacher-search', 'Search students', { query, hasQuery, students, error });
    } catch (error) { next(error); }
  });

  app.get('/student', requireRole('student'), async (req, res, next) => {
    try {
      const data = await store.read();
      const ownRecords = [];
      data.sessions.forEach((item) => item.records.forEach((record) => {
        if (record.studentId === req.session.user.id) ownRecords.push(record);
      }));
      return renderPage(res, 'pages/student-dashboard', 'Student dashboard', {
        percentage: calculatePercentage(ownRecords),
        sessionCount: ownRecords.length,
        student: data.students.find((item) => item.id === req.session.user.id)
      });
    } catch (error) { next(error); }
  });

  app.get('/student/attendance', requireRole('student'), async (req, res, next) => {
    try {
      const data = await store.read();
      const records = [];
      data.sessions.forEach((item) => {
        item.records.forEach((record) => {
          if (record.studentId === req.session.user.id) {
            records.push({ date: item.date, classLabel: classLabel(data, item.classId), status: record.status });
          }
        });
      });
      records.sort((a, b) => b.date.localeCompare(a.date));
      return renderPage(res, 'pages/student-attendance', 'My attendance', {
        records, percentage: calculatePercentage(records)
      });
    } catch (error) { next(error); }
  });

  app.use((req, res) => renderPage(res, 'pages/error', 'Page not found', {
    message: 'The page you requested does not exist.'
  }, 404));

  app.use((error, req, res, next) => {
    console.error(error);
    if (res.headersSent) return next(error);
    return renderPage(res, 'pages/error', 'Application error', {
      message: 'The request could not be completed. Check the server output for details.'
    }, 500);
  });

  app.locals.initialize = () => store.initialize();
  app.locals.store = store;
  return app;
}

if (require.main === module) {
  const app = createApp();
  app.locals.initialize().then(() => {
    const port = Number(process.env.PORT) || 3000;
    app.listen(port, '127.0.0.1', () => {
      console.log(`College Attendance Management System running at http://localhost:${port}`);
      console.log('Use the demo accounts listed in README.md.');
    });
  }).catch((error) => {
    console.error('Could not initialize the attendance data store:', error);
    process.exitCode = 1;
  });
}

module.exports = { createApp };
