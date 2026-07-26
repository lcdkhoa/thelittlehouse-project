"use client";

import {
  Box,
  Checkbox,
  CircularProgress,
  Collapse,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Radio,
  Stack,
  Switch,
  Tooltip,
  Typography,
} from "@mui/material";
import MathText, { hasMath } from "@/components/BlockEditor/render/MathText";
import ModernButton from "@/components/ModernButton";
import {
  UploadIcon,
  PlusIcon,
  LockIcon,
  ChevronIcon,
  TrashIcon,
  CalculatorIcon,
  ImageIcon,
  VideoIcon,
  XIcon,
  CheckIcon,
  PencilIcon,
  StackIcon,
} from "@/components/icons";
import { tokens } from "@/styles/color";
import AudiotrackOutlinedIcon from "@mui/icons-material/AudiotrackOutlined";
import MathInputDialog from "@/components/quiz/MathInputDialog";
import ImagePickerDialog from "@/components/Media/ImagePickerDialog";
import MediaSourceDialog from "@/components/Media/MediaSourceDialog";
import { AUTOSAVE_DEFAULT_INTERVAL, clampInterval } from "@/lib/autosave-pref";
import ModernTextField from "@/components/ModernTextField";
import ModernDialog from "@/components/ModernDialog";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import SaveStatus from "@/components/SaveStatus";
import { QUESTION_TYPE_META, QuestionTypeIcon } from "@/components/quiz/questionTypeMeta";
import QuestionTypeDialog from "@/components/quiz/QuestionTypeDialog";
import ModernEmptyState from "@/components/ModernEmptyState";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernChip from "@/components/ModernChip";
import NumberBadge from "@/components/NumberBadge";
import JsonImportPreviewDialog, {
  JSON_IMPORT_FILE_ERROR_CODES,
  type JsonImportReportView,
} from "@/components/quiz/JsonImportPreviewDialog";
import { useRouter } from "nextjs-toploader/app";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
import { FEATURES } from "@/configs/features";
import { apiFetch } from "@/lib/api-fetch";
import { QUESTION_TYPES } from "@/lib/validation";
import type { ChartData } from "@/lib/chart-question";
import { GROUP_CHILD_TYPES } from "@/lib/group-question";
import { splitOutsideMath } from "@/lib/math-answer";
import { isOwnershipLost } from "@/utils/ownership-lost";
import { duplicateBlankOptions } from "@/lib/fill-blank-question";
import { duplicateRightTexts, resolveMatchStyle, type MatchStyle } from "@/lib/matching-question";
import { duplicateItemTexts, splitOrderingLines, type OrderingData } from "@/lib/ordering-question";
import { AUDIO_MAX_PLAYS_LIMIT, resolveAudioMaxPlays } from "@/lib/quiz-audio-plays";
import {
  readQuestionTranscript,
  resolveReveal,
  TRANSCRIPT_MAX_LEN,
  type TranscriptReveal,
} from "@/lib/audio-transcript";
import BankPickerDialog, { type BankQuestionFull } from "./BankPickerDialog";
import ChartQuestionFields, {
  chartDraftIssues,
  emptyChartData,
  normalizeChartData,
  toWireChart,
} from "./ChartQuestionFields";

// One image/video/audio attachment (quiz_media, D-140; AUDIO added D-192). url =
// Cloudinary image, YouTube/Vimeo/direct video URL, or R2/direct audio URL; kind
// drives how the player renders it.
type Media = { url: string; kind: "IMAGE" | "VIDEO" | "AUDIO" };
type Option = { text: string; isCorrect: boolean; media: Media | null };
// FILL_BLANK: one blank per entry; `accept` holds accepted answers joined by "|".
// Dictation (D-192) is just a FILL_BLANK whose prompt carries an AUDIO attachment —
// no separate question type; the shared QuizQuestionItem renders the prompt audio.
// `distractors` are the WRONG answers offered beside the correct one; any entry
// flips this blank to a dropdown for the learner (D-253). Empty ⇒ typed input.
type Blank = { accept: string; distractors: string[] };
type Pair = { left: string; right: string; leftMedia: Media | null; rightMedia: Media | null };
type TFn = (key: string, params?: Record<string, string | number>) => string;

/** Opens the media picker (image / video-URL / audio-source dialog) for a field. */
type OpenMediaPicker = (kind: "IMAGE" | "VIDEO" | "AUDIO", onPick: (url: string) => void) => void;

/** Opens the visual formula editor for a field, inserting `$…$` at the cursor. */
type OpenMathEditor = (
  currentValue: string,
  onConfirm: (newValue: string) => void,
  inputElement: HTMLTextAreaElement | HTMLInputElement | null,
) => void;

/** Live KaTeX preview shown under a quiz field when it contains `$…$` math. */
function MathPreview({ text }: { text: string }) {
  const { t } = useTranslation();
  if (!hasMath(text)) return null;
  return (
    <Box
      sx={{
        mt: 1,
        p: 1.5,
        borderRadius: 1.5,
        border: "1px dashed",
        borderColor: "divider",
        bgcolor: "background.paper",
        position: "relative",
        display: "flex",
        flexDirection: "column",
        gap: 0.75,
      }}
    >
      <Typography
        variant="caption"
        sx={{
          fontFamily: "monospace",
          fontSize: "10px",
          fontWeight: 700,
          letterSpacing: "0.06em",
          color: "primary.main",
          textTransform: "uppercase",
          userSelect: "none",
        }}
      >
        {t("teach.quiz.mathPreview")}
      </Typography>
      <Box sx={{ color: "text.primary" }}>
        <MathText text={text} />
      </Box>
    </Box>
  );
}
// CLASSIFICATION drafts (D-175): categories (bins) + cards, each card assigned a
// correct category. Text-only in the editor (media on cards is not authored here).
type ClassCategory = { id: string; label: string };
type ClassCard = { id: string; text: string; categoryId: string };
type ClassificationDraft = {
  categories: ClassCategory[];
  cards: ClassCard[];
  partialCredit: boolean;
};
// GROUP draft (D-175): a shared stimulus + child sub-exercises. Each child is a
// Question draft (its own `group` stays empty — nesting is not allowed).
type GroupDraft = { stimulus: string; children: Question[] };

type Question = {
  prompt: string;
  type: string;
  points: number;
  explanation: string;
  // In-video checkpoint timestamp (seconds). "" = end-of-lesson question.
  atSeconds: string;
  media: Media | null;
  options: Option[];
  blanks: Blank[];
  pairs: Pair[];
  // Per-gap credit for FILL_BLANK (D-253). Default off, so a stored question keeps
  // the score it had and there is no old-vs-new split in the editor.
  blankPartial: boolean;
  matchPartial: boolean;
  // MATCHING distractors: answers belonging to no pair, so there are more answers
  // than rows (APTIS Multiple Matching, D-249). Text only — no media.
  extraRights: string[];
  // How many times a learner may start playing this question's audio (D-250).
  // 0 = unlimited. Applies to EVERY type — a choice question with an audio prompt
  // is the main use case — so it lives outside the MATCHING-only fields.
  audioMaxPlays: number;
  // Transcript override + reveal policy for an audio prompt (D-251). Empty string =
  // no override, i.e. fall back to the audio FILE's own transcript. Free on every
  // plan, so there is no padlock on these two.
  audioTranscript: string;
  audioTranscriptReveal: TranscriptReveal;
  // How the learner answers a MATCHING question: dot-to-dot or one select per row.
  matchStyle: MatchStyle;
  // Interactive chart config incl. the answer key (CHART type, D-141).
  chart: ChartData;
  // CLASSIFICATION / GROUP config incl. answer keys (D-175).
  classification: ClassificationDraft;
  // ORDERING config (D-254). The array order IS the answer key; the raw textarea string
  // stays local to OrderingFields.
  ordering: OrderingData;
  group: GroupDraft;
  // Stable id when this Question is used as a GROUP child (wire/composite key).
  childId?: string;
};

// Deterministic client id generator (counter-based → stable across SSR/hydrate,
// and monotonic so newly-added ids never collide within a session). Loaded
// payloads are re-mapped through fresh ids, so cross-session stability isn't
// required — category/card/child ids only need internal consistency per payload.
let _cid = 0;
const cid = (p = "c"): string => `${p}${_cid++}`;

const emptyClassification = (): ClassificationDraft => {
  const c1 = cid("cat");
  const c2 = cid("cat");
  return {
    categories: [
      { id: c1, label: "" },
      { id: c2, label: "" },
    ],
    // Cards are authored per-category via the answers textarea (D-175 UX refresh).
    cards: [],
    partialCredit: true,
  };
};

// ORDERING starts empty: the teacher pastes the whole paragraph into one textarea, one
// sentence per line, so there is no "add a row" step to seed (D-254).
const emptyOrdering = (): OrderingData => ({ items: [], partialCredit: true });

// Fields shared by every Question draft (excludes `type`/`group`/`childId`, which
// each constructor sets — keeps GROUP construction non-recursive).
const baseQuestionFields = () => ({
  prompt: "",
  points: 1,
  explanation: "",
  atSeconds: "",
  media: null as Media | null,
  options: [
    { text: "", isCorrect: true, media: null },
    { text: "", isCorrect: false, media: null },
  ] as Option[],
  blanks: [{ accept: "", distractors: [] }] as Blank[],
  pairs: [
    { left: "", right: "", leftMedia: null, rightMedia: null },
    { left: "", right: "", leftMedia: null, rightMedia: null },
  ] as Pair[],
  blankPartial: false,
  matchPartial: true,
  extraRights: [] as string[],
  matchStyle: "connect" as MatchStyle,
  audioMaxPlays: 0,
  audioTranscript: "",
  audioTranscriptReveal: "after_submit" as TranscriptReveal,
  chart: emptyChartData(),
  classification: emptyClassification(),
  ordering: emptyOrdering(),
});

// A GROUP child: a Question draft with an empty (inert) group of its own.
const emptyChild = (): Question => ({
  ...baseQuestionFields(),
  type: "SINGLE_CHOICE",
  group: { stimulus: "", children: [] },
  childId: cid("child"),
});
const emptyGroup = (): GroupDraft => ({ stimulus: "", children: [emptyChild()] });

const emptyQuestion = (): Question => ({
  ...baseQuestionFields(),
  type: "SINGLE_CHOICE",
  group: emptyGroup(),
});

/** Apply a question-type switch, preserving TRUE_FALSE / GROUP init side-effects. */
function applyQuestionType(q: Question, newType: string): Question {
  let next: Question = { ...q, type: newType };
  if (newType === "TRUE_FALSE") {
    next = {
      ...next,
      options: [
        { text: "", isCorrect: true, media: null },
        { text: "", isCorrect: false, media: null },
      ],
    };
  } else if (q.type === "TRUE_FALSE") {
    next = {
      ...next,
      options: [
        { text: "", isCorrect: true, media: null },
        { text: "", isCorrect: false, media: null },
      ],
    };
  }
  if (newType === "GROUP" && next.group.children.length === 0) {
    next = { ...next, group: emptyGroup() };
  }
  return next;
}

function createQuestionOfType(type: string): Question {
  return applyQuestionType(emptyQuestion(), type);
}

function createChildOfType(type: string): Question {
  return applyQuestionType(emptyChild(), type);
}

/** Read a stored media pair (flat url+kind, or a nested object) into `Media | null`. */
function toMedia(url?: string | null, kind?: string | null): Media | null {
  return url && (kind === "IMAGE" || kind === "VIDEO" || kind === "AUDIO") ? { url, kind } : null;
}

/** Structural equality for two media slots (used by the dirty check). */
function mediaEq(a: Media | null, b: Media | null): boolean {
  return (a?.url ?? null) === (b?.url ?? null) && (a?.kind ?? null) === (b?.kind ?? null);
}

// Wire question shape as returned by GET /quiz (owner/authoring view) — also the
// shape of a GROUP child. `mapWireQuestion` handles both (children recurse).
type WireQuestion = {
  id?: string;
  prompt: string;
  type: string;
  points: number;
  explanation?: string | null;
  atSeconds?: number | null;
  mediaUrl?: string | null;
  mediaKind?: string | null;
  options?: {
    text: string;
    isCorrect: boolean;
    mediaUrl?: string | null;
    mediaKind?: string | null;
  }[];
  data?: {
    blanks?: { accept: string[]; distractors?: string[] }[];
    blankPartial?: boolean;
    pairs?: { left: string; right: string; leftMedia?: Media | null; rightMedia?: Media | null }[];
    matchPartial?: boolean;
    extraRights?: string[];
    matchStyle?: MatchStyle;
    audioMaxPlays?: number;
    audioTranscript?: string;
    audioTranscriptReveal?: TranscriptReveal;
    chart?: unknown;
    classification?: {
      categories: { id: string; label: string }[];
      cards: { id: string; text?: string; categoryId: string }[];
      partialCredit?: boolean;
    };
    ordering?: { items: string[]; partialCredit?: boolean };
    group?: { stimulus?: string; children: WireQuestion[] };
  } | null;
};

/** Map a wire question (or GROUP child) into an editor draft. */
function mapWireQuestion(q: WireQuestion): Question {
  const base = baseQuestionFields();
  return {
    ...base,
    type: q.type,
    prompt: q.prompt,
    points: q.points,
    explanation: q.explanation ?? "",
    atSeconds: q.atSeconds != null ? String(q.atSeconds) : "",
    media: toMedia(q.mediaUrl, q.mediaKind),
    childId: q.id ?? cid("child"),
    options: q.options?.length
      ? q.options.map((o) => ({
          text: o.text,
          isCorrect: Boolean(o.isCorrect),
          media: toMedia(o.mediaUrl, o.mediaKind),
        }))
      : base.options,
    blanks: q.data?.blanks?.length
      ? q.data.blanks.map((b) => ({
          accept: b.accept.join("|"),
          distractors: b.distractors ?? [],
        }))
      : [{ accept: "", distractors: [] }],
    pairs:
      q.data?.pairs && q.data.pairs.length >= 2
        ? q.data.pairs.map((p) => ({
            left: p.left,
            right: p.right,
            leftMedia: p.leftMedia ?? null,
            rightMedia: p.rightMedia ?? null,
          }))
        : base.pairs,
    // Absent ⇒ all-or-nothing, so a stored question keeps its score (D-253).
    blankPartial: q.data?.blankPartial ?? false,
    matchPartial: q.data?.matchPartial ?? true,
    extraRights: q.data?.extraRights ?? [],
    matchStyle: resolveMatchStyle(q.data?.matchStyle),
    audioMaxPlays: resolveAudioMaxPlays(q.data),
    // Read through the shared resolvers so the editor agrees with the server on
    // what an absent key means (D-251): no override, and after_submit.
    audioTranscript: readQuestionTranscript(q.data) ?? "",
    audioTranscriptReveal: resolveReveal(q.data),
    chart: q.data?.chart ? normalizeChartData(q.data.chart) : emptyChartData(),
    classification: q.data?.classification
      ? {
          categories: q.data.classification.categories.map((c) => ({ id: c.id, label: c.label })),
          cards: q.data.classification.cards.map((c) => ({
            id: c.id,
            text: c.text ?? "",
            categoryId: c.categoryId,
          })),
          partialCredit: q.data.classification.partialCredit ?? true,
        }
      : emptyClassification(),
    ordering: q.data?.ordering
      ? {
          items: [...q.data.ordering.items],
          partialCredit: q.data.ordering.partialCredit ?? true,
        }
      : emptyOrdering(),
    group: q.data?.group
      ? {
          stimulus: q.data.group.stimulus ?? "",
          children: q.data.group.children.map(mapWireQuestion),
        }
      : { stimulus: "", children: [] },
  };
}

/** Serialize a GROUP child draft into its wire shape (options inline, no atSeconds). */
function serializeChild(c: Question) {
  const isChoice = c.type === "SINGLE_CHOICE" || c.type === "MULTIPLE_CHOICE";
  return {
    /* v8 ignore next -- every GROUP child is constructed by emptyChild() or
       mapWireQuestion, both of which always assign a childId; this fallback
       guards a shape that can't occur via any authoring path. */
    id: c.childId ?? cid("child"),
    type: c.type,
    prompt: c.prompt,
    points: c.points,
    explanation: c.explanation || undefined,
    options: isChoice
      ? c.options.map((o) => ({
          text: o.text,
          isCorrect: o.isCorrect,
          mediaUrl: o.media?.url ?? null,
          mediaKind: o.media?.kind ?? null,
        }))
      : [],
    data: withAudioSettings(
      c.type === "FILL_BLANK"
        ? serializeFillBlank(c)
        : c.type === "MATCHING"
          ? serializeMatching(c)
          : c.type === "CLASSIFICATION"
            ? { classification: serializeClassification(c.classification) }
            : c.type === "ORDERING"
              ? { ordering: serializeOrdering(c.ordering) }
              : undefined,
      c,
    ),
  };
}

/**
 * Fold the audio settings — play budget (D-250) and transcript + reveal (D-251) —
 * into a question's `data` regardless of type: an audio prompt on a plain choice
 * question is the main use case, and choice types otherwise have no `data` at all.
 *
 * Each key is omitted at its default, so a question that configures none of them
 * stores exactly what it stored before these features existed. In particular an
 * omitted `audioTranscriptReveal` already MEANS after_submit server-side
 * (`resolveReveal`), so writing the default would just bloat every question.
 */
function withAudioSettings<T extends object | undefined>(
  data: T,
  q: Pick<Question, "audioMaxPlays" | "audioTranscript" | "audioTranscriptReveal">,
) {
  const extra: Record<string, unknown> = {};
  if (q.audioMaxPlays > 0) extra.audioMaxPlays = q.audioMaxPlays;
  const transcript = q.audioTranscript.trim();
  if (transcript) extra.audioTranscript = transcript;
  if (q.audioTranscriptReveal === "always") extra.audioTranscriptReveal = "always";
  if (Object.keys(extra).length === 0) return data;
  return { ...(data ?? {}), ...extra };
}

/**
 * The MATCHING `data` payload, shared by the top-level question and a GROUP child
 * so the two can never drift (D-249). `extraRights` is omitted entirely when empty
 * so a question that uses no distractor stores exactly what it stored before.
 */
function serializeMatching(q: Question) {
  const extraRights = serializeExtraRights(q.extraRights);
  return {
    pairs: serializePairs(q.pairs),
    matchPartial: q.matchPartial,
    matchStyle: q.matchStyle,
    ...(extraRights.length ? { extraRights } : {}),
  };
}

/** Trim + drop blank distractor rows the teacher left empty. */
function serializeExtraRights(list: string[]) {
  return list.map((r) => r.trim()).filter((r) => r !== "");
}

function serializeBlanks(blanks: Blank[]) {
  return blanks
    .map((b) => {
      const distractors = b.distractors.map((d) => d.trim()).filter(Boolean);
      return {
        accept: b.accept
          .split("|")
          .map((s) => s.trim())
          .filter(Boolean),
        // Omitted entirely when empty, so a typed blank stores exactly what it
        // stored before this feature existed (D-253).
        ...(distractors.length ? { distractors } : {}),
      };
    })
    .filter((b) => b.accept.length > 0);
}

/** The FILL_BLANK `data` payload, shared by the top-level question and a GROUP
 *  child so the two can never drift. `blankPartial` is omitted unless on. */
function serializeFillBlank(q: Question) {
  return {
    blanks: serializeBlanks(q.blanks),
    ...(q.blankPartial ? { blankPartial: true } : {}),
  };
}
function serializePairs(pairs: Pair[]) {
  return pairs
    .filter((p) => p.left.trim() && p.right.trim())
    .map((p) => ({
      left: p.left.trim(),
      right: p.right.trim(),
      leftMedia: p.leftMedia ?? null,
      rightMedia: p.rightMedia ?? null,
    }));
}
function serializeClassification(c: ClassificationDraft) {
  return {
    categories: c.categories.map((x) => ({ id: x.id, label: x.label.trim() })),
    cards: c.cards.map((x) => ({ id: x.id, text: x.text.trim(), categoryId: x.categoryId })),
    partialCredit: c.partialCredit,
  };
}
function serializeOrdering(o: OrderingData) {
  // Items are already trimmed by splitOrderingLines; trim again so a payload loaded from the
  // wire and saved untouched is normalised the same way.
  return { items: o.items.map((s) => s.trim()), partialCredit: o.partialCredit };
}

/**
 * Single "Chèn" (insert) button that opens a menu of insert actions — formula
 * (always available) + image/video (gated by quiz_media). Replaces the former
 * standalone formula icon on every quiz field.
 */
function InsertMenu({
  onFormula,
  onImage,
  onVideo,
  onAudio,
  canMedia,
  onLockedMedia,
  mediaEnabled = true,
  t,
}: {
  onFormula: () => void;
  onImage: () => void;
  onVideo: () => void;
  onAudio: () => void;
  canMedia: boolean;
  onLockedMedia: () => void;
  // false = formula-only field (e.g. explanation, which has no media slot).
  mediaEnabled?: boolean;
  t: TFn;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const run = (fn: () => void) => {
    setAnchor(null);
    fn();
  };
  return (
    <>
      <Tooltip title={t("teach.quiz.insert.button")} arrow>
        <IconButton
          size="small"
          aria-label={t("teach.quiz.insert.button")}
          onClick={(e) => setAnchor(e.currentTarget)}
          sx={{ color: "text.secondary" }}
        >
          <PlusIcon size={18} />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
        <MenuItem onClick={() => run(onFormula)}>
          <ListItemIcon>
            <CalculatorIcon size={18} />
          </ListItemIcon>
          <ListItemText>{t("teach.quiz.insert.formula")}</ListItemText>
        </MenuItem>
        {mediaEnabled ? (
          <MenuItem onClick={() => run(canMedia ? onImage : onLockedMedia)}>
            <ListItemIcon>
              {canMedia ? <ImageIcon size={18} /> : <LockIcon size={18} />}
            </ListItemIcon>
            <ListItemText>{t("teach.quiz.insert.image")}</ListItemText>
          </MenuItem>
        ) : null}
        {mediaEnabled ? (
          <MenuItem onClick={() => run(canMedia ? onVideo : onLockedMedia)}>
            <ListItemIcon>
              {canMedia ? <VideoIcon size={18} /> : <LockIcon size={18} />}
            </ListItemIcon>
            <ListItemText>{t("teach.quiz.insert.video")}</ListItemText>
          </MenuItem>
        ) : null}
        {mediaEnabled ? (
          <MenuItem onClick={() => run(canMedia ? onAudio : onLockedMedia)}>
            <ListItemIcon>
              {canMedia ? <AudiotrackOutlinedIcon sx={{ fontSize: 18 }} /> : <LockIcon size={18} />}
            </ListItemIcon>
            <ListItemText>{t("teach.quiz.insert.audio")}</ListItemText>
          </MenuItem>
        ) : null}
      </Menu>
    </>
  );
}

/**
 * End adornment for a formula-only field — the answer fields that have no media
 * slot (fill-blank answers/variants, classification labels/cards; D-183). Same
 * "Chèn" menu as every other quiz field, with the image/video items suppressed.
 */
function FormulaAdornment({ t, onFormula }: { t: TFn; onFormula: () => void }) {
  return (
    <InputAdornment position="end" sx={{ alignSelf: "flex-start", mt: 0.25 }}>
      <InsertMenu
        t={t}
        canMedia={false}
        onLockedMedia={() => {}}
        mediaEnabled={false}
        onFormula={onFormula}
        onImage={() => {}}
        onVideo={() => {}}
        onAudio={() => {}}
      />
    </InputAdornment>
  );
}

/** Compact preview of an attached image/video + a remove button. */
function MediaThumb({ media, onRemove, t }: { media: Media | null; onRemove: () => void; t: TFn }) {
  if (!media) return null;
  return (
    <Box
      sx={{
        mt: 1,
        position: "relative",
        display: "inline-flex",
        maxWidth: "100%",
        borderRadius: 1.5,
        border: "1px solid",
        borderColor: "divider",
        overflow: "hidden",
        bgcolor: "background.paper",
      }}
    >
      {media.kind === "IMAGE" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={media.url}
          alt=""
          style={{ maxHeight: 120, maxWidth: 220, objectFit: "contain", display: "block" }}
        />
      ) : (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, px: 1.5, py: 1, maxWidth: 260 }}>
          {media.kind === "AUDIO" ? (
            <AudiotrackOutlinedIcon sx={{ fontSize: 18, color: "primary.main", flexShrink: 0 }} />
          ) : (
            <VideoIcon size={18} sx={{ color: "primary.main", flexShrink: 0 }} />
          )}
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, display: "block" }}>
              {t(media.kind === "AUDIO" ? "teach.quiz.insert.audio" : "teach.quiz.insert.video")}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
              {media.url}
            </Typography>
          </Box>
        </Stack>
      )}
      <IconButton
        size="small"
        aria-label={t("teach.quiz.insert.removeMedia")}
        onClick={onRemove}
        sx={{
          position: "absolute",
          top: 2,
          right: 2,
          bgcolor: "background.paper",
          "&:hover": { bgcolor: "action.hover" },
        }}
      >
        <XIcon size={15} />
      </IconButton>
    </Box>
  );
}

/**
 * Everything below a question card's header. Split out of QuestionEditorItem so a
 * collapsed card mounts nothing but its header: with dozens of questions the field
 * trees (textareas, option rows, math previews) are what make the page heavy.
 */
type QuestionBodyProps = {
  q: Question;
  qi: number;
  videoMode: boolean;
  updateQuestion: (qi: number, patch: Partial<Question>) => void;
  setOption: (qi: number, oi: number, patch: Partial<Option>) => void;
  t: TFn;
  onOpenMathEditor: OpenMathEditor;
  canMedia: boolean;
  onLockedMedia: () => void;
  onOpenMediaPicker: OpenMediaPicker;
  errors: Record<string, string>;
  onRequestAddChild: () => void;
  onRequestChangeChildType: (ci: number) => void;
};

const QuestionEditorBody = memo(
  ({
    q,
    qi,
    videoMode,
    updateQuestion,
    setOption,
    t,
    onOpenMathEditor,
    canMedia,
    onLockedMedia,
    onOpenMediaPicker,
    errors,
    onRequestAddChild,
    onRequestChangeChildType,
  }: QuestionBodyProps) => {
    const promptRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
    const explanationRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
    const optionRefs = useRef<Record<number, HTMLTextAreaElement | HTMLInputElement | null>>({});
    // Shared "Chèn" adornment for a text field: formula (at cursor) + image/video.
    const fieldInsert = (
      value: string,
      setValue: (v: string) => void,
      getEl: () => HTMLTextAreaElement | HTMLInputElement | null,
      setMedia: (m: Media) => void,
      mediaEnabled = true,
    ) => (
      <InsertMenu
        t={t}
        canMedia={canMedia}
        onLockedMedia={onLockedMedia}
        mediaEnabled={mediaEnabled}
        onFormula={() => onOpenMathEditor(value, setValue, getEl())}
        onImage={() => onOpenMediaPicker("IMAGE", (url) => setMedia({ url, kind: "IMAGE" }))}
        onVideo={() => onOpenMediaPicker("VIDEO", (url) => setMedia({ url, kind: "VIDEO" }))}
        onAudio={() => onOpenMediaPicker("AUDIO", (url) => setMedia({ url, kind: "AUDIO" }))}
      />
    );
    return (
      <Stack spacing={1.5}>
        <Box>
          <ModernTextField
            inputRef={promptRef}
            label={t("teach.quiz.prompt")}
            value={q.prompt}
            onChange={(e) => updateQuestion(qi, { prompt: e.target.value })}
            required
            fullWidth
            kind="textarea"
            minRows={2}
            error={!!errors.prompt}
            helperText={errors.prompt}
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end" sx={{ alignSelf: "flex-start", mt: 0.5 }}>
                    {fieldInsert(
                      q.prompt,
                      (val) => updateQuestion(qi, { prompt: val }),
                      () => promptRef.current,
                      (m) => updateQuestion(qi, { media: m }),
                    )}
                  </InputAdornment>
                ),
              },
            }}
          />
          <MathPreview text={q.prompt} />
          <MediaThumb media={q.media} onRemove={() => updateQuestion(qi, { media: null })} t={t} />
          {/* Play budget for an audio prompt (D-250). Only meaningful for AUDIO,
                so it appears with the attachment and disappears with it. */}
          {q.media?.kind === "AUDIO" ? (
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, mt: 1 }}>
              <ModernTextField
                label={t("teach.quiz.audioMaxPlays")}
                type="number"
                size="small"
                value={q.audioMaxPlays}
                onChange={(e) =>
                  updateQuestion(qi, {
                    audioMaxPlays: Math.max(
                      0,
                      Math.min(AUDIO_MAX_PLAYS_LIMIT, Number(e.target.value) || 0),
                    ),
                  })
                }
                sx={{ width: 170 }}
              />
              <ModernHelpTooltip
                title={t("teach.quiz.audioMaxPlaysHint")}
                variant="info"
                bare
                ariaLabel={t("teach.quiz.audioMaxPlays")}
              />
            </Stack>
          ) : null}
          {/* Transcript of the audio prompt + when the learner may read it
                (D-251). Free on every plan, so no padlock. Appears with the audio
                attachment and disappears with it, like the play budget above. */}
          {q.media?.kind === "AUDIO" ? (
            <>
              <ModernTextField
                label={t("teach.quiz.audioTranscript")}
                multiline
                minRows={3}
                size="small"
                fullWidth
                value={q.audioTranscript}
                onChange={(e) =>
                  updateQuestion(qi, {
                    audioTranscript: e.target.value.slice(0, TRANSCRIPT_MAX_LEN),
                  })
                }
                helperText={t("teach.quiz.audioTranscriptHint")}
                sx={{ mt: 1 }}
              />
              <ModernTextField
                select
                label={t("teach.quiz.audioTranscriptReveal")}
                size="small"
                value={q.audioTranscriptReveal}
                onChange={(e) =>
                  updateQuestion(qi, {
                    audioTranscriptReveal: e.target.value as TranscriptReveal,
                  })
                }
                sx={{ mt: 1, width: 280 }}
              >
                <MenuItem value="always">{t("teach.quiz.audioTranscriptRevealAlways")}</MenuItem>
                <MenuItem value="after_submit">
                  {t("teach.quiz.audioTranscriptRevealAfterSubmit")}
                </MenuItem>
              </ModernTextField>
            </>
          ) : null}
        </Box>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
          <ModernTextField
            label={t("teach.quiz.points")}
            type="number"
            value={q.points}
            onChange={(e) => updateQuestion(qi, { points: Math.max(1, Number(e.target.value)) })}
            sx={{ width: 120 }}
          />
          {videoMode ? (
            <ModernTextField
              label={t("teach.quiz.atSeconds")}
              type="number"
              value={q.atSeconds}
              onChange={(e) => updateQuestion(qi, { atSeconds: e.target.value })}
              placeholder={t("teach.quiz.atSecondsPlaceholder")}
              sx={{ width: 160 }}
            />
          ) : null}
        </Stack>

        {q.type === "FILL_BLANK" ? (
          <FillBlankFields
            q={q}
            qi={qi}
            updateQuestion={updateQuestion}
            t={t}
            onOpenMathEditor={onOpenMathEditor}
            errors={errors}
          />
        ) : q.type === "CHART" ? (
          <Box>
            {/* v8 ignore start -- `errors.chart` can never be set: chartInvalid
                  (identical chartDraftIssues check) already disables every path to
                  save() before the internal validation that would set it can run
                  (see the matching v8-ignore in save()). */}
            {errors.chart ? (
              <ModernAlert severity="error" sx={{ mb: 1.5 }}>
                {errors.chart}
              </ModernAlert>
            ) : null}
            {/* v8 ignore stop */}
            <ChartQuestionFields
              chart={q.chart}
              onChange={(chart) => updateQuestion(qi, { chart })}
              t={t}
            />
          </Box>
        ) : q.type === "MATCHING" ? (
          <MatchingFields
            q={q}
            qi={qi}
            updateQuestion={updateQuestion}
            t={t}
            onOpenMathEditor={onOpenMathEditor}
            canMedia={canMedia}
            onLockedMedia={onLockedMedia}
            onOpenMediaPicker={onOpenMediaPicker}
            errors={errors}
          />
        ) : q.type === "CLASSIFICATION" ? (
          <Box>
            {errors.classification ? (
              <ModernAlert severity="error" sx={{ mb: 1.5 }}>
                {errors.classification}
              </ModernAlert>
            ) : null}
            <ClassificationFields
              q={q}
              qi={qi}
              updateQuestion={updateQuestion}
              t={t}
              onOpenMathEditor={onOpenMathEditor}
            />
          </Box>
        ) : q.type === "ORDERING" ? (
          <Box>
            {errors.ordering ? (
              <ModernAlert severity="error" sx={{ mb: 1.5 }}>
                {errors.ordering}
              </ModernAlert>
            ) : null}
            <OrderingFields
              q={q}
              qi={qi}
              updateQuestion={updateQuestion}
              t={t}
              onOpenMathEditor={onOpenMathEditor}
            />
          </Box>
        ) : q.type === "GROUP" ? (
          <Box>
            {errors.group ? (
              <ModernAlert severity="error" sx={{ mb: 1.5 }}>
                {errors.group}
              </ModernAlert>
            ) : null}
            <GroupFields
              q={q}
              qi={qi}
              updateQuestion={updateQuestion}
              t={t}
              onOpenMathEditor={onOpenMathEditor}
              canMedia={canMedia}
              onLockedMedia={onLockedMedia}
              onOpenMediaPicker={onOpenMediaPicker}
              onRequestAddChild={onRequestAddChild}
              onRequestChangeChildType={onRequestChangeChildType}
            />
          </Box>
        ) : (
          <>
            <Divider textAlign="left">
              <Typography variant="caption">
                {q.type === "MULTIPLE_CHOICE"
                  ? t("teach.quiz.optionsLabelMulti")
                  : t("teach.quiz.optionsLabelSingle")}
              </Typography>
            </Divider>
            {errors.correct ? (
              <Typography variant="caption" color="error.main" sx={{ mt: 0.5, display: "block" }}>
                {errors.correct}
              </Typography>
            ) : null}
            {errors.options ? (
              <Typography variant="caption" color="error.main" sx={{ mt: 0.5, display: "block" }}>
                {errors.options}
              </Typography>
            ) : null}
            {q.type === "TRUE_FALSE" ? (
              <Stack spacing={1.5} sx={{ py: 1 }}>
                {q.options.map((o, oi) => (
                  <Stack key={oi} direction="row" sx={{ alignItems: "center", gap: 1.5 }}>
                    <ModernTextField
                      select
                      value={o.isCorrect ? "true" : "false"}
                      onChange={(e) => setOption(qi, oi, { isCorrect: e.target.value === "true" })}
                      sx={{ minWidth: 100 }}
                      size="small"
                    >
                      <MenuItem value="true">{t("teach.quiz.true")}</MenuItem>
                      <MenuItem value="false">{t("teach.quiz.false")}</MenuItem>
                    </ModernTextField>
                    <Box sx={{ flex: 1 }}>
                      <ModernTextField
                        inputRef={(el) => {
                          optionRefs.current[oi] = el;
                        }}
                        value={o.text}
                        onChange={(e) => setOption(qi, oi, { text: e.target.value })}
                        placeholder={t("teach.quiz.optionPlaceholder", { number: oi + 1 })}
                        required
                        fullWidth
                        size="small"
                        kind="textarea"
                        minRows={1}
                        error={!!errors[`option_${oi}`]}
                        helperText={errors[`option_${oi}`]}
                        slotProps={{
                          input: {
                            endAdornment: (
                              <InputAdornment
                                position="end"
                                sx={{ alignSelf: "flex-start", mt: 0.25 }}
                              >
                                {fieldInsert(
                                  o.text,
                                  (val) => setOption(qi, oi, { text: val }),
                                  () => optionRefs.current[oi],
                                  (m) => setOption(qi, oi, { media: m }),
                                )}
                              </InputAdornment>
                            ),
                          },
                        }}
                      />
                      <MathPreview text={o.text} />
                      <MediaThumb
                        media={o.media}
                        onRemove={() => setOption(qi, oi, { media: null })}
                        t={t}
                      />
                    </Box>
                    <IconButton
                      size="small"
                      color="error"
                      disabled={q.options.length <= 1}
                      onClick={() =>
                        updateQuestion(qi, { options: q.options.filter((_, j) => j !== oi) })
                      }
                    >
                      <TrashIcon size={18} />
                    </IconButton>
                  </Stack>
                ))}
                <Box>
                  <ModernButton
                    buttonVariant="ghost"
                    size="small"
                    startIcon={<PlusIcon size={16} />}
                    onClick={() =>
                      updateQuestion(qi, {
                        options: [...q.options, { text: "", isCorrect: false, media: null }],
                      })
                    }
                  >
                    {t("teach.quiz.addOption")}
                  </ModernButton>
                </Box>
              </Stack>
            ) : (
              <ChoiceOptionsFields
                options={q.options}
                multiple={q.type === "MULTIPLE_CHOICE"}
                onChange={(options) => updateQuestion(qi, { options })}
                t={t}
                onOpenMathEditor={onOpenMathEditor}
                canMedia={canMedia}
                onLockedMedia={onLockedMedia}
                onOpenMediaPicker={onOpenMediaPicker}
                errors={errors}
              />
            )}
          </>
        )}

        <Box>
          <ModernTextField
            inputRef={explanationRef}
            label={t("teach.quiz.explanation")}
            value={q.explanation}
            onChange={(e) => updateQuestion(qi, { explanation: e.target.value })}
            fullWidth
            kind="textarea"
            minRows={1}
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end" sx={{ alignSelf: "flex-start", mt: 0.5 }}>
                    {fieldInsert(
                      q.explanation,
                      (val) => updateQuestion(qi, { explanation: val }),
                      () => explanationRef.current,
                      // Explanation has no media slot (formula-only).
                      () => {},
                      false,
                    )}
                  </InputAdornment>
                ),
              },
            }}
          />
          <MathPreview text={q.explanation} />
        </Box>
      </Stack>
    );
  },
);
QuestionEditorBody.displayName = "QuestionEditorBody";

/**
 * One question card. Collapsed by default (D-258): a quiz easily holds dozens of
 * questions, and rendering every field of every one at once both slows the page
 * down and buries the teacher. The header keeps enough context — number, type,
 * a one-line prompt preview and a "needs fixing" flag — to work while collapsed.
 */
const QuestionEditorItem = memo(
  ({
    deleteQuestion,
    expanded,
    onToggleExpanded,
    needsFix,
    onRequestChangeType,
    ...body
  }: QuestionBodyProps & {
    deleteQuestion: (qi: number) => void;
    expanded: boolean;
    onToggleExpanded: (qi: number) => void;
    /** The question is incomplete or was rejected by the last save. */
    needsFix: boolean;
    onRequestChangeType: () => void;
  }) => {
    const { q, qi, t } = body;
    const meta = QUESTION_TYPE_META[q.type] ?? QUESTION_TYPE_META.SINGLE_CHOICE;
    const preview = q.prompt.trim();
    const toggle = () => onToggleExpanded(qi);
    return (
      <Paper
        variant="outlined"
        sx={{
          p: 2,
          pl: 2.25,
          borderRadius: `${tokens.radius.md}px`,
          position: "relative",
          overflow: "hidden",
          // Coloured accent stripe + icon give each question type its own identity.
          "&::before": {
            content: '""',
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: 4,
            bgcolor: `${meta.palette}.main`,
          },
        }}
      >
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.25, mb: expanded ? 1.5 : 0 }}>
          <QuestionTypeIcon type={q.type} size={34} />
          <Box
            role="button"
            tabIndex={0}
            aria-expanded={expanded}
            onClick={toggle}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggle();
              }
            }}
            sx={{ flex: 1, minWidth: 0, cursor: "pointer" }}
          >
            <Typography
              component="span"
              sx={{
                display: "block",
                fontSize: 11,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                color: "text.secondary",
                lineHeight: 1.4,
              }}
            >
              {t("teach.quiz.questionNumber", { number: qi + 1 })}
            </Typography>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: `${meta.palette}.main` }}>
              {t(`teach.quiz.types.${q.type}`)}
            </Typography>
            {!expanded ? (
              <Typography
                variant="body2"
                noWrap
                sx={{ color: preview ? "text.secondary" : "text.disabled" }}
              >
                {preview || t("teach.quiz.promptEmpty")}
              </Typography>
            ) : null}
          </Box>
          {!expanded && needsFix ? (
            <ModernChip tone="warning" label={t("teach.quiz.needsFix")} />
          ) : null}
          <Tooltip title={t("teach.quiz.typeDialog.changeType")} arrow>
            <IconButton
              size="small"
              aria-label={t("teach.quiz.typeDialog.changeType")}
              onClick={(e) => {
                e.stopPropagation();
                onRequestChangeType();
              }}
            >
              <PencilIcon size={18} />
            </IconButton>
          </Tooltip>
          <IconButton size="small" color="error" onClick={() => deleteQuestion(qi)}>
            <TrashIcon size={18} />
          </IconButton>
          <IconButton
            size="small"
            aria-label={
              expanded ? t("teach.quiz.collapseQuestion") : t("teach.quiz.expandQuestion")
            }
            onClick={toggle}
          >
            <ChevronIcon
              size={18}
              sx={{
                transition: "transform 150ms",
                transform: expanded ? "rotate(180deg)" : "none",
              }}
            />
          </IconButton>
        </Stack>
        <Collapse in={expanded} mountOnEnter unmountOnExit>
          <QuestionEditorBody {...body} />
        </Collapse>
      </Paper>
    );
  },
);
QuestionEditorItem.displayName = "QuestionEditorItem";

/** Markers (<1>, <2>…) found in a fill-blank prompt. */
function blankMarkers(prompt: string): number[] {
  return [...prompt.matchAll(/<(\d+)>/g)].map((m) => Number(m[1]));
}

/**
 * A fill-blank question is valid when its prompt contains exactly the markers
 * <1>..<n> (n = number of blanks), each once — no duplicates, gaps, or mismatch.
 */
function fillBlankValid(q: Question): boolean {
  /* v8 ignore next -- every call site (fillInvalid, childValid, FillBlankFields)
     already guards on `q.type === "FILL_BLANK"` before calling this, so the
     non-FILL_BLANK early-return never actually fires; kept as a defensive
     contract for any future caller. */
  if (q.type !== "FILL_BLANK") return true;
  const nums = blankMarkers(q.prompt);
  const n = q.blanks.length;
  if (nums.length !== n) return false;
  const sorted = [...nums].sort((a, b) => a - b);
  return sorted.every((v, i) => v === i + 1);
}

/**
 * Per-question mirror of the three save blockers (fill-blank markers, chart draft,
 * ordering items). A collapsed card hides the inline warning, so it needs to flag
 * on its own header that this is the question standing between Save and the teacher.
 */
function questionBlocksSave(q: Question): boolean {
  if (q.type === "FILL_BLANK") return !fillBlankValid(q);
  if (q.type === "CHART") return chartDraftIssues(q.chart).length > 0;
  if (q.type === "ORDERING")
    return q.ordering.items.length < 2 || duplicateItemTexts(q.ordering.items).length > 0;
  return false;
}

/** A CLASSIFICATION draft is valid: ≥2 labelled categories, ≥1 card, every card
 *  has text and points at an existing category. */
function classificationValid(c: ClassificationDraft): boolean {
  return (
    c.categories.length >= 2 &&
    c.categories.every((x) => x.label.trim() !== "") &&
    c.cards.length >= 1 &&
    c.cards.every(
      (x) => x.text.trim() !== "" && c.categories.some((cat) => cat.id === x.categoryId),
    )
  );
}

/** A GROUP child draft is valid per its type (prompt + type-specific minimums). */
function childValid(c: Question): boolean {
  if (c.prompt.trim() === "") return false;
  if (c.type === "FILL_BLANK")
    return fillBlankValid(c) && c.blanks.every((b) => b.accept.trim() !== "");
  if (c.type === "MATCHING")
    return (
      c.pairs.length >= 2 && c.pairs.every((p) => p.left.trim() !== "" && p.right.trim() !== "")
    );
  if (c.type === "CLASSIFICATION") return classificationValid(c.classification);
  // Same rules as the top-level ORDERING branch in save(). Needed for the same reason:
  // without it an ORDERING child hit the choice fallback below, whose empty-option check
  // can never pass for this type, so the GROUP could never be saved.
  if (c.type === "ORDERING")
    return c.ordering.items.length >= 2 && duplicateItemTexts(c.ordering.items).length === 0;
  return (
    c.options.length >= 2 &&
    c.options.every((o) => o.text.trim() !== "") &&
    c.options.some((o) => o.isCorrect)
  );
}

/**
 * True when a Question draft holds any real, teacher-entered content, in any
 * of its type-specific slots — not just `prompt`/`options` (BUG-FIXED: those
 * were the only two `hasContent` used to check, so e.g. a MATCHING question
 * with real pairs but an empty prompt was reported as "empty"). Every draft
 * carries every field regardless of its current `type` (see
 * `baseQuestionFields`), so it's safe to check all of them unconditionally.
 * GROUP recurses into its children (each a Question draft in its own right).
 */
function hasQuestionContent(q: Question): boolean {
  if (q.prompt.trim() !== "") return true;
  if (q.options.some((o) => o.text.trim() !== "")) return true;
  if (q.blanks.some((b) => b.accept.trim() !== "")) return true;
  if (q.pairs.some((p) => p.left.trim() !== "" || p.right.trim() !== "")) return true;
  if (
    q.classification.cards.length > 0 ||
    q.classification.categories.some((c) => c.label.trim() !== "")
  ) {
    return true;
  }
  if (
    (q.chart?.series ?? []).some((s) => (s.label ?? "").trim() !== "") ||
    (q.chart?.distractors ?? []).some((d) => d.trim() !== "") ||
    (q.chart?.title ?? "").trim() !== ""
  ) {
    return true;
  }
  // An ORDERING question's content lives entirely in its sentences, so a teacher who left
  // the prompt empty would otherwise be told the builder is empty — and the "Replace
  // questions?" confirm before a docx/JSON import would be skipped, wiping their work.
  if (q.ordering.items.length > 0) return true;
  if (q.group.stimulus.trim() !== "") return true;
  if (q.group.children.some((c) => hasQuestionContent(c))) return true;
  return false;
}

/**
 * Fill-in-the-blank editor (D-167 recompose): one numbered card per blank, each
 * holding the correct answer plus accepted variants as chips. The wire model is
 * still a single "|"-joined `accept` string per blank (split on save); `BlankCard`
 * parses/rejoins it so the "|" convention stays hidden from the teacher.
 */
function FillBlankFields({
  q,
  qi,
  updateQuestion,
  t,
  onOpenMathEditor,
  errors = {},
}: {
  q: Question;
  qi: number;
  updateQuestion: (qi: number, patch: Partial<Question>) => void;
  t: TFn;
  onOpenMathEditor: OpenMathEditor;
  errors?: Record<string, string>;
}) {
  // The prompt must contain markers <1>..<n> (n = number of blanks), each once.
  const invalid = !fillBlankValid(q);
  const markerCount = blankMarkers(q.prompt).length;
  // Spread the existing blank — replacing it wholesale would wipe its distractors
  // the moment the teacher edits the answer (D-253).
  const setAccept = (bi: number, accept: string) =>
    updateQuestion(qi, { blanks: q.blanks.map((x, j) => (j === bi ? { ...x, accept } : x)) });
  const setDistractors = (bi: number, distractors: string[]) =>
    updateQuestion(qi, { blanks: q.blanks.map((x, j) => (j === bi ? { ...x, distractors } : x)) });
  return (
    <Box>
      <Stack
        direction="row"
        sx={{ alignItems: "center", justifyContent: "space-between", gap: 1, mb: 1.5 }}
      >
        <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
          <Typography variant="caption">{t("teach.quiz.blanksLabel")}</Typography>
          <ModernHelpTooltip
            title={t("teach.quiz.blankHint")}
            variant="info"
            bare
            ariaLabel={t("teach.quiz.blanksLabel")}
          />
        </Stack>
        {!invalid ? (
          <ModernChip
            tone="success"
            size="small"
            icon={<CheckIcon size={14} />}
            label={t("teach.quiz.blanksMatch", { count: q.blanks.length })}
          />
        ) : null}
      </Stack>
      {invalid ? (
        <ModernAlert severity="warning" sx={{ mb: 1.5 }}>
          {t("teach.quiz.blankMismatch", { markers: markerCount, blanks: q.blanks.length })}
        </ModernAlert>
      ) : null}
      <Stack spacing={1.5}>
        {q.blanks.map((b, bi) => (
          <BlankCard
            key={bi}
            number={bi + 1}
            accept={b.accept}
            distractors={b.distractors}
            onChange={(accept) => setAccept(bi, accept)}
            onDistractorsChange={(next) => setDistractors(bi, next)}
            onRemove={() => updateQuestion(qi, { blanks: q.blanks.filter((_, j) => j !== bi) })}
            canRemove={q.blanks.length > 1}
            error={errors[`blank_${bi}`]}
            onOpenMathEditor={onOpenMathEditor}
            t={t}
          />
        ))}
        <Box>
          <ModernButton
            buttonVariant="ghost"
            size="small"
            startIcon={<PlusIcon size={16} />}
            onClick={() =>
              updateQuestion(qi, { blanks: [...q.blanks, { accept: "", distractors: [] }] })
            }
          >
            {t("teach.quiz.addBlank")}
          </ModernButton>
        </Box>
      </Stack>
      {/* Per-gap credit (D-253). Default off, so a stored question keeps its score. */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          px: 1.5,
          py: 0.5,
          mt: 1.5,
          width: "fit-content",
          borderRadius: `${tokens.radius.sm}px`,
          bgcolor: "primary.50",
        }}
      >
        <FormControlLabel
          sx={{ mr: 0.5 }}
          control={
            <Switch
              size="small"
              checked={q.blankPartial}
              onChange={(e) => updateQuestion(qi, { blankPartial: e.target.checked })}
            />
          }
          label={
            <Typography variant="body2" sx={{ fontWeight: 600, color: "primary.dark" }}>
              {t("teach.quiz.blankPartial")}
            </Typography>
          }
        />
        <ModernHelpTooltip
          title={t("teach.quiz.blankPartialHint")}
          variant="info"
          bare
          ariaLabel={t("teach.quiz.blankPartial")}
        />
      </Box>
    </Box>
  );
}

/**
 * One numbered blank card: the correct-answer field plus accepted-variant chips.
 * Splits the "|"-joined `accept` into [primary, ...variants] and rejoins on every
 * edit — the stored wire shape (a single joined string) is unchanged.
 */
function BlankCard({
  number,
  accept,
  distractors,
  onChange,
  onDistractorsChange,
  onRemove,
  canRemove,
  error,
  onOpenMathEditor,
  t,
}: {
  number: number;
  accept: string;
  distractors: string[];
  onChange: (accept: string) => void;
  onDistractorsChange: (next: string[]) => void;
  onRemove: () => void;
  canRemove: boolean;
  error?: string;
  onOpenMathEditor: OpenMathEditor;
  t: TFn;
}) {
  const [newVariant, setNewVariant] = useState("");
  const [newDistractor, setNewDistractor] = useState("");
  const primaryRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const variantRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const distractorRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const segments = accept.split("|");
  /* v8 ignore next -- String.split always returns >=1 element, so segments[0]
     is never nullish; this only guards the type checker. */
  const primary = segments[0] ?? "";
  const variants = segments.slice(1);
  const join = (p: string, vs: string[]) => [p, ...vs].join("|");
  /**
   * A chip-list input commits on Enter, on the "add" button, AND on blur — text
   * left sitting in the box used to be dropped by `save()` without a warning,
   * because only the committed chips live in the question (D-253 follow-up).
   *
   * The pending value is mirrored in a ref so the blur→click sequence of the add
   * button cannot commit it twice: blur clears the ref synchronously, and the
   * click that follows reads an empty ref and no-ops.
   */
  const pendingVariant = useRef("");
  const pendingDistractor = useRef("");
  const typeVariant = (v: string) => {
    pendingVariant.current = v;
    setNewVariant(v);
  };
  const typeDistractor = (v: string) => {
    pendingDistractor.current = v;
    setNewDistractor(v);
  };
  const addVariant = () => {
    const v = pendingVariant.current.trim();
    if (!v) return;
    pendingVariant.current = "";
    onChange(join(primary, [...variants, v]));
    setNewVariant("");
  };
  const addDistractor = () => {
    const d = pendingDistractor.current.trim();
    if (!d) return;
    pendingDistractor.current = "";
    onDistractorsChange([...distractors, d]);
    setNewDistractor("");
  };
  // Live feedback for the rule validation enforces server-side: options are matched
  // by TEXT, so a distractor equal to an accepted answer would silently become a
  // second correct answer (D-253).
  const distractorError = duplicateBlankOptions({
    accept: segments.map((s) => s.trim()).filter(Boolean),
    distractors,
  }).length
    ? t("teach.quiz.blankDistractorDuplicate")
    : "";
  return (
    <Box
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: `${tokens.radius.sm}px`,
        p: 1.75,
        display: "flex",
        flexDirection: "column",
        gap: 1.25,
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <NumberBadge n={number} />
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {t("teach.quiz.blankLabel", { number })}
          </Typography>
          {/* Dropdown-ness is inferred from the data (D-253), so the consequence
              must be visible without hovering anything: say which input the
              learner will actually get. `count` includes the correct answer,
              which the server merges into the list. */}
          <ModernChip
            size="small"
            tone={distractors.length ? "info" : "neutral"}
            label={
              distractors.length
                ? t("teach.quiz.blankModeDropdown", { count: distractors.length + 1 })
                : t("teach.quiz.blankModeTyped")
            }
          />
        </Stack>
        <IconButton size="small" color="error" disabled={!canRemove} onClick={onRemove}>
          <TrashIcon size={18} />
        </IconButton>
      </Stack>
      <Box>
        <ModernTextField
          inputRef={primaryRef}
          value={primary}
          onChange={(e) => onChange(join(e.target.value, variants))}
          label={t("teach.quiz.blankAnswerLabel")}
          placeholder={t("teach.quiz.blankAcceptPlaceholder")}
          required
          fullWidth
          size="small"
          error={!!error}
          helperText={error}
          slotProps={{
            input: {
              endAdornment: (
                <FormulaAdornment
                  t={t}
                  onFormula={() =>
                    onOpenMathEditor(
                      primary,
                      (val) => onChange(join(val, variants)),
                      primaryRef.current,
                    )
                  }
                />
              ),
            },
          }}
        />
        <MathPreview text={primary} />
        {/* A formula answer flips the learner's blank to a math input (D-183) —
            say so, since the teacher can't see the player from here. */}
        {hasMath(accept) ? (
          <Typography variant="caption" sx={{ display: "block", mt: 0.5, color: "text.secondary" }}>
            {t("teach.quiz.blankMathHint")}
          </Typography>
        ) : null}
      </Box>
      <Box>
        <Typography variant="caption" sx={{ display: "block", mb: 0.5, color: "text.secondary" }}>
          {t("teach.quiz.blankVariantsLabel")}
        </Typography>
        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, alignItems: "center" }}>
          {variants.map((v, vi) =>
            v ? (
              <ModernChip
                key={vi}
                size="small"
                label={hasMath(v) ? <MathText text={v} /> : v}
                onDelete={() =>
                  onChange(
                    join(
                      primary,
                      variants.filter((_, j) => j !== vi),
                    ),
                  )
                }
              />
            ) : null,
          )}
          <ModernTextField
            inputRef={variantRef}
            size="small"
            value={newVariant}
            onChange={(e) => typeVariant(e.target.value)}
            placeholder={t("teach.quiz.blankVariantPlaceholder")}
            onBlur={addVariant}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addVariant();
              }
            }}
            sx={{ width: 200 }}
            slotProps={{
              input: {
                endAdornment: (
                  <FormulaAdornment
                    t={t}
                    onFormula={() => onOpenMathEditor(newVariant, typeVariant, variantRef.current)}
                  />
                ),
              },
            }}
          />
          <ModernButton
            buttonVariant="ghost"
            size="small"
            startIcon={<PlusIcon size={16} />}
            onClick={addVariant}
          >
            {t("teach.quiz.addVariant")}
          </ModernButton>
        </Stack>
      </Box>
      {/* Distractors: WRONG answers offered beside the correct one. Any entry flips
          this blank to a dropdown for the learner — inferred, no style switch, so
          one question can mix typed and picked blanks (D-253). */}
      <Box>
        <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 0.5 }}>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {t("teach.quiz.blankDistractorsLabel")}
          </Typography>
          <ModernHelpTooltip
            title={t("teach.quiz.blankDistractorsHint")}
            variant="info"
            bare
            ariaLabel={t("teach.quiz.blankDistractorsLabel")}
          />
        </Stack>
        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, alignItems: "center" }}>
          {distractors.map((d, di) => (
            <ModernChip
              key={di}
              size="small"
              label={hasMath(d) ? <MathText text={d} /> : d}
              onDelete={() => onDistractorsChange(distractors.filter((_, j) => j !== di))}
            />
          ))}
          <ModernTextField
            inputRef={distractorRef}
            size="small"
            value={newDistractor}
            onChange={(e) => typeDistractor(e.target.value)}
            placeholder={t("teach.quiz.blankDistractorPlaceholder")}
            onBlur={addDistractor}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addDistractor();
              }
            }}
            sx={{ width: 200 }}
            slotProps={{
              input: {
                endAdornment: (
                  <FormulaAdornment
                    t={t}
                    onFormula={() =>
                      onOpenMathEditor(newDistractor, typeDistractor, distractorRef.current)
                    }
                  />
                ),
              },
            }}
          />
          <ModernButton
            buttonVariant="ghost"
            size="small"
            startIcon={<PlusIcon size={16} />}
            onClick={addDistractor}
          >
            {t("teach.quiz.addBlankDistractor")}
          </ModernButton>
        </Stack>
        {distractorError ? (
          <Typography variant="caption" sx={{ display: "block", mt: 0.5, color: "error.main" }}>
            {distractorError}
          </Typography>
        ) : null}
      </Box>
    </Box>
  );
}

/** Matching editor: left↔right pairs + per-pair (partial) vs all-or-nothing grading. */
function MatchingFields({
  q,
  qi,
  updateQuestion,
  t,
  onOpenMathEditor,
  canMedia,
  onLockedMedia,
  onOpenMediaPicker,
  errors = {},
}: {
  q: Question;
  qi: number;
  updateQuestion: (qi: number, patch: Partial<Question>) => void;
  t: TFn;
  onOpenMathEditor: (
    currentValue: string,
    onConfirm: (newValue: string) => void,
    inputElement: HTMLTextAreaElement | HTMLInputElement | null,
  ) => void;
  canMedia: boolean;
  onLockedMedia: () => void;
  onOpenMediaPicker: OpenMediaPicker;
  errors?: Record<string, string>;
}) {
  const pairLeftRefs = useRef<Record<number, HTMLTextAreaElement | HTMLInputElement | null>>({});
  const pairRightRefs = useRef<Record<number, HTMLTextAreaElement | HTMLInputElement | null>>({});
  // Set one side (left/right) of a pair, patching text or media.
  const setPair = (pi: number, patch: Partial<Pair>) =>
    updateQuestion(qi, { pairs: q.pairs.map((x, j) => (j === pi ? { ...x, ...patch } : x)) });
  const pairInsert = (
    value: string,
    setValue: (v: string) => void,
    getEl: () => HTMLTextAreaElement | HTMLInputElement | null,
    setMedia: (m: Media) => void,
  ) => (
    <InsertMenu
      t={t}
      canMedia={canMedia}
      onLockedMedia={onLockedMedia}
      onFormula={() => onOpenMathEditor(value, setValue, getEl())}
      onImage={() => onOpenMediaPicker("IMAGE", (url) => setMedia({ url, kind: "IMAGE" }))}
      onVideo={() => onOpenMediaPicker("VIDEO", (url) => setMedia({ url, kind: "VIDEO" }))}
      onAudio={() => onOpenMediaPicker("AUDIO", (url) => setMedia({ url, kind: "AUDIO" }))}
    />
  );
  return (
    <Box>
      {/* Answer style (D-249). Switching to dropdown turns per-pair credit OFF:
          the APTIS rule is "all rows right or the question is wrong". The teacher
          can turn it back on with the switch below. */}
      <ModernTextField
        select
        size="small"
        label={t("teach.quiz.matchStyleLabel")}
        value={q.matchStyle}
        onChange={(e) => {
          const next = e.target.value as MatchStyle;
          updateQuestion(qi, {
            matchStyle: next,
            ...(next === "dropdown" ? { matchPartial: false } : {}),
          });
        }}
        helperText={t("teach.quiz.matchStyleHint")}
        sx={{ width: { xs: "100%", sm: 320 }, mb: 2 }}
      >
        <MenuItem value="connect">{t("teach.quiz.matchStyleConnect")}</MenuItem>
        <MenuItem value="dropdown">{t("teach.quiz.matchStyleDropdown")}</MenuItem>
      </ModernTextField>
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 1 }}>
        <Typography variant="caption">{t("teach.quiz.pairsLabel")}</Typography>
        <ModernHelpTooltip
          title={t("teach.quiz.pairsHint")}
          variant="info"
          bare
          ariaLabel={t("teach.quiz.pairsLabel")}
        />
      </Stack>
      {/* v8 ignore start -- `errors.pairs` (pairsMin) can never be set: q.pairs
          can never drop below 2 (see the matching v8-ignore in save()), so this
          display branch is unreachable too. */}
      {errors.pairs ? (
        <Typography variant="caption" color="error.main" sx={{ mb: 1.5, display: "block" }}>
          {errors.pairs}
        </Typography>
      ) : null}
      {/* v8 ignore stop */}
      <Stack spacing={1.5}>
        {q.pairs.map((p, pi) => (
          <Box
            key={pi}
            sx={{
              border: 1,
              borderColor: "divider",
              borderRadius: `${tokens.radius.sm}px`,
              p: 1.75,
              display: "flex",
              flexDirection: "column",
              gap: 1.25,
            }}
          >
            <Stack
              direction="row"
              sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}
            >
              <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                <NumberBadge n={pi + 1} />
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {t("teach.quiz.pairLabel", { number: pi + 1 })}
                </Typography>
              </Stack>
              <IconButton
                size="small"
                color="error"
                disabled={q.pairs.length <= 2}
                onClick={() => updateQuestion(qi, { pairs: q.pairs.filter((_, j) => j !== pi) })}
              >
                <TrashIcon size={18} />
              </IconButton>
            </Stack>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              sx={{ alignItems: { sm: "flex-start" }, gap: 1 }}
            >
              <Box sx={{ flex: 1 }}>
                <ModernTextField
                  inputRef={(el) => {
                    pairLeftRefs.current[pi] = el;
                  }}
                  value={p.left}
                  onChange={(e) =>
                    updateQuestion(qi, {
                      pairs: q.pairs.map((x, j) => (j === pi ? { ...x, left: e.target.value } : x)),
                    })
                  }
                  placeholder={t("teach.quiz.pairLeft")}
                  required
                  fullWidth
                  size="small"
                  error={!!errors[`pair_${pi}_left`]}
                  helperText={errors[`pair_${pi}_left`]}
                  slotProps={{
                    input: {
                      endAdornment: (
                        <InputAdornment position="end">
                          {pairInsert(
                            p.left,
                            (val) => setPair(pi, { left: val }),
                            () => pairLeftRefs.current[pi],
                            (m) => setPair(pi, { leftMedia: m }),
                          )}
                        </InputAdornment>
                      ),
                    },
                  }}
                />
                <MathPreview text={p.left} />
                <MediaThumb
                  media={p.leftMedia}
                  onRemove={() => setPair(pi, { leftMedia: null })}
                  t={t}
                />
              </Box>
              <Typography sx={{ color: "text.disabled", px: 0.5, alignSelf: "center" }}>
                ↔
              </Typography>
              <Box sx={{ flex: 1 }}>
                <ModernTextField
                  inputRef={(el) => {
                    pairRightRefs.current[pi] = el;
                  }}
                  value={p.right}
                  onChange={(e) =>
                    updateQuestion(qi, {
                      pairs: q.pairs.map((x, j) =>
                        j === pi ? { ...x, right: e.target.value } : x,
                      ),
                    })
                  }
                  placeholder={t("teach.quiz.pairRight")}
                  required
                  fullWidth
                  size="small"
                  error={!!errors[`pair_${pi}_right`]}
                  helperText={errors[`pair_${pi}_right`]}
                  slotProps={{
                    input: {
                      endAdornment: (
                        <InputAdornment position="end">
                          {pairInsert(
                            p.right,
                            (val) => setPair(pi, { right: val }),
                            () => pairRightRefs.current[pi],
                            (m) => setPair(pi, { rightMedia: m }),
                          )}
                        </InputAdornment>
                      ),
                    },
                  }}
                />
                <MathPreview text={p.right} />
                <MediaThumb
                  media={p.rightMedia}
                  onRemove={() => setPair(pi, { rightMedia: null })}
                  t={t}
                />
              </Box>
            </Stack>
          </Box>
        ))}
        {/* Distractor answers (D-249): answers belonging to no pair, so a question
            can offer more answers than it has rows. Text only — media lives on a
            pair's own side. */}
        <Box>
          <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 1 }}>
            <Typography variant="caption">{t("teach.quiz.extraRightsLabel")}</Typography>
            <ModernHelpTooltip
              title={t("teach.quiz.extraRightsHint")}
              variant="info"
              bare
              ariaLabel={t("teach.quiz.extraRightsLabel")}
            />
          </Stack>
          {errors.extraRights ? (
            <Typography variant="caption" color="error.main" sx={{ mb: 1, display: "block" }}>
              {errors.extraRights}
            </Typography>
          ) : null}
          <Stack spacing={1}>
            {q.extraRights.map((r, ri) => (
              <Stack key={ri} direction="row" sx={{ alignItems: "center", gap: 1 }}>
                <ModernTextField
                  value={r}
                  onChange={(e) =>
                    updateQuestion(qi, {
                      extraRights: q.extraRights.map((x, j) => (j === ri ? e.target.value : x)),
                    })
                  }
                  placeholder={t("teach.quiz.extraRightPlaceholder")}
                  fullWidth
                  size="small"
                  error={!!errors.extraRights}
                />
                <IconButton
                  size="small"
                  color="error"
                  aria-label={t("common.delete")}
                  onClick={() =>
                    updateQuestion(qi, {
                      extraRights: q.extraRights.filter((_, j) => j !== ri),
                    })
                  }
                >
                  <TrashIcon size={18} />
                </IconButton>
              </Stack>
            ))}
            <Box>
              <ModernButton
                buttonVariant="ghost"
                size="small"
                startIcon={<PlusIcon size={16} />}
                onClick={() => updateQuestion(qi, { extraRights: [...q.extraRights, ""] })}
              >
                {t("teach.quiz.addExtraRight")}
              </ModernButton>
            </Box>
          </Stack>
        </Box>
        <Box>
          <ModernButton
            buttonVariant="ghost"
            size="small"
            startIcon={<PlusIcon size={16} />}
            onClick={() =>
              updateQuestion(qi, {
                pairs: [...q.pairs, { left: "", right: "", leftMedia: null, rightMedia: null }],
              })
            }
          >
            {t("teach.quiz.addPair")}
          </ModernButton>
        </Box>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.5,
            px: 1.5,
            py: 0.5,
            borderRadius: `${tokens.radius.sm}px`,
            bgcolor: "primary.50",
          }}
        >
          <FormControlLabel
            sx={{ mr: 0.5 }}
            control={
              <Switch
                size="small"
                checked={q.matchPartial}
                onChange={(e) => updateQuestion(qi, { matchPartial: e.target.checked })}
              />
            }
            label={
              <Typography variant="body2" sx={{ fontWeight: 600, color: "primary.dark" }}>
                {t("teach.quiz.matchPartial")}
              </Typography>
            }
          />
          <ModernHelpTooltip
            title={t("teach.quiz.matchPartialHint")}
            variant="info"
            bare
            ariaLabel={t("teach.quiz.matchPartial")}
          />
        </Box>
      </Stack>
    </Box>
  );
}

/** CLASSIFICATION editor (D-175): category bins + cards, each card → a category. */
function ClassificationFields({
  q,
  qi,
  updateQuestion,
  t,
  onOpenMathEditor,
}: {
  q: Question;
  qi: number;
  updateQuestion: (qi: number, patch: Partial<Question>) => void;
  t: TFn;
  onOpenMathEditor: OpenMathEditor;
}) {
  const c = q.classification;
  const labelRefs = useRef<Record<string, HTMLTextAreaElement | HTMLInputElement | null>>({});
  const answerRefs = useRef<Record<string, HTMLTextAreaElement | HTMLInputElement | null>>({});
  const setC = (patch: Partial<ClassificationDraft>) =>
    updateQuestion(qi, { classification: { ...c, ...patch } });

  // Raw textarea text per category, decoupled from the normalized card list so a
  // trailing "," / ";" isn't swallowed while the cards are rebuilt each keystroke.
  const [texts, setTexts] = useState<Record<string, string>>({});
  const answersFor = (catId: string) =>
    c.cards
      .filter((cd) => cd.categoryId === catId)
      .map((cd) => cd.text)
      .join(", ");
  const textFor = (catId: string) => texts[catId] ?? answersFor(catId);

  // Split a category's textarea on comma/semicolon; trim; drop empties. Separators
  // inside a `$…$` run don't split — `$P(1,2)$` is one card, not two (D-183).
  const splitAnswers = (raw: string) => splitOutsideMath(raw);

  const addCat = () => setC({ categories: [...c.categories, { id: cid("cat"), label: "" }] });
  const removeCat = (id: string) =>
    setC({
      categories: c.categories.filter((x) => x.id !== id),
      cards: c.cards.filter((cd) => cd.categoryId !== id),
    });

  // Rebuild one category's cards from its textarea (ids reused by position to
  // avoid churn); reassemble all cards in category order for stable output.
  const setAnswers = (catId: string, raw: string) => {
    setTexts((prev) => ({ ...prev, [catId]: raw }));
    const existing = c.cards.filter((cd) => cd.categoryId === catId);
    const rebuilt = splitAnswers(raw).map((text, i) => ({
      id: existing[i]?.id ?? cid("card"),
      text,
      categoryId: catId,
    }));
    const cards = c.categories.flatMap((cat) =>
      cat.id === catId ? rebuilt : c.cards.filter((cd) => cd.categoryId === cat.id),
    );
    setC({ cards });
  };
  return (
    <Box>
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 1 }}>
        <Typography variant="caption">{t("teach.quiz.classification.categoriesLabel")}</Typography>
        <ModernHelpTooltip
          title={t("teach.quiz.classification.hint")}
          variant="info"
          bare
          ariaLabel={t("teach.quiz.classification.categoriesLabel")}
        />
      </Stack>
      <Stack spacing={1.5}>
        {c.categories.map((cat, i) => (
          <Box
            key={cat.id}
            sx={{
              border: 1,
              borderColor: "divider",
              borderRadius: `${tokens.radius.sm}px`,
              p: 1.25,
            }}
          >
            <Stack direction="row" sx={{ alignItems: "flex-start", gap: 1, mb: 1 }}>
              <NumberBadge n={i + 1} sx={{ mt: 0.75 }} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <ModernTextField
                  inputRef={(el) => {
                    labelRefs.current[cat.id] = el;
                  }}
                  value={cat.label}
                  onChange={(e) =>
                    setC({
                      categories: c.categories.map((x) =>
                        x.id === cat.id ? { ...x, label: e.target.value } : x,
                      ),
                    })
                  }
                  placeholder={t("teach.quiz.classification.categoryPlaceholder")}
                  size="small"
                  fullWidth
                  slotProps={{
                    input: {
                      endAdornment: (
                        <FormulaAdornment
                          t={t}
                          onFormula={() =>
                            onOpenMathEditor(
                              cat.label,
                              (val) =>
                                setC({
                                  categories: c.categories.map((x) =>
                                    x.id === cat.id ? { ...x, label: val } : x,
                                  ),
                                }),
                              labelRefs.current[cat.id],
                            )
                          }
                        />
                      ),
                    },
                  }}
                />
                <MathPreview text={cat.label} />
              </Box>
              <IconButton
                size="small"
                color="error"
                disabled={c.categories.length <= 2}
                onClick={() => removeCat(cat.id)}
                sx={{ mt: 0.25 }}
              >
                <TrashIcon size={18} />
              </IconButton>
            </Stack>
            <ModernTextField
              inputRef={(el) => {
                answerRefs.current[cat.id] = el;
              }}
              value={textFor(cat.id)}
              onChange={(e) => setAnswers(cat.id, e.target.value)}
              placeholder={t("teach.quiz.classification.answersPlaceholder")}
              size="small"
              fullWidth
              kind="textarea"
              minRows={2}
              slotProps={{
                input: {
                  endAdornment: (
                    <FormulaAdornment
                      t={t}
                      onFormula={() =>
                        onOpenMathEditor(
                          textFor(cat.id),
                          (val) => setAnswers(cat.id, val),
                          answerRefs.current[cat.id],
                        )
                      }
                    />
                  ),
                },
              }}
            />
            {/* Each comma-separated answer previews as its own card, so a formula
                is checked in place before the learner ever sees it. */}
            {hasMath(textFor(cat.id)) ? (
              <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, mt: 0.75 }}>
                {splitAnswers(textFor(cat.id)).map((a, ai) => (
                  <ModernChip key={ai} size="small" label={<MathText text={a} />} />
                ))}
              </Stack>
            ) : null}
            <Typography
              variant="caption"
              sx={{ display: "block", mt: 0.5, textAlign: "right", color: "text.secondary" }}
            >
              {t("teach.quiz.classification.answerCount", {
                count: c.cards.filter((cd) => cd.categoryId === cat.id).length,
              })}
            </Typography>
          </Box>
        ))}
        <Box>
          <ModernButton
            buttonVariant="ghost"
            size="small"
            startIcon={<PlusIcon size={16} />}
            onClick={addCat}
          >
            {t("teach.quiz.classification.addCategory")}
          </ModernButton>
        </Box>
      </Stack>

      <Box
        sx={{
          mt: 1.5,
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          px: 1.5,
          py: 0.5,
          borderRadius: `${tokens.radius.sm}px`,
          bgcolor: "primary.50",
        }}
      >
        <FormControlLabel
          sx={{ mr: 0.5 }}
          control={
            <Switch
              size="small"
              checked={c.partialCredit}
              onChange={(e) => setC({ partialCredit: e.target.checked })}
            />
          }
          label={
            <Typography variant="body2" sx={{ fontWeight: 600, color: "primary.dark" }}>
              {t("teach.quiz.classification.partialCredit")}
            </Typography>
          }
        />
        <ModernHelpTooltip
          title={t("teach.quiz.classification.partialCreditHint")}
          variant="info"
          bare
          ariaLabel={t("teach.quiz.classification.partialCredit")}
        />
      </Box>
    </Box>
  );
}

/**
 * ORDERING editor (D-254): ONE textarea, one sentence per line, in the correct order.
 *
 * Newline is the separator on purpose — the CLASSIFICATION answers field splits on `,`/`;`
 * and tears a sentence containing a comma in two, which is the defect this type exists to
 * avoid. There is deliberately no per-slot naming and no second column: the array order IS
 * the answer key, so the teacher pastes the paragraph once and is done.
 */
function OrderingFields({
  q,
  qi,
  updateQuestion,
  t,
  onOpenMathEditor,
}: {
  q: Question;
  qi: number;
  updateQuestion: (qi: number, patch: Partial<Question>) => void;
  t: TFn;
  onOpenMathEditor: OpenMathEditor;
}) {
  const o = q.ordering;
  const itemsRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const setO = (patch: Partial<OrderingData>) =>
    updateQuestion(qi, { ordering: { ...o, ...patch } });

  // Raw textarea text, decoupled from the normalized item list so a trailing newline is not
  // swallowed while the items are rebuilt each keystroke (same trick as ClassificationFields'
  // `texts` buffer).
  const [raw, setRaw] = useState<string | null>(null);
  const text = raw ?? o.items.join("\n");
  const setText = (next: string) => {
    setRaw(next);
    setO({ items: splitOrderingLines(next) });
  };

  const dupes = duplicateItemTexts(o.items);

  return (
    <Box>
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 1 }}>
        <Typography variant="caption">{t("teach.quiz.ordering.itemsLabel")}</Typography>
        <ModernHelpTooltip
          title={t("teach.quiz.ordering.hint")}
          variant="info"
          bare
          ariaLabel={t("teach.quiz.ordering.itemsLabel")}
        />
      </Stack>

      <ModernTextField
        inputRef={(el) => {
          itemsRef.current = el;
        }}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("teach.quiz.ordering.itemsPlaceholder")}
        size="small"
        fullWidth
        kind="textarea"
        minRows={5}
        slotProps={{
          input: {
            endAdornment: (
              <FormulaAdornment
                t={t}
                onFormula={() => onOpenMathEditor(text, (val) => setText(val), itemsRef.current)}
              />
            ),
          },
        }}
      />

      {/* Each line previews as its own numbered slot, so the teacher sees the answer key the
          way the learner will have to rebuild it. */}
      <Stack spacing={0.5} sx={{ mt: 1 }}>
        {o.items.map((item, i) => (
          <Stack key={i} direction="row" sx={{ alignItems: "flex-start", gap: 1 }}>
            <NumberBadge n={i + 1} size={22} sx={{ mt: 0.25, flexShrink: 0 }} />
            <Typography variant="body2" component="div" sx={{ minWidth: 0 }}>
              <MathText text={item} />
            </Typography>
          </Stack>
        ))}
      </Stack>

      <Typography
        variant="caption"
        sx={{ display: "block", mt: 0.5, textAlign: "right", color: "text.secondary" }}
      >
        {t("teach.quiz.ordering.itemCount", { count: o.items.length })}
      </Typography>

      {o.items.length < 2 ? (
        <ModernAlert severity="warning" sx={{ mt: 1 }}>
          {t("teach.quiz.ordering.minItemsError")}
        </ModernAlert>
      ) : null}
      {dupes.length ? (
        <ModernAlert severity="warning" sx={{ mt: 1 }}>
          {t("teach.quiz.ordering.duplicateError", { items: dupes.join(", ") })}
        </ModernAlert>
      ) : null}

      <Box
        sx={{
          mt: 1.5,
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          px: 1.5,
          py: 0.5,
          borderRadius: `${tokens.radius.sm}px`,
          bgcolor: "primary.50",
        }}
      >
        <FormControlLabel
          sx={{ mr: 0.5 }}
          control={
            <Switch
              size="small"
              checked={o.partialCredit}
              onChange={(e) => setO({ partialCredit: e.target.checked })}
            />
          }
          label={
            <Typography variant="body2" sx={{ fontWeight: 600, color: "primary.dark" }}>
              {t("teach.quiz.ordering.partialCredit")}
            </Typography>
          }
        />
        <ModernHelpTooltip
          title={t("teach.quiz.ordering.partialCreditHint")}
          variant="info"
          bare
          ariaLabel={t("teach.quiz.ordering.partialCredit")}
        />
      </Box>
    </Box>
  );
}

/** GROUP editor (D-175): shared stimulus + child sub-exercises (nested editors). */
/**
 * The one SINGLE_CHOICE / MULTIPLE_CHOICE answer editor (D-187) — used by the
 * top-level question and by a GROUP child alike. GroupFields used to hand-roll its
 * own thinner copy, which is why a child's answers had no "Chèn" menu at all: no
 * formula (breaking the D-186 rule that *every* answer field offers one) and no
 * image/video, even though the wire shape and the player already carried them.
 */
function ChoiceOptionsFields({
  options,
  multiple,
  onChange,
  t,
  onOpenMathEditor,
  canMedia,
  onLockedMedia,
  onOpenMediaPicker,
  errors = {},
}: {
  options: Option[];
  /** Multiple-answer → checkboxes; single-answer → radios (exactly one correct). */
  multiple: boolean;
  onChange: (options: Option[]) => void;
  t: TFn;
  onOpenMathEditor: OpenMathEditor;
  canMedia: boolean;
  onLockedMedia: () => void;
  onOpenMediaPicker: OpenMediaPicker;
  errors?: Record<string, string>;
}) {
  const optionRefs = useRef<Record<number, HTMLTextAreaElement | HTMLInputElement | null>>({});
  const setOption = (oi: number, patch: Partial<Option>) =>
    onChange(
      options.map((o, j) => {
        if (j === oi) return { ...o, ...patch };
        // Single-answer: marking one correct unsets the others.
        if (!multiple && patch.isCorrect) return { ...o, isCorrect: false };
        return o;
      }),
    );
  return (
    <>
      {options.map((o, oi) => (
        <Stack key={oi} direction="row" sx={{ alignItems: "center", gap: 1 }}>
          <FormControlLabel
            control={
              multiple ? (
                <Checkbox
                  checked={o.isCorrect}
                  onChange={(e) => setOption(oi, { isCorrect: e.target.checked })}
                />
              ) : (
                <Radio checked={o.isCorrect} onChange={() => setOption(oi, { isCorrect: true })} />
              )
            }
            label=""
            sx={{ m: 0 }}
          />
          <Box sx={{ flex: 1 }}>
            <ModernTextField
              inputRef={(el) => {
                optionRefs.current[oi] = el;
              }}
              value={o.text}
              onChange={(e) => setOption(oi, { text: e.target.value })}
              placeholder={t("teach.quiz.optionPlaceholder", { number: oi + 1 })}
              required
              fullWidth
              size="small"
              kind="textarea"
              minRows={1}
              error={!!errors[`option_${oi}`]}
              helperText={errors[`option_${oi}`]}
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end" sx={{ alignSelf: "flex-start", mt: 0.25 }}>
                      <InsertMenu
                        t={t}
                        canMedia={canMedia}
                        onLockedMedia={onLockedMedia}
                        onFormula={() =>
                          onOpenMathEditor(
                            o.text,
                            (val) => setOption(oi, { text: val }),
                            optionRefs.current[oi],
                          )
                        }
                        onImage={() =>
                          onOpenMediaPicker("IMAGE", (url) =>
                            setOption(oi, { media: { url, kind: "IMAGE" } }),
                          )
                        }
                        onVideo={() =>
                          onOpenMediaPicker("VIDEO", (url) =>
                            setOption(oi, { media: { url, kind: "VIDEO" } }),
                          )
                        }
                        onAudio={() =>
                          onOpenMediaPicker("AUDIO", (url) =>
                            setOption(oi, { media: { url, kind: "AUDIO" } }),
                          )
                        }
                      />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <MathPreview text={o.text} />
            <MediaThumb media={o.media} onRemove={() => setOption(oi, { media: null })} t={t} />
          </Box>
          <IconButton
            size="small"
            color="error"
            disabled={options.length <= 2}
            onClick={() => onChange(options.filter((_, j) => j !== oi))}
          >
            <TrashIcon size={18} />
          </IconButton>
        </Stack>
      ))}
      <Box>
        <ModernButton
          buttonVariant="ghost"
          size="small"
          startIcon={<PlusIcon size={16} />}
          onClick={() => onChange([...options, { text: "", isCorrect: false, media: null }])}
        >
          {t("teach.quiz.addOption")}
        </ModernButton>
      </Box>
    </>
  );
}

function GroupFields({
  q,
  qi,
  updateQuestion,
  t,
  onOpenMathEditor,
  canMedia,
  onLockedMedia,
  onOpenMediaPicker,
  onRequestAddChild,
  onRequestChangeChildType,
}: {
  q: Question;
  qi: number;
  updateQuestion: (qi: number, patch: Partial<Question>) => void;
  t: TFn;
  onOpenMathEditor: (
    currentValue: string,
    onConfirm: (newValue: string) => void,
    inputElement: HTMLTextAreaElement | HTMLInputElement | null,
  ) => void;
  canMedia: boolean;
  onLockedMedia: () => void;
  onOpenMediaPicker: OpenMediaPicker;
  onRequestAddChild: () => void;
  onRequestChangeChildType: (ci: number) => void;
}) {
  const g = q.group;
  const setG = (patch: Partial<GroupDraft>) => updateQuestion(qi, { group: { ...g, ...patch } });
  const updateChild = (ci: number, patch: Partial<Question>) =>
    setG({ children: g.children.map((c, i) => (i === ci ? { ...c, ...patch } : c)) });
  // The stimulus and a child's prompt have no media slot of their own (see
  // GroupData/GroupChild), so their insert menu is formula-only.
  const stimulusRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const promptRefs = useRef<Record<number, HTMLTextAreaElement | HTMLInputElement | null>>({});

  return (
    <Box>
      <ModernTextField
        inputRef={stimulusRef}
        label={t("teach.quiz.group.stimulusLabel")}
        value={g.stimulus}
        onChange={(e) => setG({ stimulus: e.target.value })}
        placeholder={t("teach.quiz.group.stimulusPlaceholder")}
        fullWidth
        kind="textarea"
        minRows={2}
        helperText={t("teach.quiz.group.stimulusHint")}
        slotProps={{
          input: {
            endAdornment: (
              <FormulaAdornment
                t={t}
                onFormula={() =>
                  onOpenMathEditor(
                    g.stimulus,
                    (val) => setG({ stimulus: val }),
                    stimulusRef.current,
                  )
                }
              />
            ),
          },
        }}
      />
      <MathPreview text={g.stimulus} />

      <Stack spacing={1.5} sx={{ mt: 1.5 }}>
        {g.children.map((child, ci) => {
          return (
            <Box
              /* v8 ignore next -- every child (emptyChild() / mapWireQuestion)
                 always has a childId; the `?? ci` fallback can't occur via any
                 authoring path. */
              key={child.childId ?? ci}
              sx={{
                border: 1,
                borderColor: "divider",
                borderRadius: `${tokens.radius.sm}px`,
                p: 1.5,
                display: "flex",
                flexDirection: "column",
                gap: 1.25,
              }}
            >
              <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                <NumberBadge n={ci + 1} />
                <Typography variant="body2" sx={{ fontWeight: 700, flex: 1 }}>
                  {t("teach.quiz.group.subExercise", { number: ci + 1 })}
                  <Typography
                    component="span"
                    variant="caption"
                    color="text.secondary"
                    sx={{ ml: 1, fontWeight: 600 }}
                  >
                    · {t(`teach.quiz.types.${child.type}`)}
                  </Typography>
                </Typography>
                <Tooltip title={t("teach.quiz.typeDialog.changeType")} arrow>
                  <IconButton
                    size="small"
                    aria-label={t("teach.quiz.typeDialog.changeType")}
                    onClick={() => onRequestChangeChildType(ci)}
                  >
                    <PencilIcon size={18} />
                  </IconButton>
                </Tooltip>
                <IconButton
                  size="small"
                  color="error"
                  disabled={g.children.length <= 1}
                  onClick={() => setG({ children: g.children.filter((_, i) => i !== ci) })}
                >
                  <TrashIcon size={18} />
                </IconButton>
              </Stack>

              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <ModernTextField
                  label={t("teach.quiz.points")}
                  type="number"
                  value={child.points}
                  onChange={(e) => updateChild(ci, { points: Math.max(1, Number(e.target.value)) })}
                  size="small"
                  sx={{ width: 110 }}
                />
              </Stack>

              <ModernTextField
                inputRef={(el) => {
                  promptRefs.current[ci] = el;
                }}
                label={t("teach.quiz.prompt")}
                value={child.prompt}
                onChange={(e) => updateChild(ci, { prompt: e.target.value })}
                required
                fullWidth
                size="small"
                kind="textarea"
                minRows={1}
                slotProps={{
                  input: {
                    endAdornment: (
                      <FormulaAdornment
                        t={t}
                        onFormula={() =>
                          onOpenMathEditor(
                            child.prompt,
                            (val) => updateChild(ci, { prompt: val }),
                            promptRefs.current[ci],
                          )
                        }
                      />
                    ),
                  },
                }}
              />
              <MathPreview text={child.prompt} />

              {child.type === "FILL_BLANK" ? (
                <FillBlankFields
                  q={child}
                  qi={ci}
                  updateQuestion={updateChild}
                  t={t}
                  onOpenMathEditor={onOpenMathEditor}
                />
              ) : child.type === "MATCHING" ? (
                <MatchingFields
                  q={child}
                  qi={ci}
                  updateQuestion={updateChild}
                  t={t}
                  onOpenMathEditor={onOpenMathEditor}
                  canMedia={canMedia}
                  onLockedMedia={onLockedMedia}
                  onOpenMediaPicker={onOpenMediaPicker}
                />
              ) : child.type === "CLASSIFICATION" ? (
                <ClassificationFields
                  q={child}
                  qi={ci}
                  updateQuestion={updateChild}
                  t={t}
                  onOpenMathEditor={onOpenMathEditor}
                />
              ) : child.type === "ORDERING" ? (
                // The SAME editor the top-level question uses. Without this arm an ORDERING
                // child falls into the choice-options `else` below, so the teacher never gets
                // the sentence field and every save fails validation with "ordering config
                // required" — and the compiler cannot catch it, because that `else` accepts
                // any type.
                <OrderingFields
                  q={child}
                  qi={ci}
                  updateQuestion={updateChild}
                  t={t}
                  onOpenMathEditor={onOpenMathEditor}
                />
              ) : (
                <Stack spacing={1}>
                  <Typography variant="caption" color="text.secondary">
                    {child.type === "MULTIPLE_CHOICE"
                      ? t("teach.quiz.optionsLabelMulti")
                      : t("teach.quiz.optionsLabelSingle")}
                  </Typography>
                  <ChoiceOptionsFields
                    options={child.options}
                    multiple={child.type === "MULTIPLE_CHOICE"}
                    onChange={(options) => updateChild(ci, { options })}
                    t={t}
                    onOpenMathEditor={onOpenMathEditor}
                    canMedia={canMedia}
                    onLockedMedia={onLockedMedia}
                    onOpenMediaPicker={onOpenMediaPicker}
                  />
                </Stack>
              )}
            </Box>
          );
        })}
        <Box>
          <ModernButton
            buttonVariant="ghost"
            size="small"
            startIcon={<PlusIcon size={16} />}
            onClick={onRequestAddChild}
          >
            {t("teach.quiz.group.addChild")}
          </ModernButton>
        </Box>
      </Stack>
    </Box>
  );
}

// Memoized for the same reason as BlockEditor: avoid re-rendering the quiz
// builder on every metadata keystroke in the parent lesson editor.
function QuizEditor({
  lessonId,
  videoMode = false,
  onDirtyChange,
  onStats,
  passingScore: passingScoreProp,
  onPassingScoreChange,
  maxAttempts = null,
  onMaxAttemptsChange,
  timeLimitMin: timeLimitMinProp,
  onTimeLimitMinChange,
  poolSize: poolSizeProp,
  onPoolSizeChange,
  shuffleQuestions: shuffleQuestionsProp,
  onShuffleQuestionsChange,
  shuffleOptions: shuffleOptionsProp,
  onShuffleOptionsChange,
  onExamValidationErrors,
  onRequiredChange,
  autosaveEnabled = true,
  autosaveIntervalSec = AUTOSAVE_DEFAULT_INTERVAL,
}: {
  lessonId: string;
  videoMode?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  /** Per-user autosave preference (see D-90). Off → manual save only. */
  autosaveEnabled?: boolean;
  autosaveIntervalSec?: number;
  /** Reports quiz stats (active count, passing score, per-type breakdown). */
  onStats?: (stats: {
    questions: number;
    passingScore: number;
    byType: Record<string, number>;
  }) => void;
  /**
   * Controlled passing score. When `onPassingScoreChange` is provided the score
   * is owned by the parent (the lesson editor moves it into the completion
   * criteria) and the inline passing-score input is hidden here.
   */
  passingScore?: number;
  onPassingScoreChange?: (v: number) => void;
  /**
   * Teacher-set attempt cap (D-226), owned by the parent (lesson editor surfaces
   * it in the completion-criteria section). null = unlimited. QuizEditor loads it
   * from the quiz, seeds the parent via `onMaxAttemptsChange`, and persists it on
   * save — it has no inline UI of its own.
   */
  maxAttempts?: number | null;
  onMaxAttemptsChange?: (v: number | null) => void;
  /**
   * Exam settings (D-259), owned by the parent lesson-config drawer for QUIZ
   * lessons. QuizEditor loads them, seeds the parent, validates + persists on
   * save — no inline UI of its own when the parent provides the setters.
   */
  timeLimitMin?: string;
  onTimeLimitMinChange?: (v: string) => void;
  poolSize?: string;
  onPoolSizeChange?: (v: string) => void;
  shuffleQuestions?: boolean;
  onShuffleQuestionsChange?: (v: boolean) => void;
  shuffleOptions?: boolean;
  onShuffleOptionsChange?: (v: boolean) => void;
  /** Surfaces exam-field validation errors so the parent can open the drawer. */
  onExamValidationErrors?: (errors: { timeLimit?: string; poolSize?: string }) => void;
  /**
   * Reports whether the quiz currently requires correct answers (and is
   * enabled at all) — the lesson editor locks completionEnforced ON while a
   * required quiz exists (D-143), mirroring the server clamp.
   */
  onRequiredChange?: (required: boolean) => void;
}) {
  const snackbar = useSnackbar();
  const router = useRouter();
  const { t } = useTranslation();
  const { allowed: canImportDocx } = useFeature(FEATURES.QUIZ_IMPORT_DOCX);
  // These five gate on the course OWNER's tier, never the acting author's
  // (D-203/BUG#5): the server (PUT /api/lessons/[id]/quiz) resolves them via
  // requireFeatureForTier(ctx.ownerTier, ...) with no actor/admin bypass, so an
  // ACCEPTED co-teacher must see padlocks that mirror the owner's plan, not
  // their own — otherwise a free co-teacher on an Ultra owner's course sees
  // features locked the server would accept, and an Ultra co-teacher on a
  // lower-tier owner's course authors content that 403s on save.
  const canRandomPool = useOwnerFeature(FEATURES.QUIZ_RANDOM_POOL);
  const canMedia = useOwnerFeature(FEATURES.QUIZ_MEDIA);
  const canChart = useOwnerFeature(FEATURES.INTERACTIVE_CHART);
  const canClassify = useOwnerFeature(FEATURES.INTERACTIVE_CLASSIFICATION);
  const canGroup = useOwnerFeature(FEATURES.QUESTION_GROUPS);
  const { openUpgrade } = useEntitlements();
  const onLockedMedia = useCallback(() => openUpgrade(FEATURES.QUIZ_MEDIA), [openUpgrade]);
  const onLockedChart = useCallback(() => openUpgrade(FEATURES.INTERACTIVE_CHART), [openUpgrade]);
  const onLockedClassify = useCallback(
    () => openUpgrade(FEATURES.INTERACTIVE_CLASSIFICATION),
    [openUpgrade],
  );
  const onLockedGroup = useCallback(() => openUpgrade(FEATURES.QUESTION_GROUPS), [openUpgrade]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  // Indices of the question cards the teacher has opened. Starts empty, so a
  // freshly-opened lesson shows a compact list instead of every field at once
  // (D-258). Index-keyed like the cards themselves — deleteQuestion re-maps it.
  const [expandedQuestions, setExpandedQuestions] = useState<Set<number>>(() => new Set());

  const toggleQuestion = useCallback((qi: number) => {
    setExpandedQuestions((prev) => {
      const next = new Set(prev);
      if (!next.delete(qi)) next.add(qi);
      return next;
    });
  }, []);

  const clearValidationError = useCallback((key: string) => {
    setValidationErrors((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  }, []);
  // Passing score: internal by default, or controlled by the parent (QUIZ
  // lessons surface it in the completion-criteria section of the info drawer).
  const [internalScore, setInternalScore] = useState(70);
  const controlled = onPassingScoreChange != null;
  const passingScore = controlled ? (passingScoreProp ?? 70) : internalScore;
  const setPassingScore = (v: number) => {
    const clamped = Math.max(0, Math.min(100, v));
    if (onPassingScoreChange) onPassingScoreChange(clamped);
    else setInternalScore(clamped);
  };
  const [required, setRequired] = useState(true);
  const [questions, setQuestions] = useState<Question[]>([]);
  // Last type the teacher created — preselects the create dialog (session only).
  const [lastCreatedType, setLastCreatedType] = useState("SINGLE_CHOICE");
  type TypeDialogTarget =
    | { scope: "top"; mode: "create" }
    | { scope: "top"; mode: "change"; qi: number }
    | { scope: "child"; mode: "create"; qi: number }
    | { scope: "child"; mode: "change"; qi: number; ci: number };
  const [typeDialog, setTypeDialog] = useState<TypeDialogTarget | null>(null);
  const [bankOpen, setBankOpen] = useState(false);
  // Exam settings (non-video quizzes). Time limit is free; pool/shuffle gated.
  // When the parent owns them (lesson-config drawer, D-259), these are controlled;
  // otherwise they stay internal (videoMode / standalone tests).
  const [internalTimeLimitMin, setInternalTimeLimitMin] = useState("");
  const [internalPoolSize, setInternalPoolSize] = useState("");
  const [internalShuffleQuestions, setInternalShuffleQuestions] = useState(false);
  const [internalShuffleOptions, setInternalShuffleOptions] = useState(false);
  const examControlled = onTimeLimitMinChange != null;
  const timeLimitMin = examControlled ? (timeLimitMinProp ?? "") : internalTimeLimitMin;
  const poolSize = examControlled ? (poolSizeProp ?? "") : internalPoolSize;
  const shuffleQuestions = examControlled
    ? (shuffleQuestionsProp ?? false)
    : internalShuffleQuestions;
  const shuffleOptions = examControlled ? (shuffleOptionsProp ?? false) : internalShuffleOptions;
  const setTimeLimitMin = (v: string) => {
    if (onTimeLimitMinChange) onTimeLimitMinChange(v);
    else setInternalTimeLimitMin(v);
    clearValidationError("timeLimit");
  };
  const setPoolSize = (v: string) => {
    if (onPoolSizeChange) onPoolSizeChange(v);
    else setInternalPoolSize(v);
    clearValidationError("poolSize");
  };
  const setShuffleQuestions = (v: boolean) => {
    if (onShuffleQuestionsChange) onShuffleQuestionsChange(v);
    else setInternalShuffleQuestions(v);
  };
  const setShuffleOptions = (v: boolean) => {
    if (onShuffleOptionsChange) onShuffleOptionsChange(v);
    else setInternalShuffleOptions(v);
  };
  // Master switch (video lessons only): whether this video uses in-video
  // questions at all. QUIZ lessons are always "on" (the quiz IS the lesson).
  // Default off for video until we load an existing quiz with questions, so a
  // teacher who doesn't want questions sees an uncluttered, opt-in builder.
  const [enabled, setEnabled] = useState(!videoMode);

  // Surface "this quiz requires correct answers" to the lesson editor so it
  // can lock completionEnforced ON (D-143). A disabled in-video quiz doesn't
  // require anything.
  useEffect(() => {
    onRequiredChange?.(enabled && required);
  }, [enabled, required, onRequiredChange]);

  const [initialData, setInitialData] = useState<{
    passingScore: number;
    required: boolean;
    enabled: boolean;
    questions: Question[];
    timeLimitMin: string;
    poolSize: string;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    maxAttempts: number | null;
  } | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  // visual math input dialog state
  const [mathTarget, setMathTarget] = useState<{
    value: string;
    onConfirm: (newValue: string) => void;
    inputElement: HTMLTextAreaElement | HTMLInputElement | null;
  } | null>(null);

  const handleOpenMathEditor = useCallback(
    (
      currentValue: string,
      onConfirm: (newValue: string) => void,
      inputElement: HTMLTextAreaElement | HTMLInputElement | null,
    ) => {
      setMathTarget({ value: currentValue, onConfirm, inputElement });
    },
    [],
  );

  // Media picker (image dialog / video-URL dialog). One target at a time; the
  // field passes a callback that stores the chosen URL into its media slot.
  const [mediaTarget, setMediaTarget] = useState<{
    kind: "IMAGE" | "VIDEO" | "AUDIO";
    onPick: (url: string) => void;
  } | null>(null);
  const handleOpenMediaPicker = useCallback<OpenMediaPicker>((kind, onPick) => {
    setMediaTarget({ kind, onPick });
  }, []);

  const handleConfirmMath = useCallback(
    (latex: string, isBlock: boolean) => {
      if (!mathTarget) return;
      const formatted = isBlock ? `$$${latex}$$` : `$${latex}$`;
      const input = mathTarget.inputElement;
      let newValue = mathTarget.value;
      let newCursorPos = formatted.length;

      if (input) {
        const start = input.selectionStart ?? 0;
        const end = input.selectionEnd ?? 0;
        newValue =
          mathTarget.value.substring(0, start) + formatted + mathTarget.value.substring(end);
        newCursorPos = start + formatted.length;
      } else {
        newValue = mathTarget.value + formatted;
      }

      mathTarget.onConfirm(newValue);

      if (input) {
        setTimeout(() => {
          input.focus();
          input.setSelectionRange(newCursorPos, newCursorPos);
        }, 50);
      }
    },
    [mathTarget],
  );

  // ─── .docx import ───────────────────────────────────────────────────────────
  // Teachers can seed the builder from a Word test. The server parses the file
  // and returns a reviewable draft; nothing is saved until the teacher hits Save.
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [warnings, setWarnings] = useState<
    { code: string; params?: Record<string, string | number> }[]
  >([]);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  // JSON import (D-248): preview first, then APPEND — unlike the .docx import,
  // which replaces every question in the builder.
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [jsonReport, setJsonReport] = useState<JsonImportReportView | null>(null);
  const [jsonDraft, setJsonDraft] = useState<WireQuestion[]>([]);
  const [jsonFileName, setJsonFileName] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/lessons/${lessonId}/quiz`);
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.quiz.loadError"));
        if (active) {
          let loadedScore = 70;
          let loadedRequired = true;
          let loadedEnabled = !videoMode;
          let loadedQuestions: Question[] = [];
          let hasSavedQuestions = false;
          let loadedTimeLimit = "";
          let loadedPool = "";
          let loadedShuffleQ = false;
          let loadedShuffleO = false;
          let loadedMaxAttempts: number | null = null;

          if (json.data) {
            loadedScore = json.data.passingScore ?? 70;
            loadedRequired = json.data.required ?? true;
            loadedTimeLimit = json.data.timeLimitSeconds
              ? String(Math.round(json.data.timeLimitSeconds / 60))
              : "";
            loadedPool = json.data.poolSize ? String(json.data.poolSize) : "";
            loadedShuffleQ = !!json.data.shuffleQuestions;
            loadedShuffleO = !!json.data.shuffleOptions;
            loadedMaxAttempts = json.data.maxAttempts ?? null;
            if (videoMode) loadedEnabled = (json.data.questions?.length ?? 0) > 0;
            loadedQuestions = (json.data.questions as WireQuestion[]).map(mapWireQuestion);
            hasSavedQuestions = loadedQuestions.length > 0;
          }

          setPassingScore(loadedScore);
          setRequired(loadedRequired);
          if (videoMode) setEnabled(loadedEnabled);
          setQuestions(loadedQuestions);
          // Empty quizzes stay empty (ModernEmptyState). Only expand when there is
          // something to show — and keep them collapsed by default (D-258).
          if (!hasSavedQuestions) setExpandedQuestions(new Set());
          setTimeLimitMin(loadedTimeLimit);
          setPoolSize(loadedPool);
          setShuffleQuestions(loadedShuffleQ);
          setShuffleOptions(loadedShuffleO);
          // Seed the parent-owned attempt cap once from the loaded quiz (D-226).
          onMaxAttemptsChange?.(loadedMaxAttempts);
          // Seed parent-owned exam settings (D-259) — setters above already
          // forward when controlled; no extra call needed.
          setInitialData({
            passingScore: loadedScore,
            required: loadedRequired,
            enabled: loadedEnabled,
            questions: loadedQuestions,
            timeLimitMin: loadedTimeLimit,
            poolSize: loadedPool,
            shuffleQuestions: loadedShuffleQ,
            shuffleOptions: loadedShuffleO,
            maxAttempts: loadedMaxAttempts,
          });
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : t("teach.quiz.loadErrorShort"));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // `t` is only used in error fallbacks; refetch on lessonId only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId]);

  const isDirty = () => {
    if (!initialData) return false;

    if (videoMode) {
      const currentEnabled = enabled;
      const initialEnabled = initialData.enabled;
      if (!currentEnabled && !initialEnabled) return false;
      if (currentEnabled !== initialEnabled) return true;
    }

    if (required !== initialData.required) return true;
    if (required && passingScore !== initialData.passingScore) return true;

    // Exam settings (quiz lessons only).
    if (!videoMode) {
      if (timeLimitMin !== initialData.timeLimitMin) return true;
      if (poolSize !== initialData.poolSize) return true;
      if (shuffleQuestions !== initialData.shuffleQuestions) return true;
      if (shuffleOptions !== initialData.shuffleOptions) return true;
      if ((maxAttempts ?? null) !== (initialData.maxAttempts ?? null)) return true;
    }

    if (questions.length !== initialData.questions.length) return true;

    for (let i = 0; i < questions.length; i++) {
      const q1 = questions[i];
      const q2 = initialData.questions[i];
      if (q1.prompt !== q2.prompt) return true;
      if (q1.type !== q2.type) return true;
      if (q1.points !== q2.points) return true;
      if (q1.explanation !== q2.explanation) return true;
      if (videoMode && q1.atSeconds !== q2.atSeconds) return true;
      if (!mediaEq(q1.media, q2.media)) return true;

      if (q1.options.length !== q2.options.length) return true;
      for (let j = 0; j < q1.options.length; j++) {
        if (q1.options[j].text !== q2.options[j].text) return true;
        if (q1.options[j].isCorrect !== q2.options[j].isCorrect) return true;
        if (!mediaEq(q1.options[j].media, q2.options[j].media)) return true;
      }

      // Type-independent: an audio prompt can hang off any type (D-250/D-251).
      if (q1.audioMaxPlays !== q2.audioMaxPlays) return true;
      if (q1.audioTranscript !== q2.audioTranscript) return true;
      if (q1.audioTranscriptReveal !== q2.audioTranscriptReveal) return true;

      if (q1.type === "FILL_BLANK") {
        // Every authored field must be compared here or the Save button stays
        // disabled and the change is silently unsaveable — which is exactly what
        // happened when `distractors`/`blankPartial` were added (D-253).
        if (q1.blankPartial !== q2.blankPartial) return true;
        if (q1.blanks.length !== q2.blanks.length) return true;
        for (let j = 0; j < q1.blanks.length; j++) {
          if (q1.blanks[j].accept !== q2.blanks[j].accept) return true;
          const d1 = q1.blanks[j].distractors;
          const d2 = q2.blanks[j].distractors;
          if (d1.length !== d2.length) return true;
          for (let k = 0; k < d1.length; k++) if (d1[k] !== d2[k]) return true;
        }
      }
      if (q1.type === "MATCHING") {
        if (q1.matchPartial !== q2.matchPartial) return true;
        if (q1.matchStyle !== q2.matchStyle) return true;
        if (q1.extraRights.length !== q2.extraRights.length) return true;
        for (let j = 0; j < q1.extraRights.length; j++) {
          if (q1.extraRights[j] !== q2.extraRights[j]) return true;
        }
        if (q1.pairs.length !== q2.pairs.length) return true;
        for (let j = 0; j < q1.pairs.length; j++) {
          if (q1.pairs[j].left !== q2.pairs[j].left) return true;
          if (q1.pairs[j].right !== q2.pairs[j].right) return true;
          if (!mediaEq(q1.pairs[j].leftMedia, q2.pairs[j].leftMedia)) return true;
          if (!mediaEq(q1.pairs[j].rightMedia, q2.pairs[j].rightMedia)) return true;
        }
      }
      if (q1.type === "CHART" && JSON.stringify(q1.chart) !== JSON.stringify(q2.chart)) {
        return true;
      }
      if (
        q1.type === "CLASSIFICATION" &&
        JSON.stringify(q1.classification) !== JSON.stringify(q2.classification)
      ) {
        return true;
      }
      // Whole-object compare, like CHART/CLASSIFICATION/GROUP above: a draft field this
      // function does not know about leaves Save permanently greyed out and the teacher's
      // change silently unsaveable — the D-253 bug.
      if (q1.type === "ORDERING" && JSON.stringify(q1.ordering) !== JSON.stringify(q2.ordering)) {
        return true;
      }
      if (q1.type === "GROUP" && JSON.stringify(q1.group) !== JSON.stringify(q2.group)) {
        return true;
      }
    }

    return false;
  };

  const dirty = isDirty();
  // Block saving while any fill-blank question has mismatched <n> markers.
  const fillInvalid = questions.some((q) => q.type === "FILL_BLANK" && !fillBlankValid(q));
  // Block saving while any chart question is incomplete (labels/sum/tasks).
  const chartInvalid = questions.some(
    (q) => q.type === "CHART" && chartDraftIssues(q.chart).length > 0,
  );
  // Block saving an ordering question the server's zod schema would reject anyway (fewer than
  // 2 sentences, or two that collide under answerMatches), so the teacher sees the inline
  // warning instead of a 400.
  const orderingInvalid = questions.some(
    (q) =>
      q.type === "ORDERING" &&
      (q.ordering.items.length < 2 || duplicateItemTexts(q.ordering.items).length > 0),
  );

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  // Report stats once content has loaded so the parent can show a stats bar.
  // In video mode the quiz only counts when it's enabled.
  useEffect(() => {
    if (loading || !onStats) return;
    const active = videoMode ? enabled : true;
    const list = active ? questions : [];
    const byType: Record<string, number> = {};
    for (const q of list) byType[q.type] = (byType[q.type] ?? 0) + 1;
    onStats({ questions: list.length, passingScore, byType });
  }, [loading, onStats, videoMode, enabled, questions, passingScore]);

  const updateQuestion = useCallback(
    (qi: number, patch: Partial<Question>) => {
      setQuestions((qs) => qs.map((q, i) => (i === qi ? { ...q, ...patch } : q)));
      if (patch.prompt !== undefined) {
        clearValidationError(`q_${qi}_prompt`);
      }
      if (patch.blanks !== undefined) {
        setValidationErrors((prev) => {
          const copy = { ...prev };
          let changed = false;
          Object.keys(copy).forEach((key) => {
            if (key.startsWith(`q_${qi}_blank_`)) {
              delete copy[key];
              changed = true;
            }
          });
          return changed ? copy : prev;
        });
      }
      if (patch.pairs !== undefined) {
        setValidationErrors((prev) => {
          const copy = { ...prev };
          let changed = false;
          Object.keys(copy).forEach((key) => {
            if (key.startsWith(`q_${qi}_pair_`) || key === `q_${qi}_pairs`) {
              delete copy[key];
              changed = true;
            }
          });
          return changed ? copy : prev;
        });
        // A duplicate-answer error (D-249) can be about a pair's own right side too,
        // so editing the pairs must clear it as well.
        clearValidationError(`q_${qi}_extraRights`);
      }
      if (patch.extraRights !== undefined) {
        clearValidationError(`q_${qi}_extraRights`);
      }
      if (patch.options !== undefined) {
        clearValidationError(`q_${qi}_correct`);
        clearValidationError(`q_${qi}_options`);
        // BUG-FIXED (round 6 coverage sweep): per-option "Option text is
        // required." errors (`q_${qi}_option_${oi}`) were never cleared on
        // edit for SINGLE/MULTIPLE_CHOICE — unlike the prompt/blanks/pairs
        // errors, which all self-clear — so a fixed option's field stayed
        // marked red until the whole quiz was re-saved successfully. Sweep
        // them the same way blanks/pairs already do.
        setValidationErrors((prev) => {
          const copy = { ...prev };
          let changed = false;
          Object.keys(copy).forEach((key) => {
            if (key.startsWith(`q_${qi}_option_`)) {
              delete copy[key];
              changed = true;
            }
          });
          return changed ? copy : prev;
        });
      }
      if (patch.chart !== undefined) {
        clearValidationError(`q_${qi}_chart`);
      }
      // BUG-FIXED (reedit sweep): CLASSIFICATION/GROUP save-errors had no
      // clearing branch at all — unlike every other type — so editing the
      // category labels/cards or a GROUP child left the stale red error on
      // screen until the whole quiz saved successfully again.
      if (patch.classification !== undefined) {
        clearValidationError(`q_${qi}_classification`);
      }
      if (patch.group !== undefined) {
        clearValidationError(`q_${qi}_group`);
      }
    },
    [clearValidationError],
  );

  const deleteQuestion = useCallback((qi: number) => {
    setQuestions((qs) => qs.filter((_, i) => i !== qi));
    // Expanded cards are tracked by index, so everything after the removed one shifts.
    setExpandedQuestions((prev) => {
      const next = new Set<number>();
      for (const i of prev) {
        if (i < qi) next.add(i);
        else if (i > qi) next.add(i - 1);
      }
      return next;
    });
    // Re-index/clear validation errors for deleted question or just clear all
    setValidationErrors({});
  }, []);

  const setOption = useCallback(
    (qi: number, oi: number, patch: Partial<Option>) => {
      setQuestions((qs) =>
        qs.map((q, i) => {
          if (i !== qi) return q;
          const single = q.type !== "MULTIPLE_CHOICE" && q.type !== "TRUE_FALSE";
          const options = q.options.map((o, j) => {
            if (j === oi) return { ...o, ...patch };
            /* v8 ignore next -- this component-level `setOption` prop is only ever
               invoked from the TRUE_FALSE row editor (SINGLE_CHOICE/MULTIPLE_CHOICE
               use ChoiceOptionsFields' own local setOption instead), so `q.type`
               here is always "TRUE_FALSE" and `single` is always false. */
            if (single && patch.isCorrect) return { ...o, isCorrect: false };
            return o;
          });
          return { ...q, options };
        }),
      );
      if (patch.text !== undefined) {
        clearValidationError(`q_${qi}_option_${oi}`);
      }
      if (patch.isCorrect !== undefined) {
        clearValidationError(`q_${qi}_correct`);
      }
    },
    [clearValidationError],
  );

  // True when the builder holds real content (not just the blank default), so we
  // only confirm before clobbering work the teacher has actually entered.
  // BUG-FIXED: this used to check only `prompt`/`options`, so a question whose
  // only real content lived in `blanks`/`pairs`/`classification`/`group`/
  // `chart` (e.g. MATCHING pairs with an empty top-level prompt) reported
  // false, silently skipping the "Replace questions?" confirm on import.
  const hasContent = questions.some(hasQuestionContent);

  const doImport = useCallback(
    async (file: File) => {
      setImporting(true);
      setError(null);
      setWarnings([]);
      try {
        const body = new FormData();
        body.append("file", file);
        const res = await apiFetch(`/api/lessons/${lessonId}/quiz/import-docx`, {
          method: "POST",
          body,
        });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.quiz.import.error"));

        const imported: Question[] = json.data.questions.map(
          (q: {
            prompt: string;
            type: string;
            points: number;
            explanation: string;
            options: { text: string; isCorrect: boolean }[];
            data?: { blanks?: { accept: string[] }[] } | null;
          }) => ({
            prompt: q.prompt,
            type: q.type,
            points: q.points,
            explanation: q.explanation ?? "",
            atSeconds: "",
            // .docx import never carries media.
            media: null,
            options: q.options.map((o) => ({
              text: o.text,
              isCorrect: Boolean(o.isCorrect),
              media: null,
            })),
            // FILL_BLANK carries its blanks in `data`; map them into the editor's
            // "|"-joined accepted-answers rows (matching the load() mapping).
            blanks: q.data?.blanks?.length
              ? q.data.blanks.map((b) => ({ accept: b.accept.join("|"), distractors: [] }))
              : [{ accept: "", distractors: [] }],
            pairs: [
              { left: "", right: "", leftMedia: null, rightMedia: null },
              { left: "", right: "", leftMedia: null, rightMedia: null },
            ],
            // Neither importer has a syntax for distractors, so an imported blank
            // is always typed and scored all-or-nothing; the teacher adds the
            // dropdown options afterwards (D-253).
            blankPartial: false,
            matchPartial: true,
            // The .docx/JSON importers do not produce MATCHING questions, so an
            // imported question never carries distractors (D-249).
            extraRights: [],
            matchStyle: "connect" as MatchStyle,
            // Importers carry neither a play budget nor a transcript; the teacher
            // adds both afterwards (D-250/D-251).
            audioMaxPlays: 0,
            audioTranscript: "",
            audioTranscriptReveal: "after_submit" as TranscriptReveal,
            chart: emptyChartData(),
            classification: emptyClassification(),
            group: emptyGroup(),
          }),
        );

        setQuestions(imported.length > 0 ? imported : [emptyQuestion()]);
        setExpandedQuestions(new Set());
        setWarnings(json.data.warnings ?? []);
        snackbar.success(t("teach.quiz.import.success", { count: imported.length }));
      } catch (e) {
        setError(e instanceof Error ? e.message : t("teach.quiz.import.error"));
      } finally {
        setImporting(false);
      }
    },
    [lessonId, snackbar, t],
  );

  const onFilePicked = (file: File | null) => {
    if (!file) return;
    if (hasContent) setPendingFile(file);
    else void doImport(file);
  };

  /** Translate a failed-response `error` string: a known code, else generic. */
  const jsonErrorText = (code: unknown) =>
    typeof code === "string" && JSON_IMPORT_FILE_ERROR_CODES.has(code)
      ? t(`teach.quiz.importJson.err.${code}`)
      : t("teach.quiz.importJson.error");

  const previewJson = async (file: File | null) => {
    if (!file) return;
    setImporting(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await apiFetch(`/api/lessons/${lessonId}/quiz/import-json`, {
        method: "POST",
        body,
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(jsonErrorText(json.error));
      setJsonFileName(file.name);
      setJsonDraft(json.data.questions as WireQuestion[]);
      setJsonReport(json.data as JsonImportReportView);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("teach.quiz.importJson.error"));
    } finally {
      setImporting(false);
    }
  };

  /** Append the reviewed draft — never replace, unlike the .docx import. */
  const appendJsonDraft = () => {
    const mapped: Question[] = jsonDraft.map(mapWireQuestion);
    setQuestions((qs) => {
      // Same starter rule as addFromBank: an untouched blank quiz is replaced.
      const isStarter =
        qs.length === 0 ||
        (qs.length === 1 &&
          qs[0].prompt.trim() === "" &&
          qs[0].options.every((o) => o.text.trim() === ""));
      return isStarter ? mapped : [...qs, ...mapped];
    });
    // A starter replacement shifts every index, and an import is exactly the moment
    // a wall of open cards would overwhelm — collapse the list either way.
    setExpandedQuestions(new Set());
    setJsonReport(null);
    setJsonDraft([]);
    snackbar.success(t("teach.quiz.importJson.success", { count: mapped.length }));
  };

  // Copy-on-use: map picked bank questions into editor drafts and append them.
  // They become independent Question rows on save (PUT replace-all), so editing
  // the bank later never touches this quiz.
  const addFromBank = useCallback(
    (picked: BankQuestionFull[]) => {
      // Bank questions share the wire question shape (+ CLASSIFICATION/GROUP data),
      // so the load mapper handles every type uniformly.
      const mapped: Question[] = picked.map((q) => mapWireQuestion(q as unknown as WireQuestion));
      // Replace a single empty starter question; otherwise append.
      setQuestions((qs) => {
        const isStarter =
          qs.length === 0 ||
          (qs.length === 1 &&
            qs[0].prompt.trim() === "" &&
            qs[0].options.every((o) => o.text.trim() === ""));
        return isStarter ? mapped : [...qs, ...mapped];
      });
      setExpandedQuestions(new Set());
      snackbar.success(t("teach.quiz.fromBank.added", { count: mapped.length }));
    },
    [snackbar, t],
  );

  const save = async (silent = false) => {
    // Silent autosave stays unobtrusive: no blocking overlay, no success toast.
    if (!silent) setSaving(true);
    setError(null);
    try {
      // Video quiz turned off → remove any existing quiz (idempotent).
      if (videoMode && !enabled) {
        const res = await fetch(`/api/lessons/${lessonId}/quiz`, { method: "DELETE" });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.quiz.saveError"));
        if (!silent) snackbar.success(t("teach.quiz.removed"));
        setInitialData({
          passingScore,
          required,
          enabled: false,
          questions,
          timeLimitMin,
          poolSize,
          shuffleQuestions,
          shuffleOptions,
          maxAttempts: maxAttempts ?? null,
        });
        setSavedAt(new Date().toLocaleTimeString());
        return;
      }

      // CLIENT-SIDE VALIDATION
      const valErrors: Record<string, string> = {};

      if (questions.length === 0) {
        valErrors.questions = t("teach.quiz.validation.atLeastOneQuestion");
      }

      if (!videoMode) {
        if (timeLimitMin !== "") {
          const val = Number(timeLimitMin);
          if (isNaN(val) || val <= 0 || !Number.isInteger(val)) {
            valErrors.timeLimit = t("teach.quiz.validation.timeLimitPositive");
          }
        }
        if (poolSize !== "") {
          const val = Number(poolSize);
          if (isNaN(val) || val <= 0 || !Number.isInteger(val)) {
            valErrors.poolSize = t("teach.quiz.validation.poolSizePositive");
          } else if (val > questions.length) {
            valErrors.poolSize = t("teach.quiz.validation.poolSizeMax", {
              count: questions.length,
            });
          }
        }
      }

      if (required && !controlled) {
        const val = Number(passingScore);
        if (isNaN(val) || val < 0 || val > 100 || !Number.isInteger(val)) {
          valErrors.passingScore = t("teach.quiz.validation.passingScoreRange");
        }
      }

      questions.forEach((q, qi) => {
        if (q.prompt.trim() === "") {
          valErrors[`q_${qi}_prompt`] = t("teach.quiz.validation.promptRequired");
        }

        if (q.type === "FILL_BLANK") {
          const nums = blankMarkers(q.prompt);
          const n = q.blanks.length;
          const sorted = [...nums].sort((a, b) => a - b);
          const ok = nums.length === n && sorted.every((v, i) => v === i + 1);
          /* v8 ignore start -- `ok` is the same check as fillBlankValid(q), whose
             negation is exactly what makes `fillInvalid` true; fillInvalid already
             disables every path that can reach save() (the Save button itself,
             the autosave effect, and the Ctrl+S handler all gate on it), so `!ok`
             can never be true by the time this code runs. */
          if (!ok) {
            valErrors[`q_${qi}_prompt`] = t("teach.quiz.blankMismatch", {
              markers: nums.length,
              blanks: n,
            });
          }
          /* v8 ignore stop */
          q.blanks.forEach((b, bi) => {
            if (b.accept.trim() === "") {
              valErrors[`q_${qi}_blank_${bi}`] = t("teach.quiz.validation.blankRequired");
            } else if (
              duplicateBlankOptions({
                accept: b.accept
                  .split("|")
                  .map((s) => s.trim())
                  .filter(Boolean),
                distractors: b.distractors,
              }).length
            ) {
              // Mirrors the server refine — a distractor equal to an accepted answer
              // would grade as correct (D-253).
              valErrors[`q_${qi}_blank_${bi}`] = t("teach.quiz.blankDistractorDuplicate");
            }
          });
        } else if (q.type === "MATCHING") {
          /* v8 ignore start -- q.pairs can never have <2 entries: baseQuestionFields
             defaults to 2 pairs, mapWireQuestion falls back to base.pairs whenever
             the wire data has <2, and the remove-pair button is disabled at
             length<=2 — so this only guards a shape that can't occur via any path. */
          if (q.pairs.length < 2) {
            valErrors[`q_${qi}_pairs`] = t("teach.quiz.validation.pairsMin");
          }
          /* v8 ignore stop */
          q.pairs.forEach((p, pi) => {
            if (p.left.trim() === "") {
              valErrors[`q_${qi}_pair_${pi}_left`] = t("teach.quiz.validation.pairLeftRequired");
            }
            if (p.right.trim() === "") {
              valErrors[`q_${qi}_pair_${pi}_right`] = t("teach.quiz.validation.pairRightRequired");
            }
          });
          // Distractors must not repeat a correct answer or each other (D-249):
          // answers are matched by TEXT, so a duplicate would silently turn a
          // distractor into a correct answer. Same helper the server validates with,
          // so the client and the API can never disagree about what is legal.
          if (
            duplicateRightTexts(serializePairs(q.pairs), serializeExtraRights(q.extraRights)).length
          ) {
            valErrors[`q_${qi}_extraRights`] = t("teach.quiz.extraRightDuplicate");
          }
        } else if (q.type === "CHART") {
          const issues = chartDraftIssues(q.chart);
          /* v8 ignore start -- identical to the `chartInvalid` computation above,
             which already disables every path to save() (button/autosave/Ctrl+S)
             whenever any CHART question has issues, so issues.length can never be
             >0 by the time this runs. */
          if (issues.length > 0) {
            valErrors[`q_${qi}_chart`] = issues.join(", ");
          }
          /* v8 ignore stop */
        } else if (q.type === "CLASSIFICATION") {
          if (!classificationValid(q.classification)) {
            valErrors[`q_${qi}_classification`] = t("teach.quiz.classification.invalid");
          }
        } else if (q.type === "ORDERING") {
          // Mirrors orderingDataSchema (validation.ts): ≥2 sentences, none colliding under
          // answerMatches. Items reach here already trimmed and non-empty via
          // splitOrderingLines, so those two rules are the whole contract.
          //
          // This branch is what makes the type saveable at all. Without it an ORDERING
          // question fell through to the choice branch below, which flagged the two
          // empty-text options every draft carries from baseQuestionFields — errors keyed
          // `option_*`, which the ORDERING fields block never renders. The teacher got
          // "save failed, check the fields marked red" with nothing marked red anywhere.
          const dupes = duplicateItemTexts(q.ordering.items);
          if (q.ordering.items.length < 2) {
            valErrors[`q_${qi}_ordering`] = t("teach.quiz.ordering.minItemsError");
          } else if (dupes.length) {
            valErrors[`q_${qi}_ordering`] = t("teach.quiz.ordering.duplicateError", {
              items: dupes.join(", "),
            });
          }
        } else if (q.type === "GROUP") {
          if (q.group.children.length < 1) {
            valErrors[`q_${qi}_group`] = t("teach.quiz.group.childrenMin");
          } else if (!q.group.children.every(childValid)) {
            valErrors[`q_${qi}_group`] = t("teach.quiz.group.childInvalid");
          }
        } else {
          if (q.options.length < 2) {
            valErrors[`q_${qi}_options`] = t("teach.quiz.validation.optionsMin");
          }
          q.options.forEach((o, oi) => {
            if (o.text.trim() === "") {
              valErrors[`q_${qi}_option_${oi}`] = t("teach.quiz.validation.optionRequired");
            }
          });

          const hasCorrect = q.options.some((o) => o.isCorrect);
          if (!hasCorrect) {
            valErrors[`q_${qi}_correct`] = t("teach.quiz.validation.correctRequired");
          }
        }
      });

      if (Object.keys(valErrors).length > 0) {
        // Silent autosave stays unobtrusive (see D-90): skip quietly instead of
        // painting fields red / surfacing the failure banner while the teacher is
        // still mid-edit. Highlighting is reserved for the manual Save action.
        if (silent) return;
        setValidationErrors(valErrors);
        // Every field error is painted inside a card body, so a rejected save must
        // open the offending cards or the teacher sees only the red banner.
        setExpandedQuestions((prev) => {
          const next = new Set(prev);
          for (const key of Object.keys(valErrors)) {
            const match = /^q_(\d+)_/.exec(key);
            if (match) next.add(Number(match[1]));
          }
          return next;
        });
        // Exam fields live in the lesson-config drawer (D-259) — surface them so
        // the parent can open the drawer and paint the inputs.
        if (valErrors.timeLimit || valErrors.poolSize) {
          onExamValidationErrors?.({
            timeLimit: valErrors.timeLimit,
            poolSize: valErrors.poolSize,
          });
        }
        setError(t("teach.quiz.validation.failedAlert"));
        setSaving(false);
        return;
      }

      setValidationErrors({});
      onExamValidationErrors?.({});

      const res = await fetch(`/api/lessons/${lessonId}/quiz`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passingScore,
          required,
          timeLimitSeconds: !videoMode && timeLimitMin ? Number(timeLimitMin) * 60 : null,
          poolSize: !videoMode && poolSize ? Number(poolSize) : null,
          shuffleQuestions: !videoMode ? shuffleQuestions : false,
          shuffleOptions: !videoMode ? shuffleOptions : false,
          // Teacher-set attempt cap (D-226); null = unlimited. Video checkpoint
          // quizzes have no retry cap, so never send one for them.
          maxAttempts: !videoMode ? (maxAttempts ?? null) : null,
          questions: questions.map((q) => ({
            prompt: q.prompt,
            type: q.type,
            points: q.points,
            explanation: q.explanation || undefined,
            atSeconds: videoMode && q.atSeconds !== "" ? Number(q.atSeconds) : null,
            mediaUrl: q.media?.url ?? null,
            mediaKind: q.media?.kind ?? null,
            options:
              q.type === "FILL_BLANK" ||
              q.type === "MATCHING" ||
              q.type === "CHART" ||
              q.type === "CLASSIFICATION" ||
              q.type === "ORDERING" ||
              q.type === "GROUP"
                ? []
                : q.options.map((o) => ({
                    text: o.text,
                    isCorrect: o.isCorrect,
                    mediaUrl: o.media?.url ?? null,
                    mediaKind: o.media?.kind ?? null,
                  })),
            data: withAudioSettings(
              q.type === "FILL_BLANK"
                ? serializeFillBlank(q)
                : q.type === "MATCHING"
                  ? serializeMatching(q)
                  : q.type === "CHART"
                    ? { chart: toWireChart(q.chart) }
                    : q.type === "CLASSIFICATION"
                      ? { classification: serializeClassification(q.classification) }
                      : q.type === "ORDERING"
                        ? { ordering: serializeOrdering(q.ordering) }
                        : q.type === "GROUP"
                          ? {
                              group: {
                                stimulus: q.group.stimulus.trim() || undefined,
                                children: q.group.children.map(serializeChild),
                              },
                            }
                          : undefined,
              q,
            ),
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.quiz.saveError"));
      if (!silent) snackbar.success(t("teach.quiz.saved"));
      setInitialData({
        passingScore,
        required,
        enabled: videoMode ? enabled : true,
        questions: questions.map((q) => ({
          ...q,
          options: q.options.map((o) => ({ ...o })),
        })),
        timeLimitMin,
        poolSize,
        shuffleQuestions,
        shuffleOptions,
        maxAttempts: maxAttempts ?? null,
      });
      setSavedAt(new Date().toLocaleTimeString());
    } catch (e) {
      // A transfer may have landed while this tab was open (D-263): the writer
      // is no longer the owner, so every save fails. Say so once and re-render
      // from the server instead of letting the user retry into the same wall.
      if (isOwnershipLost(e)) {
        snackbar.error(t("teach.classroom.ownerTransfer.ownershipChanged"));
        router.refresh();
        return;
      }
      setError(e instanceof Error ? e.message : t("teach.quiz.saveErrorShort"));
    } finally {
      if (!silent) setSaving(false);
    }
  };

  // Silent autosave (see D-90): once the quiz becomes dirty (and valid, not
  // mid-save), schedule a save `interval` later that persists the latest state
  // (saveRef always points at the current save). Cleared/re-armed when dirtiness
  // or the preference changes. The manual save button stays available too.
  const saveRef = useRef<(silent?: boolean) => void>(() => {});
  saveRef.current = save;
  useEffect(() => {
    const blocked = fillInvalid || chartInvalid || orderingInvalid;
    if (!autosaveEnabled || !dirty || blocked || saving || loading) return;
    const id = setTimeout(() => saveRef.current(true), clampInterval(autosaveIntervalSec) * 1000);
    return () => clearTimeout(id);
  }, [
    autosaveEnabled,
    autosaveIntervalSec,
    dirty,
    fillInvalid,
    chartInvalid,
    orderingInvalid,
    saving,
    loading,
  ]);

  // Ctrl+S key binding to save quiz. `fillInvalid` here is the packed "any question is
  // unsaveable" flag, so every invalid-kind must be folded in or Ctrl+S bypasses the guard the
  // save button enforces.
  const saveStateRef = useRef({
    saving,
    loading,
    dirty,
    fillInvalid: fillInvalid || chartInvalid || orderingInvalid,
  });
  useEffect(() => {
    saveStateRef.current = {
      saving,
      loading,
      dirty,
      fillInvalid: fillInvalid || chartInvalid || orderingInvalid,
    };
  }, [saving, loading, dirty, fillInvalid, chartInvalid, orderingInvalid]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        const {
          saving: curSaving,
          loading: curLoading,
          dirty: curDirty,
          fillInvalid: curFillInvalid,
        } = saveStateRef.current;
        if (!curSaving && !curLoading && curDirty && !curFillInvalid) {
          void saveRef.current(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Stack spacing={2}>
      <LoadingOverlay open={saving || importing} />
      {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}

      {/* Master switch: opt in/out of in-video questions to declutter the UI. */}
      {videoMode ? (
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          <FormControlLabel
            control={<Switch checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />}
            label={t("teach.quiz.useQuiz")}
            sx={{ mr: 0 }}
          />
          <ModernHelpTooltip
            title={t("teach.quiz.useQuizHintOff")}
            variant="help"
            ariaLabel={t("teach.quiz.useQuiz")}
          />
        </Box>
      ) : null}

      {enabled ? (
        <>
          {/* Import-from-.docx toolbar: seed the builder from a Word test. */}
          <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
            <ModernButton
              buttonVariant="secondary"
              startIcon={canImportDocx ? <UploadIcon size={18} /> : <LockIcon size={18} />}
              disabled={importing}
              onClick={() =>
                canImportDocx
                  ? fileInputRef.current?.click()
                  : openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)
              }
            >
              {importing ? t("teach.quiz.import.importing") : t("teach.quiz.import.button")}
            </ModernButton>
            <ModernHelpTooltip
              title={t("teach.quiz.import.hint")}
              html
              ariaLabel={t("teach.quiz.import.button")}
            />
            <ModernButton
              buttonVariant="ghost"
              startIcon={<PlusIcon size={18} />}
              onClick={() => setBankOpen(true)}
            >
              {t("teach.quiz.fromBank.button")}
            </ModernButton>
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              hidden
              onChange={(e) => {
                onFilePicked(e.target.files?.[0] ?? null);
                e.target.value = ""; // allow re-selecting the same file
              }}
            />
            <ModernButton
              buttonVariant="secondary"
              startIcon={canImportDocx ? <UploadIcon size={18} /> : <LockIcon size={18} />}
              disabled={importing}
              onClick={() =>
                canImportDocx
                  ? jsonInputRef.current?.click()
                  : openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)
              }
            >
              {t("teach.quiz.importJson.button")}
            </ModernButton>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                void previewJson(e.target.files?.[0] ?? null);
                e.target.value = ""; // allow re-selecting the same file
              }}
            />
            <BankPickerDialog
              open={bankOpen}
              onClose={() => setBankOpen(false)}
              onAdd={addFromBank}
            />
            <JsonImportPreviewDialog
              open={jsonReport !== null}
              fileName={jsonFileName}
              report={jsonReport}
              note={
                jsonReport
                  ? t("teach.quiz.importJson.appendNote", {
                      count: jsonReport.validCount,
                      existing: questions.length,
                    })
                  : undefined
              }
              // Owner-scoped (D-219): the save path gates quiz_media on the
              // course OWNER's tier, so a co-teacher must see the owner's lock.
              mediaWarning={Boolean(jsonReport?.usesMedia) && !canMedia}
              busy={importing}
              onCancel={() => {
                setJsonReport(null);
                setJsonDraft([]);
              }}
              onConfirm={appendJsonDraft}
            />
          </Stack>

          {warnings.length > 0 ? (
            <ModernAlert severity="warning" onClose={() => setWarnings([])}>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {t("teach.quiz.import.warningsTitle", { count: warnings.length })}
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                {warnings.map((w, i) => (
                  <li key={i}>
                    <Typography variant="body2">
                      {t(`teach.quiz.import.warn.${w.code}`, w.params)}
                    </Typography>
                  </li>
                ))}
              </Box>
            </ModernAlert>
          ) : null}

          {/* Exam settings moved to the lesson-config drawer (D-259). When the
              parent does not own them (standalone / tests), keep a compact
              fallback so save/validation still has inputs to drive. */}
          {!videoMode && !examControlled ? (
            <Paper variant="outlined" sx={{ p: 2, borderRadius: `${tokens.radius.md}px` }}>
              <Typography
                component="span"
                sx={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.1em",
                  color: "secondary.dark",
                  mb: 1.5,
                }}
              >
                {t("teach.quiz.exam.title")}
              </Typography>
              <Stack spacing={2}>
                <Box>
                  <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                    <ModernTextField
                      type="number"
                      size="small"
                      label={t("teach.quiz.exam.timeLimit")}
                      value={timeLimitMin}
                      onChange={(e) => setTimeLimitMin(e.target.value)}
                      error={!!validationErrors.timeLimit}
                      helperText={validationErrors.timeLimit}
                      slotProps={{
                        input: {
                          endAdornment: (
                            <InputAdornment position="end">
                              {t("teach.quiz.exam.timeLimitUnit")}
                            </InputAdornment>
                          ),
                        },
                      }}
                      sx={{ width: 200 }}
                    />
                    <ModernHelpTooltip
                      title={t("teach.quiz.exam.timeLimitHint")}
                      variant="info"
                      ariaLabel={t("teach.quiz.exam.timeLimit")}
                    />
                  </Stack>
                </Box>

                <Box>
                  <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                    <ModernTextField
                      type="number"
                      size="small"
                      label={t("teach.quiz.exam.poolSize")}
                      value={poolSize}
                      onChange={(e) => setPoolSize(e.target.value)}
                      error={!!validationErrors.poolSize}
                      helperText={validationErrors.poolSize}
                      disabled={!canRandomPool}
                      sx={{ width: 200 }}
                    />
                    <ModernHelpTooltip
                      title={t("teach.quiz.exam.poolSizeHint")}
                      variant="info"
                      ariaLabel={t("teach.quiz.exam.poolSize")}
                    />
                  </Stack>
                </Box>
                <FormControlLabel
                  control={
                    <Switch
                      checked={shuffleQuestions}
                      disabled={!canRandomPool}
                      onChange={(e) => setShuffleQuestions(e.target.checked)}
                    />
                  }
                  label={t("teach.quiz.exam.shuffleQuestions")}
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={shuffleOptions}
                      disabled={!canRandomPool}
                      onChange={(e) => setShuffleOptions(e.target.checked)}
                    />
                  }
                  label={t("teach.quiz.exam.shuffleOptions")}
                />
                {!canRandomPool ? (
                  <ModernButton
                    buttonVariant="ghost"
                    startIcon={<LockIcon size={16} />}
                    onClick={() => openUpgrade(FEATURES.QUIZ_RANDOM_POOL)}
                    sx={{ alignSelf: "flex-start" }}
                  >
                    {t("teach.quiz.exam.locked")}
                  </ModernButton>
                ) : null}
              </Stack>
            </Paper>
          ) : null}

          {videoMode ? (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
              <FormControlLabel
                control={
                  <Switch checked={required} onChange={(e) => setRequired(e.target.checked)} />
                }
                label={t("teach.quiz.requiredToPass")}
                sx={{ mr: 0 }}
              />
              <ModernHelpTooltip
                title={required ? t("teach.quiz.requiredHint") : t("teach.quiz.optionalHint")}
                variant="help"
                ariaLabel={t("teach.quiz.requiredToPass")}
              />
            </Box>
          ) : null}

          {/* Passing score only matters when the questions gate completion.
              For QUIZ lessons it's controlled by the parent (shown in the
              completion criteria), so the inline input is hidden. */}
          {required && !controlled ? (
            <ModernTextField
              label={t("teach.quiz.passingScore")}
              type="number"
              value={passingScore}
              onChange={(e) => {
                setPassingScore(Number(e.target.value));
                clearValidationError("passingScore");
              }}
              error={!!validationErrors.passingScore}
              helperText={validationErrors.passingScore}
              sx={{ width: 160 }}
            />
          ) : null}

          <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, flexWrap: "wrap" }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              {t("teach.quiz.questionCount", { count: questions.length })}
            </Typography>
            <ModernHelpTooltip
              title={t("teach.quiz.collapsedHint")}
              variant="help"
              ariaLabel={t("teach.quiz.questionCount", { count: questions.length })}
            />
            <Box sx={{ flex: 1 }} />
            {questions.length > 0 ? (
              <>
                <ModernButton
                  buttonVariant="ghost"
                  size="small"
                  onClick={() => setExpandedQuestions(new Set(questions.map((_, i) => i)))}
                >
                  {t("teach.quiz.expandAll")}
                </ModernButton>
                <ModernButton
                  buttonVariant="ghost"
                  size="small"
                  onClick={() => setExpandedQuestions(new Set())}
                >
                  {t("teach.quiz.collapseAll")}
                </ModernButton>
              </>
            ) : null}
          </Stack>

          {validationErrors.questions ? (
            <ModernAlert severity="error" sx={{ mb: 1.5 }}>
              {validationErrors.questions}
            </ModernAlert>
          ) : null}

          {questions.length === 0 ? (
            <ModernEmptyState
              icon={<StackIcon size={38} />}
              title={t("teach.quiz.emptyQuestionsTitle")}
              description={t("teach.quiz.emptyQuestionsBody")}
              action={
                <ModernButton
                  buttonVariant="primary"
                  startIcon={<PlusIcon size={18} />}
                  onClick={() => setTypeDialog({ scope: "top", mode: "create" })}
                >
                  {t("teach.quiz.emptyQuestionsCta")}
                </ModernButton>
              }
            />
          ) : (
            <>
              {questions.map((q, qi) => {
                const qErrors = Object.entries(validationErrors)
                  .filter(([key]) => key.startsWith(`q_${qi}_`))
                  .reduce(
                    (acc, [key, val]) => {
                      acc[key.substring(`q_${qi}_`.length)] = val;
                      return acc;
                    },
                    {} as Record<string, string>,
                  );

                return (
                  <QuestionEditorItem
                    key={qi}
                    q={q}
                    qi={qi}
                    expanded={expandedQuestions.has(qi)}
                    onToggleExpanded={toggleQuestion}
                    needsFix={questionBlocksSave(q) || Object.keys(qErrors).length > 0}
                    videoMode={videoMode}
                    updateQuestion={updateQuestion}
                    deleteQuestion={deleteQuestion}
                    setOption={setOption}
                    t={t}
                    onOpenMathEditor={handleOpenMathEditor}
                    canMedia={canMedia}
                    onLockedMedia={onLockedMedia}
                    onOpenMediaPicker={handleOpenMediaPicker}
                    errors={qErrors}
                    onRequestChangeType={() => setTypeDialog({ scope: "top", mode: "change", qi })}
                    onRequestAddChild={() => setTypeDialog({ scope: "child", mode: "create", qi })}
                    onRequestChangeChildType={(ci) =>
                      setTypeDialog({ scope: "child", mode: "change", qi, ci })
                    }
                  />
                );
              })}

              <Box>
                <ModernButton
                  buttonVariant="ghost"
                  startIcon={<PlusIcon size={18} />}
                  onClick={() => setTypeDialog({ scope: "top", mode: "create" })}
                >
                  {t("teach.quiz.addQuestion")}
                </ModernButton>
              </Box>
            </>
          )}
        </>
      ) : null}

      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          gap: 2,
          pt: 2,
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        <Tooltip title={t("teach.quiz.saveTooltip")} arrow>
          <span style={{ display: "inline-flex" }}>
            <ModernButton
              buttonVariant="primary"
              onClick={() => save()}
              disabled={
                saving ||
                loading ||
                !dirty ||
                fillInvalid ||
                chartInvalid ||
                orderingInvalid ||
                (questions.length === 0 && !(videoMode && !enabled))
              }
            >
              {saving ? t("common.saving") : t("teach.quiz.save")}
            </ModernButton>
          </span>
        </Tooltip>
        {fillInvalid ? (
          <Typography variant="caption" sx={{ color: "warning.dark", fontWeight: 600 }}>
            {t("teach.quiz.fixBlanks")}
          </Typography>
        ) : chartInvalid ? (
          <Typography variant="caption" sx={{ color: "warning.dark", fontWeight: 600 }}>
            {t("teach.quiz.chart.fixChart")}
          </Typography>
        ) : orderingInvalid ? (
          <Typography variant="caption" sx={{ color: "warning.dark", fontWeight: 600 }}>
            {t("teach.quiz.ordering.fixOrdering")}
          </Typography>
        ) : (
          <SaveStatus dirty={dirty} savedAt={savedAt} />
        )}
      </Stack>

      {/* Confirm before replacing existing questions with the imported set. */}
      <ModernDialog
        open={pendingFile !== null}
        onClose={() => setPendingFile(null)}
        title={t("teach.quiz.import.dialogTitle")}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setPendingFile(null)}>
              {t("teach.quiz.import.cancel")}
            </ModernButton>
            <ModernButton
              buttonVariant="straw"
              onClick={() => {
                const f = pendingFile;
                setPendingFile(null);
                if (f) void doImport(f);
              }}
            >
              {t("teach.quiz.import.confirm")}
            </ModernButton>
          </>
        }
      >
        <Typography variant="body2">
          {t("teach.quiz.import.dialogBody", { count: questions.length })}
        </Typography>
      </ModernDialog>

      <MathInputDialog
        open={mathTarget !== null}
        onClose={() => setMathTarget(null)}
        onConfirm={handleConfirmMath}
        initialLatex=""
        initialIsBlock={false}
      />

      {/* Image picker (reused from the block editor) — sets the field's media slot. */}
      <ImagePickerDialog
        open={mediaTarget?.kind === "IMAGE"}
        onClose={() => setMediaTarget(null)}
        onSelect={({ url }) => {
          mediaTarget?.onPick(url);
          setMediaTarget(null);
        }}
        confirmLabel={t("teach.quiz.insert.image")}
      />

      {/* Video/audio attach = the shared upload · link · library dialog (D-246).
          A library/uploaded video is a Bunny HLS URL, rendered by QuizFieldMedia →
          VideoEmbed (HLS-aware). No courseId here → caps resolve on the actor's
          tier (the teacher editing a quiz is the owner in the common case). */}
      {mediaTarget?.kind === "VIDEO" || mediaTarget?.kind === "AUDIO" ? (
        <MediaSourceDialog
          open
          onClose={() => setMediaTarget(null)}
          mediaType={mediaTarget.kind === "VIDEO" ? "video" : "audio"}
          onSelect={({ url }) => {
            mediaTarget?.onPick(url);
            setMediaTarget(null);
          }}
        />
      ) : null}

      {typeDialog ? (
        <QuestionTypeDialog
          open
          mode={typeDialog.mode}
          allowedTypes={typeDialog.scope === "child" ? GROUP_CHILD_TYPES : QUESTION_TYPES}
          initialType={
            typeDialog.mode === "create"
              ? lastCreatedType
              : typeDialog.scope === "top"
                ? (questions[typeDialog.qi]?.type ?? "SINGLE_CHOICE")
                : (questions[typeDialog.qi]?.group.children[typeDialog.ci]?.type ?? "SINGLE_CHOICE")
          }
          isLocked={(type) => {
            if (typeDialog.scope === "child") {
              return (type === "CLASSIFICATION" || type === "ORDERING") && !canClassify;
            }
            return (
              (type === "CHART" && !canChart) ||
              (type === "CLASSIFICATION" && !canClassify) ||
              (type === "ORDERING" && !canClassify) ||
              (type === "GROUP" && !canGroup)
            );
          }}
          onLocked={(type) => {
            if (type === "CHART") onLockedChart();
            else if (type === "CLASSIFICATION" || type === "ORDERING") onLockedClassify();
            else if (type === "GROUP") onLockedGroup();
          }}
          onClose={() => setTypeDialog(null)}
          onConfirm={(type) => {
            if (typeDialog.scope === "top" && typeDialog.mode === "create") {
              setLastCreatedType(type);
              setExpandedQuestions((prev) => new Set(prev).add(questions.length));
              setQuestions((qs) => [...qs, createQuestionOfType(type)]);
              clearValidationError("questions");
              return;
            }
            if (typeDialog.scope === "top" && typeDialog.mode === "change") {
              const qi = typeDialog.qi;
              setQuestions((qs) => qs.map((q, i) => (i === qi ? applyQuestionType(q, type) : q)));
              return;
            }
            if (typeDialog.scope === "child" && typeDialog.mode === "create") {
              const qi = typeDialog.qi;
              setLastCreatedType(type);
              setQuestions((qs) =>
                qs.map((q, i) => {
                  if (i !== qi) return q;
                  return {
                    ...q,
                    group: {
                      ...q.group,
                      children: [...q.group.children, createChildOfType(type)],
                    },
                  };
                }),
              );
              return;
            }
            if (typeDialog.scope === "child" && typeDialog.mode === "change") {
              const { qi, ci } = typeDialog;
              setQuestions((qs) =>
                qs.map((q, i) => {
                  if (i !== qi) return q;
                  return {
                    ...q,
                    group: {
                      ...q.group,
                      children: q.group.children.map((c, j) =>
                        j === ci ? applyQuestionType(c, type) : c,
                      ),
                    },
                  };
                }),
              );
            }
          }}
        />
      ) : null}
    </Stack>
  );
}

export default memo(QuizEditor);
