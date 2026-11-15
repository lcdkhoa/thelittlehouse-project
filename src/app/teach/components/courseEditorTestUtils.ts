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
  fireEvent.click(screen.getByText(/^(General settings|Cài đặt chung)$/i));
}

export function openCourseFiles() {
  openCourseMenuTile(/^(Course files|Quản l[iíý] tệp)/i);
}
