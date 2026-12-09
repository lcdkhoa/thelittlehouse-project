import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernChip from "@/components/ModernChip";
import ModernTable, { type ModernTableColumn } from ".";

type Row = {
  id: string;
  name: string;
  email: string;
  progress: number;
  status: "active" | "invited";
};

const ROWS: Row[] = Array.from({ length: 8 }, (_, i) => ({
  id: `s${i + 1}`,
  name: [
    "Nguyễn An",
    "Trần Bình",
    "Lê Chi",
    "Phạm Dũng",
    "Hoàng Em",
    "Vũ Giang",
    "Đặng Hà",
    "Bùi Khánh",
  ][i],
  email: `hocsinh${i + 1}@example.com`,
  progress: (i * 13) % 100,
  status: i % 3 === 0 ? "invited" : "active",
}));

const COLUMNS: ModernTableColumn<Row>[] = [
  { key: "name", title: "Học sinh", width: "30%" },
  { key: "email", title: "Email" },
  { key: "progress", title: "Tiến độ", align: "right", renderFn: (r) => `${r.progress}%` },
  {
    key: "status",
    title: "Trạng thái",
    renderFn: (r) => (
      <ModernChip label={r.status === "active" ? "Đang học" : "Đã mời"} size="small" />
    ),
  },
];

const meta = {
  title: "Data/ModernTable",
  component: ModernTable<Row>,
  args: { columns: COLUMNS, data: ROWS, rowKey: "id", paginated: false },
} satisfies Meta<typeof ModernTable<Row>>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default unpaginated table for displaying small datasets. */
export const Playground: Story = {};

/** Use for server-paginated lists where page state lives in URL query params. */
export const Paginated: Story = {
  args: { paginated: true, page: 1, total: 42, pageSize: 8, basePath: "/teach/classes/demo" },
};

/** Use while the initial dataset is loading from the server. */
export const Loading: Story = { args: { loading: true } };

/** Use when a table query returns zero rows. */
export const Empty: Story = { args: { data: [], emptyMessage: "Lớp chưa có học sinh" } };
