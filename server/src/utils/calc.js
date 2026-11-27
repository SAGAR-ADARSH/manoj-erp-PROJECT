/**
 * Academic calculation engine - server-side mirror of js/calculations.js.
 * Every formula here is byte-for-byte equivalent in behaviour to the frontend
 * engine (same rounding, same buckets) so a mark entered by a teacher produces
 * the identical number in the API and in the browser.
 */

export const ACADEMIC_RULES = Object.freeze({
  REQUIRED_ATTENDANCE: 75,
  THEORY_MAX: 100,
  QUIZ_MAX: 15,
  QUIZ_COUNTED: 2,
  INTERNAL_MAX: 20,
  ENDSEM_MAX: 50,
  LAB_MAX: 100,
});

// Mirrors CONFIG.GRADE_POINT_MAP exactly (inclusive min/max buckets).
export const GRADE_POINT_MAP = Object.freeze([
  { min: 90, max: 100, point: 10, label: 'O' },
  { min: 80, max: 89, point: 9, label: 'A+' },
  { min: 70, max: 79, point: 8, label: 'A' },
  { min: 60, max: 69, point: 7, label: 'B+' },
  { min: 50, max: 59, point: 6, label: 'B' },
  { min: 40, max: 49, point: 5, label: 'C' },
  { min: 0, max: 39, point: 0, label: 'F' },
]);

export const round2 = (n) => Math.round(n * 100) / 100;

/** (attended / total) * 100, rounded to 2dp. 0 when there are no classes. */
export function calculateAttendance(attended, total) {
  if (!total || total === 0) return 0;
  return round2((attended / total) * 100);
}

export function getAttendanceStatus(percentage) {
  const required = ACADEMIC_RULES.REQUIRED_ATTENDANCE;
  return {
    percentage,
    required,
    met: percentage >= required,
    label: percentage >= required ? 'Requirement Met' : 'Requirement Not Met',
  };
}

/** Grade point for a mark out of 100 - identical bucket logic to the frontend. */
export function getGradePoint(marks) {
  for (const g of GRADE_POINT_MAP) {
    if (marks >= g.min && marks <= g.max) return g.point;
  }
  return 0;
}

export function getGradeLabel(marks) {
  for (const g of GRADE_POINT_MAP) {
    if (marks >= g.min && marks <= g.max) return g.label;
  }
  return 'F';
}

/** Best 2 of 3 quizzes: lowest excluded, max 30 (2 x 15). */
export function calculateBestTwoQuizzes(quizzes = []) {
  if (!quizzes.length) {
    return { best: [], excluded: [], countedMarks: 0, maxMarks: 0, percentage: 0 };
  }
  const sorted = [...quizzes].sort((a, b) => (b.marksObtained ?? 0) - (a.marksObtained ?? 0));
  const best = sorted.slice(0, ACADEMIC_RULES.QUIZ_COUNTED);
  const excluded = sorted.slice(ACADEMIC_RULES.QUIZ_COUNTED);
  const countedMarks = best.reduce((s, q) => s + (q.marksObtained ?? 0), 0);
  const maxMarks = best.length * ACADEMIC_RULES.QUIZ_MAX;
  const percentage = maxMarks ? round2((countedMarks / maxMarks) * 100) : 0;
  return { best, excluded, countedMarks, maxMarks, percentage };
}

export function calculateTheoryTotal(bestTwoMarks, internalMarks, endSemMarks) {
  return (bestTwoMarks || 0) + (internalMarks || 0) + (endSemMarks || 0);
}

/** Lab total: plain sum of every component (Lab 20 + EPP 30 + Q1 15 + Q2 15 + Daily 20 = 100). */
export function calculateLabTotal(components = []) {
  if (!components.length) return { total: 0, max: 0, percentage: 0 };
  const total = components.reduce((s, c) => s + (c.marks || 0), 0);
  const max = components.reduce((s, c) => s + (c.maxMarks || 0), 0);
  const percentage = max ? round2((total / max) * 100) : 0;
  return { total, max, percentage };
}

/** Internal components must add up to exactly 20 marks. */
export function validateInternalTotal(components = []) {
  const total = components.reduce((s, c) => s + (c.maxMarks || 0), 0);
  return {
    valid: total === ACADEMIC_RULES.INTERNAL_MAX,
    total,
    expected: ACADEMIC_RULES.INTERNAL_MAX,
    message: total === ACADEMIC_RULES.INTERNAL_MAX
      ? 'Valid (20/20)'
      : `Total is ${total}/20 - must equal 20`,
  };
}

/** SGPA = Σ(credit x gradePoint) / Σ(credits) */
export function calculateSGPA(subjects = []) {
  if (!subjects.length) return { sgpa: 0, totalCredits: 0, totalPoints: 0 };
  let totalCredits = 0;
  let totalPoints = 0;
  for (const s of subjects) {
    const gp = s.gradePoint ?? getGradePoint(s.marks ?? 0);
    const cr = s.credits || 0;
    totalCredits += cr;
    totalPoints += cr * gp;
  }
  const sgpa = totalCredits ? round2(totalPoints / totalCredits) : 0;
  return { sgpa, totalCredits, totalPoints: round2(totalPoints) };
}

/** CGPA = credit-weighted across semesters (never a plain average of SGPAs). */
export function calculateCGPA(semesterData = []) {
  if (!semesterData.length) return { cgpa: 0, totalCredits: 0, totalPoints: 0 };
  let totalCredits = 0;
  let totalPoints = 0;
  for (const sem of semesterData) {
    if (sem.subjects) {
      const r = calculateSGPA(sem.subjects);
      totalCredits += r.totalCredits;
      totalPoints += r.totalPoints;
    } else {
      totalCredits += sem.credits || 0;
      totalPoints += (sem.sgpa || 0) * (sem.credits || 0);
    }
  }
  const cgpa = totalCredits ? round2(totalPoints / totalCredits) : 0;
  return { cgpa, totalCredits, totalPoints: round2(totalPoints) };
}

export default {
  ACADEMIC_RULES,
  GRADE_POINT_MAP,
  round2,
  calculateAttendance,
  getAttendanceStatus,
  getGradePoint,
  getGradeLabel,
  calculateBestTwoQuizzes,
  calculateTheoryTotal,
  calculateLabTotal,
  validateInternalTotal,
  calculateSGPA,
  calculateCGPA,
};
