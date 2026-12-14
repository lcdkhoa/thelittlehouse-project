import { Stack } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, mocked, userEvent, waitFor, within } from "storybook/test";
import { useAuth, type AuthState } from "@/contexts/AuthContext";
import ModernFavoriteButton from ".";

const ANONYMOUS_AUTH: AuthState = {
  user: null,
  isAuthenticated: false,
  isLoading: false,
  signOut: async () => {},
  refetchSession: async () => {},
};

const SIGNED_IN_AUTH: AuthState = {
  user: {
    id: "student-1",
    email: "hocvien@example.com",
    name: "Nguyễn Minh An",
    role: "student",
  },
  isAuthenticated: true,
  isLoading: false,
  signOut: async () => {},
  refetchSession: async () => {},
};

function stubFavoriteFetch(ok: boolean) {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ success: ok }), {
      status: ok ? 200 : 500,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;
  return () => {
    globalThis.fetch = prevFetch;
  };
}

const meta = {
  title: "Actions/ModernFavoriteButton",
  component: ModernFavoriteButton,
  args: {
    courseId: "khoa-toan-6",
    initialFavorited: false,
    size: "small",
  },
  argTypes: {
    size: { control: "inline-radio", options: ["small", "medium"] },
  },
  beforeEach: () => {
    mocked(useAuth).mockReturnValue(ANONYMOUS_AUTH);
  },
} satisfies Meta<typeof ModernFavoriteButton>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default course bookmark heart in anonymous state for exploring size and initial state. */
export const Playground: Story = {};

/** Use for signed-out visitors; clicking redirects to sign-in without calling the API. */
export const Anonymous: Story = {};

/** Use for signed-in learners toggling a bookmark on with optimistic UI and API persistence. */
export const SignedIn: Story = {
  beforeEach: () => {
    mocked(useAuth).mockReturnValue(SIGNED_IN_AUTH);
    return stubFavoriteFetch(true);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button");
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "true"));
    await waitFor(() => expect(button).toBeEnabled());
  },
};

/** Use when the learner has already bookmarked the course (filled Son accent heart). */
export const Favorited: Story = {
  args: { initialFavorited: true },
  beforeEach: () => {
    mocked(useAuth).mockReturnValue(SIGNED_IN_AUTH);
    return stubFavoriteFetch(true);
  },
};

/** Use when an optimistic toggle fails on the server and reverts with an error toast. */
export const ErrorRevert: Story = {
  beforeEach: () => {
    mocked(useAuth).mockReturnValue(SIGNED_IN_AUTH);
    return stubFavoriteFetch(false);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button");
    await userEvent.click(button);
    await waitFor(() => expect(button).toBeEnabled());
    await expect(button).toHaveAttribute("aria-pressed", "false");
  },
};

/** Compare small (card) and medium (header) heart sizes across both states. */
export const Sizes: Story = {
  render: (args) => (
    <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
      <ModernFavoriteButton {...args} size="small" initialFavorited={false} />
      <ModernFavoriteButton {...args} size="small" initialFavorited />
      <ModernFavoriteButton {...args} size="medium" initialFavorited={false} />
      <ModernFavoriteButton {...args} size="medium" initialFavorited />
    </Stack>
  ),
};
