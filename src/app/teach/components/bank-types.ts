import { QUESTION_TYPES } from "@/lib/validation";

/**
 * Types authorable in the question bank. CLASSIFICATION/GROUP (D-175) and
 * ORDERING (D-254) are created only inside a quiz — keep them out of bank
 * pickers so BankManager and BankPickerDialog stay in sync.
 */
export const BANK_TYPES = QUESTION_TYPES.filter(
  (t) => t !== "CLASSIFICATION" && t !== "GROUP" && t !== "ORDERING",
);
