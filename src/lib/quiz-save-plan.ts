export type ExistingQuestionRef = {
  id: string;
  options: Array<{ id: string }>;
};

export type QuizSaveOptionPayload = {
  id?: string;
  text: string;
  isCorrect: boolean;
  mediaUrl?: string | null;
  mediaKind?: string | null;
};

export type QuizSaveQuestionPayload = {
  id?: string;
  options: QuizSaveOptionPayload[];
};

export type OptionUpdatePlan<O extends QuizSaveOptionPayload> = {
  id: string;
  payloadIndex: number;
  option: O;
};

export type OptionCreatePlan<O extends QuizSaveOptionPayload> = {
  payloadIndex: number;
  option: O;
};

export type QuestionUpdatePlan<Q extends QuizSaveQuestionPayload> = {
  id: string;
  payloadIndex: number;
  question: Q;
  optionUpdates: Array<OptionUpdatePlan<Q["options"][number]>>;
  optionCreates: Array<OptionCreatePlan<Q["options"][number]>>;
  optionDeletes: string[];
};

export type QuestionCreatePlan<Q extends QuizSaveQuestionPayload> = {
  payloadIndex: number;
  question: Q;
};

export type QuizSavePlan<Q extends QuizSaveQuestionPayload> = {
  updates: Array<QuestionUpdatePlan<Q>>;
  creates: Array<QuestionCreatePlan<Q>>;
  deletes: string[];
};

/**
 * Computes a diff plan for saving quiz questions and options by id membership.
 *
 * A payload question claims an existing row only when its `id` belongs to
 * `existing` and has not already been claimed by an earlier payload question.
 * Options are diffed the same way within the claimed question's own options.
 */
export function planQuizSave<Q extends QuizSaveQuestionPayload>(
  existing: ExistingQuestionRef[],
  payload: Q[],
): QuizSavePlan<Q> {
  const existingById = new Map(existing.map((q) => [q.id, q]));
  const claimedQuestions = new Set<string>();

  const updates: Array<QuestionUpdatePlan<Q>> = [];
  const creates: Array<QuestionCreatePlan<Q>> = [];

  for (let qi = 0; qi < payload.length; qi++) {
    const q = payload[qi];
    const match = q.id && !claimedQuestions.has(q.id) ? existingById.get(q.id) : undefined;

    if (!match) {
      creates.push({ payloadIndex: qi, question: q });
      continue;
    }

    claimedQuestions.add(match.id);
    const existingOptIds = new Set(match.options.map((o) => o.id));
    const claimedOpts = new Set<string>();
    const optionUpdates: Array<OptionUpdatePlan<Q["options"][number]>> = [];
    const optionCreates: Array<OptionCreatePlan<Q["options"][number]>> = [];

    for (let oi = 0; oi < q.options.length; oi++) {
      const opt = q.options[oi];
      if (opt.id && existingOptIds.has(opt.id) && !claimedOpts.has(opt.id)) {
        claimedOpts.add(opt.id);
        optionUpdates.push({ id: opt.id, payloadIndex: oi, option: opt });
      } else {
        optionCreates.push({ payloadIndex: oi, option: opt });
      }
    }

    const optionDeletes = match.options.filter((o) => !claimedOpts.has(o.id)).map((o) => o.id);
    updates.push({
      id: match.id,
      payloadIndex: qi,
      question: q,
      optionUpdates,
      optionCreates,
      optionDeletes,
    });
  }

  const deletes = existing.filter((q) => !claimedQuestions.has(q.id)).map((q) => q.id);

  return { updates, creates, deletes };
}
