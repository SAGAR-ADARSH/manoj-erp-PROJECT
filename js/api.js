/**
 * MCA Academic Dashboard - API Service Layer v3
 * BIT Mesra - talks to the Express + Prisma backend in /server
 *
 * Architecture: Frontend -> fetch() -> REST API (/api/v1) -> PostgreSQL
 *
 * - Every call goes through request(), which attaches the JWT, unwraps the
 *   { success, data, message } envelope and throws a normal Error on failure.
 * - The public method names and the shapes they return are unchanged, so
 *   js/app.js keeps rendering exactly as before.
 */
(function (global) {
    'use strict';

    const CFG = global.CONFIG || {};
    const BASE_URL = (CFG.API_BASE_URL || 'http://localhost:5000/api/v1').replace(/\/$/, '');
    const TOKEN_KEY = CFG.TOKEN_STORAGE_KEY || 'mca_auth_token';
    const USER_KEY = CFG.USER_STORAGE_KEY || 'mca_current_user';
    const TIMEOUT = CFG.API_TIMEOUT_MS || 20000;

    // ------------------------------------------------------------------ session
    const storage = {
        get(key) {
            try { return global.localStorage ? global.localStorage.getItem(key) : null; } catch { return null; }
        },
        set(key, value) {
            try { if (global.localStorage) global.localStorage.setItem(key, value); } catch { /* private mode */ }
        },
        remove(key) {
            try { if (global.localStorage) global.localStorage.removeItem(key); } catch { /* ignore */ }
        }
    };

    const getToken = () => storage.get(TOKEN_KEY);

    function getCurrentUser() {
        const raw = storage.get(USER_KEY);
        if (!raw) return null;
        try { return JSON.parse(raw); } catch { return null; }
    }

    function setSession(token, user) {
        if (token) storage.set(TOKEN_KEY, token);
        if (user) storage.set(USER_KEY, JSON.stringify(user));
    }

    function clearSession() {
        storage.remove(TOKEN_KEY);
        storage.remove(USER_KEY);
    }

    /** Where login.html lives relative to the current page. */
    function loginUrl() {
        const path = (global.location && global.location.pathname) || '';
        const depth = path.split('/').filter(Boolean).length - 1; // /student/x.html -> 1
        return (depth > 0 ? '../'.repeat(depth) : '') + (CFG.LOGIN_PATH || 'login.html');
    }

    function handleUnauthorized() {
        clearSession();
        if (global.location && !/login\.html$/.test(global.location.pathname)) {
            global.location.replace(loginUrl());
        }
    }

    // ------------------------------------------------------------------ request
    function buildQuery(params) {
        if (!params) return '';
        const usp = new URLSearchParams();
        Object.keys(params).forEach((key) => {
            const value = params[key];
            if (value === undefined || value === null || value === '') return;
            usp.append(key, value);
        });
        const qs = usp.toString();
        return qs ? `?${qs}` : '';
    }

    function apiError(status, payload, fallback) {
        const info = (payload && payload.error) || {};
        const err = new Error(info.message || fallback || `Request failed (${status})`);
        err.status = status;
        err.code = info.code || 'REQUEST_FAILED';
        err.details = info.details || null;
        return err;
    }

    async function request(path, options = {}) {
        const { method = 'GET', body, query, headers = {}, form } = options;
        const url = `${BASE_URL}${path}${buildQuery(query)}`;
        const token = getToken();

        const config = {
            method,
            headers: {
                Accept: 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...headers
            }
        };

        if (form) {
            // Let the browser set the multipart boundary itself.
            config.body = form;
        } else if (body !== undefined) {
            config.headers['Content-Type'] = 'application/json';
            config.body = JSON.stringify(body);
        }

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let timer = null;
        if (controller) {
            config.signal = controller.signal;
            timer = setTimeout(() => controller.abort(), TIMEOUT);
        }

        let response;
        try {
            response = await fetch(url, config);
        } catch (networkErr) {
            if (timer) clearTimeout(timer);
            const err = new Error(
                networkErr && networkErr.name === 'AbortError'
                    ? 'The server took too long to respond. Please retry.'
                    : `Cannot reach the API at ${BASE_URL}. Is the server running?`
            );
            err.status = 0;
            err.code = 'NETWORK_ERROR';
            throw err;
        }
        if (timer) clearTimeout(timer);

        let payload = null;
        const text = await response.text();
        if (text) {
            try { payload = JSON.parse(text); } catch { payload = null; }
        }

        if (response.status === 401) {
            handleUnauthorized();
            throw apiError(401, payload, 'Your session has expired. Please log in again.');
        }

        if (!response.ok || (payload && payload.success === false)) {
            throw apiError(response.status, payload);
        }

        // Unwrap the standard envelope so callers get the payload directly.
        return payload && Object.prototype.hasOwnProperty.call(payload, 'data') ? payload.data : payload;
    }

    // ------------------------------------------------------------------ helpers
    const isTeacher = () => {
        const user = getCurrentUser();
        if (user && user.role) return user.role === 'teacher';
        return (global.ROLE || 'student') === 'teacher';
    };

    const byId = (list, id) => (list || []).find((x) => String(x.id) === String(id)) || null;

    // Remember which student the last quiz fetch was for: the teacher's quiz
    // table edits marks per student and only passes the quiz id back.
    let lastQuizStudentId = null;

    // ------------------------------------------------------------------ API
    const API = {
        // ---- session -------------------------------------------------------
        getCurrentUser,

        authenticate: async (identifier, role, password) => {
            const data = await request('/auth/login', {
                method: 'POST',
                body: { identifier: String(identifier || '').trim(), password: String(password || ''), role }
            });
            setSession(data.token, data.user);
            return data.user;
        },

        logout: async () => {
            try {
                await request('/auth/logout', { method: 'POST' });
            } catch (err) {
                // A revoked or expired token still has to clear the local session.
                if (err.status !== 401) throw err;
            }
            clearSession();
            return { success: true };
        },

        me: () => request('/auth/me'),

        changePassword: (currentPassword, newPassword) =>
            request('/auth/password', { method: 'PATCH', body: { currentPassword, newPassword } }),

        // ---- students & teachers -------------------------------------------
        getStudent: async (id) => {
            if (isTeacher()) {
                const students = await API.getStudents({});
                const found = byId(students, id);
                if (!found) throw apiError(404, null, 'Student not found');
                return found;
            }
            const dashboard = await request('/student/dashboard');
            return dashboard.student;
        },

        getStudents: (filters = {}) => request('/teacher/students', { query: filters }),

        getTeachers: () => Promise.resolve([]),

        // ---- subjects ------------------------------------------------------
        getSubjects: (filters = {}) =>
            request(isTeacher() ? '/teacher/subjects' : '/student/subjects', { query: filters }),

        getSubject: async (id) => {
            if (isTeacher()) {
                const subjects = await API.getSubjects({});
                const found = byId(subjects, id);
                if (!found) throw apiError(404, null, 'Subject not found');
                return found;
            }
            return request(`/student/subjects/${id}`);
        },

        createSubject: (payload) =>
            request('/teacher/subjects', {
                method: 'POST',
                body: {
                    code: payload.code,
                    name: payload.name,
                    credits: Number(payload.credits),
                    semester: Number(payload.semester),
                    type: (payload.type || 'theory').toLowerCase(),
                    color: payload.color
                }
            }),

        updateSubject: (id, payload) =>
            request(`/teacher/subjects/${id}`, {
                method: 'PATCH',
                body: {
                    ...(payload.name !== undefined ? { name: payload.name } : {}),
                    ...(payload.code !== undefined ? { code: payload.code } : {}),
                    ...(payload.credits !== undefined ? { credits: Number(payload.credits) } : {}),
                    ...(payload.semester !== undefined ? { semester: Number(payload.semester) } : {}),
                    ...(payload.type !== undefined ? { type: String(payload.type).toLowerCase() } : {})
                }
            }),

        deleteSubject: (id) => request(`/teacher/subjects/${id}`, { method: 'DELETE' }),

        // ---- attendance ----------------------------------------------------
        getAttendance: (filters = {}) =>
            request(isTeacher() ? '/teacher/attendance' : '/student/attendance', { query: filters }),

        /** Teacher's aggregate editor: reconciles the session rows to these totals. */
        updateAttendance: (subjectId, studentId, payload) =>
            request('/teacher/attendance/aggregate', {
                method: 'PATCH',
                body: {
                    subjectId: Number(subjectId),
                    studentId: Number(studentId),
                    totalClasses: Number(payload.totalClasses),
                    attendedClasses: Number(payload.attendedClasses)
                }
            }),

        /** Bulk sheet marking (per date / session slot). */
        markAttendance: (payload) => request('/teacher/attendance/bulk', { method: 'POST', body: payload }),

        // ---- quizzes -------------------------------------------------------
        getQuizzes: async (filters = {}) => {
            const path = isTeacher() ? '/teacher/quizzes' : '/student/quizzes';
            const rows = await request(path, { query: filters });
            if (isTeacher() && filters.studentId) lastQuizStudentId = filters.studentId;
            return rows;
        },

        updateQuiz: (id, payload) =>
            request(`/teacher/quizzes/${id}/score`, {
                method: 'PATCH',
                body: {
                    studentId: Number(payload.studentId || lastQuizStudentId),
                    marksObtained: Number(payload.marksObtained)
                }
            }),

        // ---- internals / end-sem / lab -------------------------------------
        getInternals: async (filters = {}) => {
            if (isTeacher()) return request('/teacher/marks/internal', { query: filters });
            const marks = await request('/student/marks', { query: filters });
            return marks.internals;
        },

        getInternal: async (subjectId, studentId) => {
            const rows = await API.getInternals({ subjectId, studentId });
            return (rows || []).find((r) => String(r.subjectId) === String(subjectId)) || null;
        },

        updateInternal: (subjectId, studentId, components) =>
            request('/teacher/marks/internal', {
                method: 'POST',
                body: {
                    subjectId: Number(subjectId),
                    studentId: Number(studentId),
                    components: components.map((c) => ({
                        name: c.name,
                        maxMarks: Number(c.maxMarks),
                        marks: Number(c.marks)
                    }))
                }
            }),

        getEndSems: async (filters = {}) => {
            if (isTeacher()) return request('/teacher/marks/exams', { query: filters });
            const marks = await request('/student/marks', { query: filters });
            return marks.endsems;
        },

        getEndSem: async (subjectId, studentId) => {
            const rows = await API.getEndSems({ subjectId, studentId });
            return (rows || []).find((r) => String(r.subjectId) === String(subjectId)) || null;
        },

        updateEndSem: (subjectId, studentId, marksObtained) =>
            request('/teacher/marks/exams', {
                method: 'POST',
                body: {
                    subjectId: Number(subjectId),
                    studentId: Number(studentId),
                    externalMarks: Number(marksObtained)
                }
            }),

        getLabMarks: async (filters = {}) => {
            if (isTeacher()) return request('/teacher/marks/lab', { query: filters });
            const marks = await request('/student/marks', { query: filters });
            return marks.labs;
        },

        updateLabMarks: (subjectId, studentId, components) =>
            request('/teacher/marks/lab', {
                method: 'POST',
                body: {
                    subjectId: Number(subjectId),
                    studentId: Number(studentId),
                    components: components.map((c) => ({
                        name: c.name,
                        maxMarks: Number(c.maxMarks),
                        marks: Number(c.marks)
                    }))
                }
            }),

        getMarks: async (filters = {}) => {
            if (isTeacher()) {
                const [quizzes, internals, endsems, labs] = await Promise.all([
                    API.getQuizzes(filters),
                    API.getInternals(filters),
                    API.getEndSems(filters),
                    API.getLabMarks(filters)
                ]);
                return { quizzes, internals, endsems, labs };
            }
            return request('/student/marks', { query: filters });
        },

        // ---- assignments & submissions --------------------------------------
        getAssignments: (filters = {}) =>
            request(isTeacher() ? '/teacher/assignments' : '/student/assignments', { query: filters }),

        createAssignment: (payload) =>
            request('/teacher/assignments', {
                method: 'POST',
                body: {
                    subjectId: Number(payload.subjectId),
                    title: payload.title,
                    description: payload.description || payload.title,
                    maxMarks: Number(payload.maxMarks) || 20,
                    deadline: payload.deadline
                }
            }),

        getSubmissions: async (filters = {}) => {
            if (isTeacher()) return request('/teacher/submissions', { query: filters });
            // Students: flatten their own submissions out of the assignment list.
            const assignments = await request('/student/assignments', {
                query: filters.subjectId ? { subjectId: filters.subjectId } : {}
            });
            return assignments
                .filter((a) => a.mySubmission)
                .map((a) => ({ ...a.mySubmission, assignmentId: a.id, maxMarks: a.maxMarks }));
        },

        /** Uploads the real file chosen in the submit modal (multipart/form-data). */
        createSubmission: (payload) => {
            const form = new FormData();
            if (payload.file) {
                form.append('file', payload.file, payload.file.name || payload.fileName);
            } else {
                const err = new Error('Please choose a file to upload');
                err.status = 400;
                return Promise.reject(err);
            }
            if (payload.remarks) form.append('remarks', payload.remarks);
            return request(`/student/assignments/${payload.assignmentId}/submit`, { method: 'POST', form });
        },

        gradeSubmission: (id, marksObtained, feedback) =>
            request(`/teacher/submissions/${id}/grade`, {
                method: 'PATCH',
                body: { marksObtained: Number(marksObtained), ...(feedback ? { feedback } : {}) }
            }),

        // ---- exams, notes, notices, syllabus --------------------------------
        getExams: (filters = {}) =>
            request(isTeacher() ? '/teacher/exams' : '/student/exams', { query: filters }),

        getNotices: (filters = {}) =>
            request(isTeacher() ? '/teacher/notices' : '/student/notices', { query: filters }),

        getNotes: (filters = {}) =>
            request(isTeacher() ? '/teacher/notes' : '/student/notes', { query: filters }),

        getSyllabus: (subjectId) =>
            request(isTeacher() ? `/teacher/syllabus/${subjectId}` : `/student/syllabus/${subjectId}`),

        getNotifications: async () => {
            if (isTeacher()) return [];
            return request('/student/notifications');
        },

        markNotificationsRead: () => request('/student/notifications/read', { method: 'PATCH' }),

        getProgress: async () => {
            if (isTeacher()) return { overall: 0, subjects: [] };
            return request('/student/progress');
        },

        getSgpaCgpa: () => request('/student/sgpa-cgpa'),

        getDashboard: () => request(isTeacher() ? '/teacher/dashboard' : '/student/dashboard'),

        updateProfile: (payload) => request('/student/profile', { method: 'PATCH', body: payload }),

        // ---- search --------------------------------------------------------
        search: async (query) => {
            const [subjects, assignments, notes, notices] = await Promise.all([
                API.getSubjects({ search: query }).catch(() => []),
                API.getAssignments({ search: query }).catch(() => []),
                API.getNotes({ search: query }).catch(() => []),
                API.getNotices({ search: query }).catch(() => [])
            ]);
            return { subjects, assignments, notes, notices };
        },

        // ---- admin portal ---------------------------------------------------
        adminDashboard: () => request('/admin/dashboard'),

        adminUsers: (filters = {}) => request('/admin/users', { query: filters }),

        adminCreateUser: (payload) =>
            request('/admin/users', {
                method: 'POST',
                body: {
                    role: String(payload.role || 'student').toLowerCase(),
                    email: payload.email,
                    fullName: payload.fullName,
                    ...(payload.password ? { password: payload.password } : {}),
                    ...(payload.phone ? { phone: payload.phone } : {}),
                    ...(payload.department ? { department: payload.department } : {}),
                    ...(payload.role && String(payload.role).toLowerCase() === 'student'
                        ? {
                            rollNumber: payload.rollNumber,
                            semester: Number(payload.semester),
                            ...(payload.section ? { section: payload.section } : {}),
                            ...(payload.batchYear ? { batchYear: payload.batchYear } : {})
                        }
                        : { employeeId: payload.employeeId, ...(payload.designation ? { designation: payload.designation } : {}) })
                }
            }),

        adminSetUserStatus: (id, isActive) =>
            request(`/admin/users/${id}/status`, { method: 'PATCH', body: { isActive: Boolean(isActive) } }),

        /** Uploads a CSV of students or teachers (multipart). */
        adminImportCsv: (file, role) => {
            const form = new FormData();
            form.append('file', file, file.name || 'import.csv');
            if (role) form.append('role', String(role).toLowerCase());
            return request('/admin/users/import-csv', { method: 'POST', form });
        },

        adminSubjects: (filters = {}) => request('/admin/subjects', { query: filters }),

        adminCreateSubject: (payload) =>
            request('/admin/subjects', {
                method: 'POST',
                body: {
                    code: payload.code,
                    name: payload.name,
                    credits: Number(payload.credits),
                    semester: Number(payload.semester),
                    type: (payload.type || 'theory').toLowerCase(),
                    ...(payload.teacherId ? { teacherId: Number(payload.teacherId) } : {}),
                    ...(payload.department ? { department: payload.department } : {})
                }
            }),

        adminAssignTeacher: (subjectId, teacherId) =>
            request(`/admin/subjects/${subjectId}/assign`, {
                method: 'PATCH',
                body: { teacherId: teacherId ? Number(teacherId) : null }
            }),

        adminBulkEnroll: (payload) =>
            request('/admin/enrollments/bulk', {
                method: 'POST',
                body: {
                    subjectId: Number(payload.subjectId),
                    ...(payload.semester ? { semester: Number(payload.semester) } : {}),
                    ...(payload.studentIds && payload.studentIds.length
                        ? { studentIds: payload.studentIds.map(Number) }
                        : {}),
                    ...(payload.academicYear ? { academicYear: payload.academicYear } : {})
                }
            }),

        adminNotices: (filters = {}) => request('/admin/notices', { query: filters }),

        adminCreateNotice: (payload) =>
            request('/admin/notices', {
                method: 'POST',
                body: {
                    title: payload.title,
                    content: payload.content,
                    ...(payload.category ? { category: payload.category } : {}),
                    ...(payload.priority ? { priority: String(payload.priority).toUpperCase() } : {})
                }
            }),

        adminDeleteNotice: (id) => request(`/admin/notices/${id}`, { method: 'DELETE' }),

        /** CSV template used by the bulk-import panel (data:text/csv download). */
        csvTemplate: (role = 'student') =>
            String(role).toLowerCase() === 'teacher'
                ? 'email,fullName,employeeId,department,designation\n'
                    + 'anjali.rao@bitmesra.ac.in,Dr. Anjali Rao,EMP-CA-503,Computer Applications,Assistant Professor\n'
                : 'email,fullName,rollNumber,department,semester,section,batchYear\n'
                    + 'rahul.verma@bitmesra.ac.in,Rahul Verma,MCA/2024/021,Computer Applications,1,A,2024-26\n'
                    + 'sneha.iyer@bitmesra.ac.in,Sneha Iyer,MCA/2024/022,Computer Applications,1,A,2024-26\n',

        // ---- internals exposed for tests / debugging ------------------------
        _request: request,
        _clearSession: clearSession,
        _setSession: setSession
    };

    // Legacy alias kept because app.js calls API.getAssessments in older builds.
    API.getAssessments = API.getQuizzes;

    global.API = API;
    if (typeof module !== 'undefined' && module.exports) module.exports = { API };
})(typeof window !== 'undefined' ? window : globalThis);
