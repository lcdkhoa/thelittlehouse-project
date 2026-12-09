import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import ModernPagination from ".";

const meta = {
  title: "Navigation/ModernPagination",
  component: ModernPagination,
  args: {
    page: 2,
    pageSize: 10,
    total: 85,
    basePath: "/teach/classes/demo",
  },
  parameters: {
    nextjs: {
      navigation: {
        pathname: "/teach/classes/demo",
        query: { page: "2" },
      },
    },
  },
} satisfies Meta<typeof ModernPagination>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default URL-driven pagination bar linking each page number to query params. */
export const Playground: Story = {};

/** Use when the user can switch rows per page while preserving active filter query params. */
export const WithPageSizeSelector: Story = {
  args: {
    pageSizeOptions: [10, 20, 50],
    defaultPageSize: 10,
    params: { status: "active" },
  },
};

function ClientPaginationDemo() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  return (
    <ModernPagination
      page={page}
      pageSize={pageSize}
      total={64}
      pageSizeOptions={[10, 20, 50]}
      onPageChange={setPage}
      onPageSizeChange={(nextSize) => {
        setPageSize(nextSize);
        setPage(1);
      }}
    />
  );
}

/** Use for client-side lists where page state is held in React state instead of the URL. */
export const ClientControlled: Story = {
  render: () => <ClientPaginationDemo />,
};

/** Use when the item count caption is already shown elsewhere in the panel header. */
export const HiddenLabel: Story = {
  args: {
    hideLabel: true,
  },
};

/** Use when total items fit on one page; renders only the count caption without page buttons. */
export const SinglePage: Story = {
  args: {
    page: 1,
    pageSize: 10,
    total: 6,
  },
};
