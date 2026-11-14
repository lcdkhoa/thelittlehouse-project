import { fireEvent, screen } from "@testing-library/react";

export function openSettingsMenu() {
  fireEvent.click(screen.getByRole("button", { name: /^(Settings|Cài đặt)/i }));
}

export function openCourseMenuTile(name: string | RegExp) {
  openSettingsMenu();
  fireEvent.click(screen.getByText(name));
}

export function openCourseInfo() {
  openSettingsMenu();
  const matches = screen.getAllByText(/^(Settings|Course settings|Cài đặt chung)$/i);
  fireEvent.click(matches[matches.length - 1]);
}

export function openCourseFiles() {
  openCourseMenuTile(/^(Course files|Quản l[iíý] tệp)/i);
}
