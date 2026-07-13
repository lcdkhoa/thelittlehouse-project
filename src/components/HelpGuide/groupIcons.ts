import type SvgIcon from "@mui/material/SvgIcon";
import RocketLaunchOutlined from "@mui/icons-material/RocketLaunchOutlined";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import QuizOutlined from "@mui/icons-material/QuizOutlined";
import AssignmentTurnedInOutlined from "@mui/icons-material/AssignmentTurnedInOutlined";
import ForumOutlined from "@mui/icons-material/ForumOutlined";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import PaletteOutlined from "@mui/icons-material/PaletteOutlined";
import CreditCardOutlined from "@mui/icons-material/CreditCardOutlined";
import BackupOutlined from "@mui/icons-material/BackupOutlined";

export type IconComponent = typeof SvgIcon;

/** Keyed by `HelpGroupMeta.slug` (src/lib/help-content.ts). */
export const GROUP_ICONS: Record<string, IconComponent> = {
  getStarted: RocketLaunchOutlined,
  authoring: MenuBookOutlined,
  quiz: QuizOutlined,
  grading: AssignmentTurnedInOutlined,
  classroom: ForumOutlined,
  certificates: WorkspacePremiumOutlined,
  appearance: PaletteOutlined,
  billing: CreditCardOutlined,
  backup: BackupOutlined,
};
