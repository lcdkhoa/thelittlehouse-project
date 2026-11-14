export interface RubricCriterion {
  title: string;
  description?: string;
  maxPoints: number;
}

export interface Attachment {
  key: string;
  name: string;
  size: number;
  mime: string;
  url?: string | null;
}

export interface SubmissionRow {
  id: string;
  status: "SUBMITTED" | "GRADED" | "RETURNED";
  grade: number | null;
  submittedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    image: string | null;
  };
}

export interface SubmissionDetail extends SubmissionRow {
  feedback: string | null;
  rubricScores: { title: string; score: number; questionId?: string }[] | null;
  content: unknown;
  attachments: Attachment[];
}

export interface OverdueStudent {
  userId: string;
  name: string | null;
  dueAt: Date | string;
}

export interface CommentTemplateItem {
  id: string;
  text: string;
  createdAt: string;
}

export type StudentItem =
  { kind: "SUBMISSION"; row: SubmissionRow } | { kind: "OVERDUE"; student: OverdueStudent };
