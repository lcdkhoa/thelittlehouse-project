/**
 * Shared helpers for QuizEditor* tests after D-258 (collapsed cards) + D-262
 * (type dialog + empty ModernEmptyState, no seeded starter question).
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

function labelMatcher(typeLabel: string | RegExp): RegExp {
  if (typeof typeLabel !== "string") return typeLabel;
  return new RegExp(typeLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}

/** Matches empty-state CTA ("Add the first question") or footer ("Add question"). */
export function addQuestionButtonName(name: string): boolean {
  return /add(?: the first)? question/i.test(name);
}

/** Wait until load finishes enough to show an add-question control. */
export async function waitForQuizEditorReady() {
  return screen.findByRole("button", { name: addQuestionButtonName });
}

/** After a wire-load fetch, wait for questions then expand collapsed cards. */
export async function expandLoadedQuiz(
  user: ReturnType<typeof userEvent.setup> = userEvent.setup(),
) {
  await screen.findByRole("button", { name: /expand all/i });
  await expandAllQuestions(user);
}

/** Pick the MediaSourceDialog link tab and paste a video URL. */
export async function attachVideoLink(url: string) {
  fireEvent.click(await screen.findByRole("button", { name: /insert link/i }));
  const urlField = await screen.findByRole("textbox", { name: /video url/i });
  fireEvent.change(urlField, { target: { value: url } });
  const insertBtn = screen.getByRole("button", { name: /^insert$/i });
  await waitFor(() => {
    if ((insertBtn as HTMLButtonElement).disabled) throw new Error("still disabled");
  });
  fireEvent.click(insertBtn);
}

/** Expand every question card so fields mount (Collapse unmountOnExit). */
export async function expandAllQuestions(
  user: ReturnType<typeof userEvent.setup> = userEvent.setup(),
) {
  const btn = screen.queryByRole("button", { name: /expand all/i });
  if (btn) {
    await user.click(btn);
    return;
  }
  // Loaded quizzes: wait for the toolbar once async fetch has populated questions.
  try {
    const expand = await screen.findByRole("button", { name: /expand all/i }, { timeout: 3000 });
    await user.click(expand);
  } catch {
    // Single freshly-created cards may already be expanded (no toolbar action needed).
  }
}

/**
 * Empty quizzes render ModernEmptyState (no seeded question). Create a
 * SINGLE_CHOICE (dialog default) and expand it so textboxes/options mount.
 */
export async function ensureStarterQuestion(
  user: ReturnType<typeof userEvent.setup> = userEvent.setup(),
) {
  await waitForQuizEditorReady();
  const emptyCta = screen.queryByRole("button", { name: /add the first question/i });
  if (emptyCta) {
    await user.click(emptyCta);
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^add question$/i }));
  }
  await expandAllQuestions(user);
}

/** Open the type dialog for question `index` (top-level or group child) and confirm `typeLabel`. */
export async function changeQuestionTypeAt(
  index: number,
  typeLabel: string | RegExp,
  user: ReturnType<typeof userEvent.setup> = userEvent.setup(),
) {
  const changeBtns = screen.getAllByRole("button", { name: /change question type/i });
  await user.click(changeBtns[index]);
  const dialog = await screen.findByRole("dialog");
  const label = labelMatcher(typeLabel);
  const radio = within(dialog).getByRole("radio", { name: label });
  await user.click(radio);
  await user.click(within(dialog).getByRole("button", { name: /^change type$/i }));
  await expandAllQuestions(user);
}

/** Open the type dialog for the first top-level question and confirm `typeLabel`. */
export async function changeQuestionType(
  typeLabel: string | RegExp,
  user: ReturnType<typeof userEvent.setup> = userEvent.setup(),
) {
  await changeQuestionTypeAt(0, typeLabel, user);
}

async function changeQuestionTypeAtFireEvent(index: number, typeLabel: string) {
  const changeBtns = screen.getAllByRole("button", { name: /change question type/i });
  fireEvent.click(changeBtns[index]);
  const dialog = await screen.findByRole("dialog");
  const radio = within(dialog).getByRole("radio", { name: labelMatcher(typeLabel) });
  fireEvent.click(radio);
  fireEvent.click(within(dialog).getByRole("button", { name: /^change type$/i }));
  const expandAll = screen.queryByRole("button", { name: /expand all/i });
  if (expandAll) fireEvent.click(expandAll);
}

/** @deprecated use changeQuestionTypeAt — kept for migrating combobox index call sites */
export async function switchComboAt(index: number, label: string) {
  await changeQuestionTypeAtFireEvent(index, label);
}

/** fireEvent variant for tests that don't use userEvent. */
export async function switchTypeWithFireEvent(typeLabel: string) {
  await changeQuestionTypeAtFireEvent(0, typeLabel);
}

/** fireEvent variant for indexed type changes (group children, etc.). */
export async function switchTypeWithFireEventAt(index: number, typeLabel: string) {
  await changeQuestionTypeAtFireEvent(index, typeLabel);
}

/** Open create dialog from the footer / empty CTA and confirm `typeLabel`. */
export async function addQuestionOfType(
  typeLabel: string | RegExp,
  user: ReturnType<typeof userEvent.setup> = userEvent.setup(),
) {
  await waitForQuizEditorReady();
  const add = screen.getByRole("button", { name: addQuestionButtonName });
  await user.click(add);
  const dialog = await screen.findByRole("dialog");
  const label = labelMatcher(typeLabel);
  await user.click(within(dialog).getByRole("radio", { name: label }));
  await user.click(within(dialog).getByRole("button", { name: /^add question$/i }));
  await expandAllQuestions(user);
}

/** Legacy combobox type switch — thin wrapper over changeQuestionType. */
export async function switchType(
  typeLabel: string,
  user: ReturnType<typeof userEvent.setup> = userEvent.setup(),
) {
  await changeQuestionType(typeLabel, user);
}
