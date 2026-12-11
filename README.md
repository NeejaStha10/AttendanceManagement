# College Attendance Management System

A small, local web application for the college attendance course project. It uses Node.js, Express, EJS, plain CSS and JavaScript, and one JSON data file. It is designed to be easy to explain and demonstrate—not as a production service.

The interface uses MIT Nepal's blue (`#0068B3`) and teal (`#07A6A5`) palette, with a restrained pink (`#D82F5A`) brand accent, based on the [MIT Nepal website](https://mitnepal.edu.np/). Its official MIT logo is served locally from `public/images/mit-logo.png`, so the portal does not need a third-party image request at runtime.

## Requirements and setup

Install Node.js LTS (20 or newer), then open PowerShell in this project folder and run:

```powershell
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000) in a browser. Stop the server with **Ctrl+C** in the terminal.

The app listens on `127.0.0.1` by default. You can set `PORT` to use another local port. `SESSION_SECRET` may be set in the environment; otherwise a random secret is created for the current run. Do not rely on the built-in in-memory session store for deployment.

## Demonstration accounts

These are fictitious local-only demo accounts. The stored JSON contains bcrypt password hashes, not these plain-text passwords.

| Role | Username | Password |
|---|---|---|
| Admin | `admin` | `AdminDemo123!` |
| Teacher | `teacher1` | `TeacherDemo123!` |
| Teacher | `teacher2` | `TeacherDemo123!` |
| Student | `student1` | `StudentDemo123!` |
| Students | `student2` through `student6` | `StudentDemo123!` |

You may also sign in with each account's matching `@example.test` email address. New student and teacher records need a unique username, email and initial password; tell those credentials directly to the intended demo user.

## Features

- **Admin:** manage students and teachers, their linked accounts, and class/section records.
- **Teacher:** mark each enrolled student's Present/Absent status, edit saved sessions, search students, and filter class reports by date range.
- **Student:** see only the signed-in student's own attendance history and a percentage recalculated from saved attendance records.
- Login uses hashed credentials, regenerated server sessions, role-checked routes, and anti-CSRF tokens on forms that change data.
- Student and teacher removals disable login and remove the record from active lists while preserving attendance history. Classes are not deletable. A session keeps the student membership that existed when it was recorded.
- Attendance requires an explicit status for every active student. A class can have only one attendance session per date; use **Edit attendance** to correct it.
- Search is case-insensitive. Report date ranges include both their start and end dates.
- Output is rendered with EJS's escaped values. All sample names and records are fictitious.

## Data and reset

On first start, `data/attendance.json` is created from the seed data if and only if that file does not exist. It includes an admin, two teachers, six students, two class sections, and sample attendance sessions. Persistent changes are serialized and written to a temporary file before being renamed into place.

To restore the original demonstration records, stop the server, make a backup of any work you want to keep, then remove only `data/attendance.json` and start the app again:

```powershell
Remove-Item .\data\attendance.json
npm start
```

The next start recreates the initial demo data. The JSON file and `.env` are ignored by Git; do not put real student data in this academic prototype.

## How the project is organized

- `app.js` defines the pages, validation, login, and role access rules.
- `data/store.js` reads and writes the one JSON file; `data/seed.js` defines initial sample records.
- `lib/domain.js` contains small reusable validation and percentage helpers.
- `views/` contains the EJS page templates; `public/` contains the responsive CSS and small confirmation script.
- `tests/` contains Node's built-in unit and HTTP integration tests. Tests use a temporary JSON file and do not change the demonstration data.

## Stories, pages, and Excel test cases

The route names below are the pages rendered by the local app. The Excel IDs are retained so the project can be compared with the supplied test matrix.

| Story | Implemented pages/routes | Supplied test cases |
|---|---|---|
| US-01 Login | `GET/POST /login`, role dashboard redirects, `POST /logout` | TC01.01–TC01.05 |
| US-02 Students | `/admin/students`, `/admin/students/new`, `/:id/edit`, `POST /:id/delete` | TC02.01–TC02.05 |
| US-03 Teachers | `/admin/teachers`, `/admin/teachers/new`, `/:id/edit`, `POST /:id/delete` | TC03.01–TC03.05 |
| US-04 Classes | `/admin/classes`, `/admin/classes/new`, `/:id/edit` | TC04.01–TC04.05 |
| US-05 Mark attendance | `/teacher/attendance` | TC05.01–TC05.05 |
| US-06 Edit attendance | `/teacher/attendance/edit?sessionId=...` | TC06.01–TC06.05 |
| US-07 View attendance | `/student/attendance` | TC07.01–TC07.05 |
| US-08 Percentage | Student dashboard `/student` and `/student/attendance` | TC08.01–TC08.05 |
| US-09 Reports | `/teacher/reports?classId=...&startDate=...&endDate=...` | TC09.01–TC09.05 |
| US-10 Search | `/teacher/search?q=...` | TC10.01–TC10.05 |

`npm test` exercises the application behavior behind the positive/negative, role, privacy, attendance, percentage, date-range, and search cases. The Excel workbook's “Actual Results” and “Status” columns were marked **Not tested** in the supplied materials; this README does not treat the original manual test matrix as already executed.

## Usability checks still to conduct

The supplied usability plan proposes eight participants (two admins, three teachers and three students), task completion without help, time/error observations and ease ratings. Its target is at least 80% unassisted task completion and an average ease rating of 4/5. No participants or observations are included here. Run the ten role-specific tasks in that plan with sample data, record actual outcomes, and evaluate the target separately; automated tests do not establish usability.

## Limitations

This is a single-process academic prototype using local JSON storage and Express's development memory session store. It has no database, password recovery, email service, deployment hardening, or PDF/export feature. Keep it on your own computer and use fictitious data.
