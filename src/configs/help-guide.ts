// Static content model for the teacher help guide (`/help`). Pure data — no
// React/JSX — so it can be rendered by `HelpGuideView` and unit-tested on
// its own. Copy lives in i18n (`help.*` in src/i18n/messages/{vi,en}.ts);
// this file only holds structure + dotted key references.

export interface HelpStep {
  id: string;
  titleKey: string;
  bodyKey: string;
}

export interface HelpTopic {
  id: string;
  titleKey: string;
  noteKey?: string;
  tierBadge?: "premium" | "ultra";
  /** Omitted or empty => rendered as a "coming soon" stub chip, not a full card. */
  steps?: HelpStep[];
}

export interface HelpGroup {
  id: string;
  titleKey: string;
  descKey: string;
  topics: HelpTopic[];
}

function steps(topicKey: string, ids: string[]): HelpStep[] {
  return ids.map((id) => ({
    id,
    titleKey: `help.topics.${topicKey}.steps.${id}.title`,
    bodyKey: `help.topics.${topicKey}.steps.${id}.body`,
  }));
}

export const HELP_GUIDE: HelpGroup[] = [
  {
    id: "getStarted",
    titleKey: "help.groups.getStarted.title",
    descKey: "help.groups.getStarted.desc",
    topics: [
      {
        id: "createCourse",
        titleKey: "help.topics.createCourse.title",
        noteKey: "help.topics.createCourse.note",
        steps: steps("createCourse", ["step1", "step2", "step3", "step4"]),
      },
      {
        id: "inviteStudents",
        titleKey: "help.topics.inviteStudents.title",
        noteKey: "help.topics.inviteStudents.note",
        tierBadge: "premium",
        steps: steps("inviteStudents", ["step1", "step2"]),
      },
      {
        id: "courseSeries",
        titleKey: "help.topics.courseSeries.title",
        noteKey: "help.topics.courseSeries.note",
        steps: steps("courseSeries", ["step1"]),
      },
    ],
  },
  {
    id: "authoring",
    titleKey: "help.groups.authoring.title",
    descKey: "help.groups.authoring.desc",
    topics: [
      { id: "moduleTree", titleKey: "help.stubTopics.moduleTree" },
      { id: "blockEditor", titleKey: "help.stubTopics.blockEditor" },
    ],
  },
  {
    id: "quiz",
    titleKey: "help.groups.quiz.title",
    descKey: "help.groups.quiz.desc",
    topics: [
      {
        id: "addQuizQuestions",
        titleKey: "help.topics.addQuizQuestions.title",
        noteKey: "help.topics.addQuizQuestions.note",
        steps: steps("addQuizQuestions", ["step1", "step2", "step3"]),
      },
      {
        id: "questionBank",
        titleKey: "help.topics.questionBank.title",
        noteKey: "help.topics.questionBank.note",
        tierBadge: "premium",
        steps: steps("questionBank", ["step1", "step2", "step3"]),
      },
      {
        id: "proctoring",
        titleKey: "help.topics.proctoring.title",
        noteKey: "help.topics.proctoring.note",
        tierBadge: "premium",
        steps: steps("proctoring", ["step1", "step2", "step3"]),
      },
    ],
  },
  {
    id: "grading",
    titleKey: "help.groups.grading.title",
    descKey: "help.groups.grading.desc",
    topics: [
      {
        id: "createAssignment",
        titleKey: "help.topics.createAssignment.title",
        noteKey: "help.topics.createAssignment.note",
        steps: steps("createAssignment", ["step1", "step2"]),
      },
      {
        id: "gradeSubmissions",
        titleKey: "help.topics.gradeSubmissions.title",
        noteKey: "help.topics.gradeSubmissions.note",
        steps: steps("gradeSubmissions", ["step1", "step2"]),
      },
      {
        id: "gradebookExport",
        titleKey: "help.topics.gradebookExport.title",
        noteKey: "help.topics.gradebookExport.note",
        tierBadge: "ultra",
        steps: steps("gradebookExport", ["step1", "step2"]),
      },
    ],
  },
  {
    id: "classroom",
    titleKey: "help.groups.classroom.title",
    descKey: "help.groups.classroom.desc",
    topics: [
      { id: "discussion", titleKey: "help.stubTopics.discussion" },
      { id: "announcements", titleKey: "help.stubTopics.announcements" },
      { id: "coTeachers", titleKey: "help.stubTopics.coTeachers" },
      { id: "liveSessions", titleKey: "help.stubTopics.liveSessions" },
    ],
  },
  {
    id: "certificates",
    titleKey: "help.groups.certificates.title",
    descKey: "help.groups.certificates.desc",
    topics: [
      { id: "certConfig", titleKey: "help.stubTopics.certConfig" },
      { id: "certTemplate", titleKey: "help.stubTopics.certTemplate" },
      { id: "certRevocation", titleKey: "help.stubTopics.certRevocation" },
    ],
  },
  {
    id: "appearance",
    titleKey: "help.groups.appearance.title",
    descKey: "help.groups.appearance.desc",
    topics: [
      { id: "accentColor", titleKey: "help.stubTopics.accentColor" },
      { id: "themeSkin", titleKey: "help.stubTopics.themeSkin" },
    ],
  },
  {
    id: "billing",
    titleKey: "help.groups.billing.title",
    descKey: "help.groups.billing.desc",
    topics: [
      { id: "comparePlans", titleKey: "help.stubTopics.comparePlans" },
      { id: "upgrade", titleKey: "help.stubTopics.upgrade" },
      { id: "vietqr", titleKey: "help.stubTopics.vietqr" },
      { id: "discountCodes", titleKey: "help.stubTopics.discountCodes" },
    ],
  },
  {
    id: "backup",
    titleKey: "help.groups.backup.title",
    descKey: "help.groups.backup.desc",
    topics: [
      { id: "backupDownload", titleKey: "help.stubTopics.backupDownload" },
      { id: "backupRestore", titleKey: "help.stubTopics.backupRestore" },
    ],
  },
];
