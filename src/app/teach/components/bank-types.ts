import { QUESTION_TYPES } from "@/lib/validation";

/**
 * Types authorable in the question bank. CLASSIFICATION/GROUP (D-175) and
 * ORDERING (D-254) are created only inside a quiz — keep them out of bank
 * pickers so BankManager and BankPickerDialog stay in sync.
 */
export const BANK_TYPES = QUESTION_TYPES.filter(
  (t) => t !== "CLASSIFICATION" && t !== "GROUP" && t !== "ORDERING",
);

/**
 * Types that can be authored/edited in QuestionDialog (no blanks/pairs editor yet, #42 / D-490).
 * List filter and BankPickerDialog keep `BANK_TYPES` so imported FILL_BLANK/MATCHING rows stay
 * filterable and insertable.
 */
export const BANK_AUTHORABLE_TYPES = BANK_TYPES.filter(
  (t) => t !== "FILL_BLANK" && t !== "MATCHING",
);
