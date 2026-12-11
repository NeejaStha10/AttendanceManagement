# College Attendance Management System — Project Requirements

Team: Neeja Shrestha, Prashanta Pathak, Reyush Tamang.

The following user story titles and acceptance criteria are copied verbatim from the supplied Trello board export. US numbers are documentation identifiers added for convenience.

## US-01
As a user, I want to log in to the system so that I can access features based on my role.

Acceptance criteria:

- Users can enter a username/email and password.
- The system validates the entered credentials.
- Invalid credentials display an error message.
- Successful login opens the appropriate dashboard.

Board list: Sprint 1 Backlog

## US-02
As an admin, I want to add, edit, and delete student records so that student information stays updated.

Acceptance criteria:

- Admin can add a student with required details.
- Admin can edit existing student information.
- Admin can delete a student record after confirmation.
- Student records display in a list.

Board list: Sprint 1 Backlog

## US-03
As an admin, I want to manage teacher records so that teacher information is maintained in the system.

Acceptance criteria:

- Admin can add a teacher record.
- Admin can update teacher details.
- Admin can remove a teacher record.
- Teacher records can be viewed in a list.

Board list: Sprint 2 Backlog

## US-04
As an admin, I want to manage classes and sections so that students can be organized correctly.

Acceptance criteria:

- Admin can create a class or section.
- Admin can edit class or section details.
- Admin can view the available classes and sections.

Board list: Product Backlog

## US-05
As a teacher, I want to mark students present or absent so that attendance is recorded for each class.

Acceptance criteria:

- Teacher can select a class and date.
- Teacher can mark each student Present or Absent.
- Attendance can be saved for the selected class and date.
- The system confirms attendance has been saved.

Board list: Sprint 2 Backlog

## US-06
As a teacher, I want to edit attendance records so that mistakes can be corrected.

Acceptance criteria:

- Teacher can open a saved attendance record.
- Teacher can change a student's attendance status.
- Updated attendance is saved.
- The system displays a confirmation after saving.

Board list: Product Backlog

## US-07
As a student, I want to view my attendance record so that I can check my attendance history.

Acceptance criteria:

- Student can view their attendance records.
- Records show dates and Present/Absent status.
- Students can only view their own attendance.

Board list: Sprint 1 Backlog

## US-08
As a student, I want to see my attendance percentage so that I can understand my attendance level.

Acceptance criteria:

- System calculates attendance percentage from recorded sessions.
- Percentage is displayed for the student.
- Percentage updates when attendance records change.

Board list: Product Backlog

## US-09
As a teacher, I want to generate attendance reports so that I can review attendance for a class or date range.

Acceptance criteria:

- Teacher can select a class and date range.
- Report lists student attendance within the selected period.
- Report includes attendance totals or percentages.

Board list: Product Backlog

## US-10
As a teacher, I want to search for students by name or ID so that I can find a student quickly.

Acceptance criteria:

- Teacher can search using a student's name or ID.
- Matching students are displayed.
- A message is shown when no matching student is found.

Board list: Product Backlog

## Proposed prototype quality requirements
- Restrict access by role; students can see only their own attendance.
- Validate inputs on the server; display clear messages.
- Keep records persistent across restarts.
- Use a simple, responsive interface and readable source code.

These additional design constraints are recommendations for the local prototype, not additional Trello stories.
