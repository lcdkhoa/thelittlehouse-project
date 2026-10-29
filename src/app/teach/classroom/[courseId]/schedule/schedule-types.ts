/** `ScheduleRow` after JSON serialisation (dates become ISO strings). */
export interface ScheduleRowDto {
  scope: "module" | "section" | "lesson";
  id: string;
  title: string;
  depth: 0 | 1 | 2;
  isAssignment: boolean;
  course: {
    availableFrom: string | null;
    availableUntil: string | null;
    dueAt: string | null;
    hasPassword: boolean;
  };
  override: {
    windowSet: boolean;
    availableFrom: string | null;
    availableUntil: string | null;
    dueSet: boolean;
    dueAt: string | null;
    passwordSet: boolean;
    hasPassword: boolean;
  } | null;
}
