import { expect } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";

/** Mở hộp thoại cấu hình bài học từ đầu bài và chờ dialog sẵn sàng. */
export async function openLessonConfig(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /lesson configuration|settings|cấu hình/i }));
  await screen.findByRole("dialog");
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByLabelText(/title|tiêu đề/i, { selector: "input" }),
    ),
  );
}

/** Bấm nút Lưu cấu hình trong hộp thoại cấu hình bài học. */
export function getConfigSaveButton() {
  return screen.getByRole("button", { name: /save lesson configuration|lưu cấu hình/i });
}
