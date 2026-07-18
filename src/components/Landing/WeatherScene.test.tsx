import { describe, it, expect } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import WeatherScene from "./WeatherScene";

const renderT = (isDay: boolean) =>
  render(
    <ThemeProvider theme={appTheme}>
      <WeatherScene isDay={isDay} />
    </ThemeProvider>,
  );

describe("WeatherScene", () => {
  it("renders the daytime scene layer after mount", () => {
    const { container } = renderT(true);
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it("renders the nighttime scene layer after mount", () => {
    const { container } = renderT(false);
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});
