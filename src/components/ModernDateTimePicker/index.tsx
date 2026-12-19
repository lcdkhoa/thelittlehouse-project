"use client";

import { CalendarIcon, ChevronDoubleIcon, ChevronIcon, ClockIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import {
  Box,
  Button,
  Divider,
  IconButton,
  Popover,
  Stack,
  type Theme,
  Typography,
  alpha,
} from "@mui/material";
import {
  addDays,
  addMonths,
  endOfMonth,
  format as fmtDate,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  isToday,
  lastDayOfMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { enUS, vi as viLocale } from "date-fns/locale";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocale, useTranslation } from "@/contexts/LocaleContext";

// ─── Types ───────────────────────────────────────────────────────────────────

export type DateTimePickerMode = "datetime" | "date" | "time" | "range";
export type DateRange = [Date | null, Date | null];
export type DateTimePickerValue = Date | null | DateRange;

export interface DateTimePreset {
  /** i18n key under `datetimePicker.*`, or a literal label. */
  labelKey: string;
  /** Produce the Date to apply (evaluated on click). */
  get: () => Date;
}

export interface DateRangePreset {
  /** key dưới `datetimePicker.rangePreset.*` */
  labelKey: string;
  /** Mốc khoảng, tính lúc bấm. `to` có thể null (khoảng mở đến hôm nay). */
  getRange: () => [Date, Date | null];
}

export interface ModernDateTimePickerProps {
  mode?: DateTimePickerMode;
  value?: DateTimePickerValue;
  onChange?: (value: DateTimePickerValue) => void;
  label?: React.ReactNode;
  /** "notched" (default) floats the label on the border; "above" puts it over the box like ModernTextField's labelPlacement="above", so the two line up in one row. */
  labelPlacement?: "notched" | "above";
  // Đ-7 CỐ Ý KHÔNG thêm prop `hint` ở đây, khác với ModernTextField/ModernField.
  // Đo được: trong 49 chỗ `FieldLabel` bị thay, đúng MỘT chỗ đứng trên một
  // ModernDateTimePicker (AssignmentConfigPanel:302) và chỗ đó KHÔNG dùng `hint`
  // ⇒ 0 call site cần. Thêm nó sẽ buộc phải chọn một thay đổi layout (tooltip
  // không được nằm TRONG trigger: mọi thứ trong `role="button"` đều thành phần
  // của tên khả truy cập, và nút-trong-nút là HTML sai) cho một tính năng không
  // ai gọi. Khi nào có call site thật thì thêm.
  /**
   * Stable id on the focusable trigger. Required for the 3-tier form-error model
   * (D-317/D-318): `useFormErrors` locates the errored field by id to focus and
   * scroll it, and `aria-describedby` only wires up when an id is present —
   * same rule MUI's TextField follows.
   */
  id?: string;
  helperText?: React.ReactNode;
  error?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  minDateTime?: Date;
  maxDateTime?: Date;
  /** Minute granularity for the time wheel. Default 1. */
  minuteStep?: number;
  /** 0 = Sunday … 1 = Monday (default). */
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** Months shown for range. Default 2 (falls back to 1 on narrow screens). */
  numberOfMonths?: 1 | 2;
  /** Future-scheduling quick picks. `false` hides the rail. */
  presets?: DateTimePreset[] | false;
  /** Quick range presets (e.g. filter presets). When non-empty in mode="date", replaces `presets`. */
  rangePresets?: DateRangePreset[];
  /** Callback invoked when a range preset is clicked. Closes the popover without firing `onChange`. */
  onRangePreset?: (range: [Date, Date | null], preset: DateRangePreset) => void;
  /** display format; defaults by mode. */
  format?: string;
  size?: "small" | "medium";
  placeholder?: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const isRange = (m: DateTimePickerMode) => m === "range";
const asDate = (v: DateTimePickerValue): Date | null => (v == null || Array.isArray(v) ? null : v);
const asRange = (v: DateTimePickerValue): DateRange => (Array.isArray(v) ? v : [null, null]);

function defaultFormat(mode: DateTimePickerMode): string {
  if (mode === "date") return "dd/MM/yyyy";
  if (mode === "time") return "HH:mm";
  return "dd/MM/yyyy HH:mm";
}

const DEFAULT_PRESETS: DateTimePreset[] = [
  { labelKey: "now", get: () => new Date() },
  {
    labelKey: "todayEnd",
    get: () => {
      const d = new Date();
      d.setHours(23, 59, 0, 0);
      return d;
    },
  },
  {
    labelKey: "tomorrow9",
    get: () => {
      const d = addDays(new Date(), 1);
      d.setHours(9, 0, 0, 0);
      return d;
    },
  },
  { labelKey: "plus3", get: () => addDays(new Date(), 3) },
  { labelKey: "plus7", get: () => addDays(new Date(), 7) },
  {
    labelKey: "endOfMonth",
    get: () => {
      const d = lastDayOfMonth(new Date());
      d.setHours(23, 59, 0, 0);
      return d;
    },
  },
];

// ─── Time wheel ──────────────────────────────────────────────────────────────

const VISIBLE = 5;
// Odd number of stacked copies used for the cyclic wheel; the scroll is kept
// parked in the middle copy and re-centered on every settle so it loops forever.
const COPIES = 5;

function TimeWheel({
  labels,
  index,
  onIndex,
  rowH,
  fontSize,
  colWidth,
  ariaPrev,
  ariaNext,
  cyclic = false,
}: {
  labels: string[];
  index: number;
  onIndex: (i: number) => void;
  rowH: number;
  fontSize: number;
  colWidth: number;
  ariaPrev: string;
  ariaNext: string;
  /** When true the wheel wraps around endlessly (…59 → 00 → 01…). */
  cyclic?: boolean;
}) {
  const N = labels.length;
  const scrollRef = useRef<HTMLDivElement>(null);
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clamp = (i: number) => Math.max(0, Math.min(N - 1, i));
  const wrap = (i: number) => ((i % N) + N) % N;

  // Cyclic mode renders COPIES blocks with no spacers; the centered item sits
  // 2 rows below scrollTop, whereas the padded (non-cyclic) mode centers at
  // scrollTop exactly. `pad` reconciles the two for painting/measurement.
  const pad = cyclic ? 2 : 0;
  const midStart = Math.floor(COPIES / 2) * N;
  // scrollTop that centers the given logical index.
  const topFor = (i: number) => (cyclic ? midStart + i - 2 : i) * rowH;

  const paint = () => {
    const el = scrollRef.current;
    if (!el) return;
    const center = el.scrollTop / rowH + pad;
    Array.from(el.querySelectorAll<HTMLElement>("[data-wheel-item]")).forEach((it, i) => {
      const dist = Math.abs(i - center);
      it.style.opacity = String(Math.max(0.28, 1 - dist * 0.34));
      it.style.fontWeight = dist < 0.5 ? "800" : "700";
    });
  };

  // External changes (preset / arrows / prop) re-align the scroll position.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const target = topFor(index);
    if (Math.abs(el.scrollTop - target) > 0.5) el.scrollTop = target;
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, rowH, labels.length]);

  const handleScroll = () => {
    paint();
    if (commitTimer.current) clearTimeout(commitTimer.current);
    const el = scrollRef.current;
    if (!el) return;
    commitTimer.current = setTimeout(() => {
      if (cyclic) {
        const logical = wrap(Math.round(el.scrollTop / rowH) + pad);
        const target = topFor(logical);
        // Re-park in the middle copy (visually seamless — identical labels).
        if (Math.abs(el.scrollTop - target) > 0.5) {
          el.scrollTop = target;
          paint();
        }
        if (logical !== index) onIndex(logical);
      } else {
        const i = clamp(Math.round(el.scrollTop / rowH));
        if (i !== index) onIndex(i);
      }
    }, 110);
  };

  const step = (d: number) => onIndex(cyclic ? wrap(index + d) : clamp(index + d));

  // Cyclic: COPIES stacked blocks (no spacers). Non-cyclic: single list padded
  // top/bottom so the first/last item can reach the centre.
  const items = cyclic
    ? Array.from({ length: COPIES * N }, (_, k) => ({ key: k, label: labels[k % N], i: k % N }))
    : labels.map((label, i) => ({ key: i, label, i }));

  return (
    <Stack sx={{ alignItems: "stretch" }}>
      <IconButton
        size="small"
        aria-label={ariaPrev}
        onClick={() => step(-1)}
        sx={{ borderRadius: 1.5, py: 0 }}
      >
        <ChevronIcon size={20} sx={{ transform: "rotate(180deg)" }} />
      </IconButton>
      <Box
        ref={scrollRef}
        onScroll={handleScroll}
        sx={{
          height: rowH * VISIBLE,
          width: colWidth,
          overflowY: "scroll",
          scrollSnapType: "y mandatory",
          scrollbarWidth: "none",
          "&::-webkit-scrollbar": { display: "none" },
        }}
      >
        {!cyclic && <Box sx={{ height: rowH * 2 }} />}
        {items.map(({ key, label, i }) => (
          <Box
            key={key}
            component="button"
            type="button"
            data-wheel-item
            onClick={() => onIndex(i)}
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              height: rowH,
              width: "100%",
              border: 0,
              background: "transparent",
              cursor: "pointer",
              scrollSnapAlign: "center",
              fontFamily: "var(--font-body)",
              fontVariantNumeric: "tabular-nums",
              fontSize,
              color: "text.primary",
            }}
          >
            {label}
          </Box>
        ))}
        {!cyclic && <Box sx={{ height: rowH * 2 }} />}
      </Box>
      <IconButton
        size="small"
        aria-label={ariaNext}
        onClick={() => step(1)}
        sx={{ borderRadius: 1.5, py: 0 }}
      >
        <ChevronIcon size={20} />
      </IconButton>
    </Stack>
  );
}

// ─── Calendar grid ───────────────────────────────────────────────────────────

function dayState(
  day: Date,
  month: Date,
  mode: DateTimePickerMode,
  single: Date | null,
  range: DateRange,
) {
  const [rs, re] = range;
  const selected =
    mode === "range"
      ? (rs && isSameDay(day, rs)) || (re && isSameDay(day, re))
      : single && isSameDay(day, single);
  const inRange =
    mode === "range" &&
    rs &&
    re &&
    isAfter(startOfDay(day), startOfDay(rs)) &&
    isBefore(startOfDay(day), startOfDay(re));
  const isStart = mode === "range" && rs && isSameDay(day, rs);
  const isEnd = mode === "range" && re && isSameDay(day, re);
  return {
    selected: !!selected,
    inRange: !!inRange,
    isStart: !!isStart,
    isEnd: !!isEnd,
    dim: !isSameMonth(day, month),
    today: isToday(day),
  };
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function ModernDateTimePicker({
  mode = "datetime",
  value,
  onChange,
  label,
  labelPlacement = "notched",
  id,
  helperText,
  error,
  disabled,
  fullWidth,
  minDateTime,
  maxDateTime,
  minuteStep = 1,
  weekStartsOn = 1,
  numberOfMonths = 2,
  presets,
  rangePresets,
  onRangePreset,
  format,
  size = "medium",
  placeholder,
}: ModernDateTimePickerProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const dfLocale = locale === "vi" ? viLocale : enUS;
  const dispFormat = format ?? defaultFormat(mode);
  // Same rule as MUI TextField: only wire aria-describedby when an id is given.
  // CỐ Ý không đổi: đây là hợp đồng của tầng 1 báo lỗi (D-317/318).
  const helperId = helperText && id ? `${id}-helper-text` : undefined;

  // Đ-7 + #169 (option B): span nhãn là CON của trigger `role="button"`, nên
  // name-from-content mặc định ra chuỗi dính liền ("Pick date & timeHạn nộp").
  // `aria-labelledby` ghép `${labelId} ${valueId}` (hoặc chỉ `valueId` khi
  // không có nhãn) để tên khả truy cập luôn là "nhãn giá trị" theo đúng thứ tự
  // đọc, có khoảng trắng ngăn cách, và khớp với nội dung hiển thị (WCAG 2.5.3).
  // Dùng id RIÊNG (không tái dùng `helperId`'s `id`-gating) để mọi site không
  // truyền `id` vẫn có tên, mà `aria-describedby` không đổi hành vi.
  const autoId = useId();
  const yearInputId = useId();
  const labelId = label ? `${id ?? autoId}-label` : undefined;
  const valueId = `${id ?? autoId}-value`;

  const [val, setVal] = useState<DateTimePickerValue>(
    value ?? (isRange(mode) ? [null, null] : null),
  );
  useEffect(() => {
    if (value !== undefined) setVal(value);
  }, [value]);

  const single = asDate(val);
  const range = asRange(val);

  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const open = Boolean(anchor);
  const snapshot = useRef<DateTimePickerValue>(null);
  const yearInputRef = useRef<HTMLInputElement>(null);
  const focusOnViewChangeRef = useRef(false);
  const activeMonthCellRef = useRef<HTMLButtonElement | null>(null);
  const activeYearCellRef = useRef<HTMLButtonElement | null>(null);
  const activeDayCellRef = useRef<HTMLButtonElement | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const prevArrowRef = useRef<HTMLButtonElement>(null);
  const nextArrowRef = useRef<HTMLButtonElement>(null);
  const lastArrowClickedRef = useRef<"prev" | "next" | null>(null);

  // Month currently shown (left calendar for range).
  const [view, setView] = useState<Date>(startOfMonth(single ?? range[0] ?? new Date()));
  const [calView, setCalView] = useState<"day" | "month" | "year">("day");
  const [yearDraft, setYearDraft] = useState("");
  // Which range endpoint we're setting next.
  const [activeEnd, setActiveEnd] = useState<0 | 1>(0);

  useEffect(() => {
    if (!open || !focusOnViewChangeRef.current) return;
    focusOnViewChangeRef.current = false;
    const focusEnabledOrFallback = (preferred: HTMLElement | null) => {
      if (preferred && !(preferred as HTMLButtonElement).disabled) {
        preferred.focus();
        return;
      }
      const firstCell = bodyRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
      if (firstCell) {
        firstCell.focus();
        return;
      }
      const firstHeader = headerRef.current?.querySelector<HTMLElement>(
        "button:not(:disabled), input:not(:disabled)",
      );
      firstHeader?.focus();
    };
    if (calView === "year") {
      const isCoarse =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches;
      if (isCoarse) {
        focusEnabledOrFallback(activeYearCellRef.current);
      } else {
        const el = yearInputRef.current;
        if (el) {
          el.focus();
          el.select();
        }
      }
    } else if (calView === "month") {
      focusEnabledOrFallback(activeMonthCellRef.current);
    } else {
      focusEnabledOrFallback(activeDayCellRef.current);
    }
  }, [calView, open]);

  const commit = (next: DateTimePickerValue) => {
    setVal(next);
    onChange?.(next);
  };

  const openPop = (e: React.MouseEvent<HTMLElement>) => {
    if (disabled) return;
    snapshot.current = val;
    setView(startOfMonth(single ?? range[0] ?? new Date()));
    setCalView("day");
    setYearDraft("");
    setActiveEnd(0);
    setAnchor(e.currentTarget);
  };
  const closePop = () => setAnchor(null);
  const cancel = () => {
    commit(snapshot.current);
    closePop();
  };

  // ── display text ──
  const displayText = useMemo(() => {
    if (isRange(mode)) {
      const [s, e] = range;
      if (!s && !e) return "";
      const sep = " ~ ";
      return `${s ? fmtDate(s, "dd/MM/yyyy", { locale: dfLocale }) : "…"}${sep}${
        e ? fmtDate(e, "dd/MM/yyyy", { locale: dfLocale }) : "…"
      }`;
    }
    return single ? fmtDate(single, dispFormat, { locale: dfLocale }) : "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [val, mode, dispFormat, locale]);

  const ph =
    placeholder ??
    t(
      mode === "date"
        ? "datetimePicker.placeholderDate"
        : mode === "time"
          ? "datetimePicker.placeholderTime"
          : mode === "range"
            ? "datetimePicker.placeholderRange"
            : "datetimePicker.placeholderDateTime",
    );

  // ── time wheel wiring (12h + AM/PM over a 24h Date) ──
  const timeBase = single ?? new Date();
  const h24 = single ? single.getHours() : timeBase.getHours();
  const minutes = single ? single.getMinutes() : timeBase.getMinutes();
  const h12 = ((h24 + 11) % 12) + 1; // 1..12
  const pm = h24 >= 12 ? 1 : 0;

  const setTime = (nextH24: number, nextMin: number) => {
    const base = single
      ? new Date(single)
      : (() => {
          const d = new Date();
          d.setSeconds(0, 0);
          return d;
        })();
    base.setHours(nextH24, nextMin, 0, 0);
    commit(base);
  };

  const pickDay = (day: Date) => {
    if (isRange(mode)) {
      const [rs, re] = range;
      if (activeEnd === 0 || (rs && isBefore(startOfDay(day), startOfDay(rs)))) {
        const nextEnd = re && isAfter(startOfDay(day), startOfDay(re)) ? null : re;
        commit([startOfDay(day), nextEnd]);
        setActiveEnd(1);
      } else {
        commit([rs, startOfDay(day)]);
        setActiveEnd(0);
      }
      return;
    }
    const base = single ? new Date(single) : new Date();
    if (!single) {
      base.setHours(mode === "date" ? 0 : h24, mode === "date" ? 0 : minutes, 0, 0);
    }
    base.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
    commit(base);
  };

  const applyPreset = (p: DateTimePreset) => {
    const d = p.get();
    commit(d);
    setView(startOfMonth(d));
    setCalView("day");
    setYearDraft("");
  };

  const MIN_YEAR = 1900;
  const MAX_YEAR = 2100;
  const clampYear = (y: number) => Math.max(MIN_YEAR, Math.min(MAX_YEAR, y));

  const yearDisabled = (y: number) => {
    if (y < MIN_YEAR || y > MAX_YEAR) return true;
    if (minDateTime && y < minDateTime.getFullYear()) return true;
    if (maxDateTime && y > maxDateTime.getFullYear()) return true;
    return false;
  };

  const monthDisabled = (y: number, m: number) => {
    if (y < MIN_YEAR || y > MAX_YEAR) return true;
    if (minDateTime && isBefore(endOfMonth(new Date(y, m, 1)), startOfDay(minDateTime)))
      return true;
    if (maxDateTime && isAfter(startOfMonth(new Date(y, m, 1)), startOfDay(maxDateTime)))
      return true;
    return false;
  };

  const handleYearInput = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 4);
    setYearDraft(digits);
    if (digits.length === 4) {
      const y = Number(digits);
      if (y >= MIN_YEAR && y <= MAX_YEAR && !yearDisabled(y)) {
        focusOnViewChangeRef.current = true;
        setView(new Date(y, view.getMonth(), 1));
        setCalView("month");
        setYearDraft("");
      }
    }
  };

  const dayDisabled = (day: Date) => {
    if (minDateTime && isBefore(startOfDay(day), startOfDay(minDateTime))) return true;
    if (maxDateTime && isAfter(startOfDay(day), startOfDay(maxDateTime))) return true;
    return false;
  };

  const hasRangePresets = mode === "date" && Boolean(rangePresets && rangePresets.length > 0);
  const presetList = presets === false ? [] : (presets ?? DEFAULT_PRESETS);
  const showPresets =
    hasRangePresets || (presetList.length > 0 && mode !== "range" && mode !== "time");

  // ── styles ──
  const dow = useMemo(() => {
    const base = startOfWeek(new Date(), { weekStartsOn });
    return Array.from({ length: 7 }, (_, i) =>
      fmtDate(addDays(base, i), "EEEEEE", { locale: dfLocale }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStartsOn, locale]);

  const monthDays = (m: Date) => {
    const start = startOfWeek(startOfMonth(m), { weekStartsOn });
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  };

  const cellSx = 34;
  const bodyHeight = 240;
  const bodyWidth = cellSx * 7 + 32;

  const calendarBody = (
    content: React.ReactNode,
    wide = false,
    ref?: React.Ref<HTMLDivElement>,
  ) => (
    <Box
      ref={ref}
      sx={{
        width: wide ? bodyWidth * 2 + 1 : bodyWidth,
        height: bodyHeight,
        px: 2,
        pb: 1.5,
        boxSizing: "border-box",
        position: "relative",
      }}
    >
      {content}
    </Box>
  );

  const monthLabelFor = (m: Date) =>
    t("datetimePicker.monthLabel", {
      n: m.getMonth() + 1,
      name: fmtDate(m, "LLL", { locale: dfLocale }),
    });

  const decadeStart = Math.floor(view.getFullYear() / 20) * 20;
  const decadeEnd = decadeStart + 19;

  const renderMonthGrid = () => {
    const y = view.getFullYear();
    const currentMonth = view.getMonth();
    return (
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gridTemplateRows: "repeat(4, 1fr)",
          gap: 0.75,
          width: "100%",
          height: "100%",
        }}
      >
        {Array.from({ length: 12 }, (_, m) => {
          const d = new Date(y, m, 1);
          const dis = monthDisabled(y, m);
          const isSelected =
            !dis &&
            (mode === "range"
              ? (range[0] && range[0].getFullYear() === y && range[0].getMonth() === m) ||
                (range[1] && range[1].getFullYear() === y && range[1].getMonth() === m)
              : single && single.getFullYear() === y && single.getMonth() === m);
          const isCurrentView = !dis && currentMonth === m;
          return (
            <Box
              key={m}
              ref={currentMonth === m ? activeMonthCellRef : undefined}
              component="button"
              type="button"
              disabled={dis}
              onClick={() => {
                focusOnViewChangeRef.current = true;
                setView(d);
                setCalView("day");
              }}
              sx={(th: Theme) => ({
                border: 0,
                cursor: dis ? "not-allowed" : "pointer",
                display: "grid",
                placeItems: "center",
                fontSize: "var(--lh-text-sm)",
                fontWeight: isSelected || isCurrentView ? 700 : 600,
                fontFamily: "var(--font-body)",
                borderRadius: "var(--lh-radius-sm)",
                color: isSelected
                  ? th.palette.primary.contrastText
                  : dis
                    ? "text.disabled"
                    : isCurrentView
                      ? "primary.main"
                      : "text.primary",
                opacity: dis ? 0.4 : 1,
                background: isSelected
                  ? th.palette.primary.main
                  : isCurrentView
                    ? alpha(th.palette.primary.main, 0.14)
                    : "transparent",
                "&:hover": {
                  background: isSelected
                    ? th.palette.primary.main
                    : dis
                      ? "transparent"
                      : th.palette.action.hover,
                },
              })}
            >
              {monthLabelFor(d)}
            </Box>
          );
        })}
      </Box>
    );
  };

  const renderYearGrid = () => {
    const currentYear = view.getFullYear();
    const thisYear = new Date().getFullYear();
    return (
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gridTemplateRows: "repeat(5, 1fr)",
          gap: 0.75,
          width: "100%",
          height: "100%",
        }}
      >
        {Array.from({ length: 20 }, (_, i) => {
          const y = decadeStart + i;
          const dis = yearDisabled(y);
          const isSelected =
            !dis &&
            (mode === "range"
              ? (range[0] && range[0].getFullYear() === y) ||
                (range[1] && range[1].getFullYear() === y)
              : single && single.getFullYear() === y);
          const isCurrentView = !dis && currentYear === y;
          const isThisYear = thisYear === y;
          return (
            <Box
              key={y}
              ref={currentYear === y ? activeYearCellRef : undefined}
              component="button"
              type="button"
              disabled={dis}
              onClick={() => {
                focusOnViewChangeRef.current = true;
                setView(new Date(y, view.getMonth(), 1));
                setCalView("month");
                setYearDraft("");
              }}
              sx={(th: Theme) => ({
                border: 0,
                cursor: dis ? "not-allowed" : "pointer",
                display: "grid",
                placeItems: "center",
                fontSize: "var(--lh-text-sm)",
                fontWeight: isSelected || isCurrentView ? 700 : 600,
                fontVariantNumeric: "tabular-nums",
                fontFamily: "var(--font-body)",
                borderRadius: "var(--lh-radius-sm)",
                color: isSelected
                  ? th.palette.primary.contrastText
                  : dis
                    ? "text.disabled"
                    : isCurrentView
                      ? "primary.main"
                      : "text.primary",
                opacity: dis ? 0.4 : 1,
                background: isSelected
                  ? th.palette.primary.main
                  : isCurrentView
                    ? alpha(th.palette.primary.main, 0.14)
                    : "transparent",
                boxShadow:
                  isThisYear && !isSelected
                    ? `inset 0 0 0 1.5px ${th.palette.primary.main}`
                    : "none",
                "&:hover": {
                  background: isSelected
                    ? th.palette.primary.main
                    : dis
                      ? "transparent"
                      : th.palette.action.hover,
                },
              })}
            >
              {y}
            </Box>
          );
        })}
      </Box>
    );
  };

  const renderMonth = (m: Date) => {
    const isPrimaryMonth = isSameMonth(m, view);
    const selectedInView =
      mode === "range"
        ? range[0] && isSameMonth(range[0], m)
          ? range[0]
          : null
        : single && isSameMonth(single, m)
          ? single
          : null;
    return (
      <Box sx={{ position: "relative" }}>
        <Box sx={{ display: "grid", gridTemplateColumns: `repeat(7, ${cellSx}px)` }}>
          {dow.map((d, i) => (
            <Typography
              key={i}
              sx={{
                textAlign: "center",
                fontSize: "var(--lh-text-2xs)",
                fontWeight: 700,
                color: "text.secondary",
                pb: 0.75,
              }}
            >
              {d}
            </Typography>
          ))}
        </Box>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: `repeat(7, ${cellSx}px)`,
            gridAutoRows: `${cellSx}px`,
          }}
        >
          {monthDays(m).map((day) => {
            const s = dayState(day, m, mode, single, range);
            const dis = dayDisabled(day);
            const isFocusDay =
              isPrimaryMonth &&
              (selectedInView
                ? isSameDay(day, selectedInView)
                : day.getDate() === 1 && isSameMonth(day, m));
            return (
              <Box
                key={day.toISOString()}
                ref={isFocusDay ? activeDayCellRef : undefined}
                component="button"
                type="button"
                disabled={dis}
                onClick={() => pickDay(day)}
                sx={(th: Theme) => ({
                  border: 0,
                  cursor: dis ? "not-allowed" : "pointer",
                  display: "grid",
                  placeItems: "center",
                  fontSize: "var(--lh-text-sm)",
                  fontWeight: s.dim ? 500 : 600,
                  fontVariantNumeric: "tabular-nums",
                  fontFamily: "var(--font-body)",
                  color: s.selected
                    ? th.palette.primary.contrastText
                    : dis
                      ? "text.disabled"
                      : s.dim
                        ? "text.secondary"
                        : s.today
                          ? "primary.main"
                          : "text.primary",
                  opacity: dis ? 0.4 : 1,
                  background: s.selected
                    ? th.palette.primary.main
                    : s.inRange
                      ? alpha(th.palette.primary.main, 0.16)
                      : "transparent",
                  boxShadow:
                    s.today && !s.selected
                      ? `inset 0 0 0 1.5px ${th.palette.primary.main}`
                      : "none",
                  borderRadius: s.inRange
                    ? 0
                    : s.isStart
                      ? "8px 0 0 8px"
                      : s.isEnd
                        ? "0 8px 8px 0"
                        : "8px",
                  "&:hover": {
                    background: s.selected
                      ? th.palette.primary.main
                      : dis
                        ? "transparent"
                        : th.palette.action.hover,
                  },
                })}
              >
                {day.getDate()}
              </Box>
            );
          })}
        </Box>
      </Box>
    );
  };

  // ── time block (12h + AM/PM, ▲▼) ──
  const rowH = mode === "time" ? 44 : 34;
  const fs = mode === "time" ? 20 : 16;
  const wcol = mode === "time" ? 60 : 48;
  const apcol = mode === "time" ? 54 : 46;
  const hourLabels = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
  const minLabels = Array.from({ length: Math.ceil(60 / minuteStep) }, (_, i) =>
    String(i * minuteStep).padStart(2, "0"),
  );

  const timeBlock = (standalone: boolean) => (
    <Box sx={{ px: 1.75, py: 1, display: "flex", flexDirection: "column", position: "relative" }}>
      {standalone ? (
        <Typography
          sx={{ textAlign: "center", fontWeight: 800, fontSize: "var(--lh-text-md)", mb: 1 }}
        >
          {t("datetimePicker.selectTime")}
        </Typography>
      ) : (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: `${wcol}px 14px ${wcol}px 10px ${apcol}px`,
            alignItems: "end",
            mb: 0.25,
          }}
        >
          <Head>{t("datetimePicker.hour")}</Head>
          <span />
          <Head>{t("datetimePicker.minute")}</Head>
          <span />
          <span />
        </Box>
      )}
      <Box
        sx={{
          position: "relative",
          display: "grid",
          gridTemplateColumns: `${wcol}px 14px ${wcol}px 10px ${apcol}px`,
          alignItems: "stretch",
          justifyContent: "center",
        }}
      >
        <TimeWheel
          labels={hourLabels}
          index={h12 - 1}
          onIndex={(i) => setTime(((i + 1) % 12) + pm * 12, minutes)}
          rowH={rowH}
          fontSize={fs}
          colWidth={wcol}
          ariaPrev={t("datetimePicker.hour")}
          ariaNext={t("datetimePicker.hour")}
          cyclic
        />
        <Typography
          sx={{
            alignSelf: "center",
            fontWeight: 800,
            fontSize: fs,
            color: "text.secondary",
            textAlign: "center",
            zIndex: 1,
          }}
        >
          :
        </Typography>
        <TimeWheel
          labels={minLabels}
          index={Math.round(minutes / minuteStep)}
          onIndex={(i) => setTime(h24, (i * minuteStep) % 60)}
          rowH={rowH}
          fontSize={fs}
          colWidth={wcol}
          ariaPrev={t("datetimePicker.minute")}
          ariaNext={t("datetimePicker.minute")}
          cyclic
        />
        <span />
        <TimeWheel
          labels={["AM", "PM"]}
          index={pm}
          onIndex={(i) => setTime((h24 % 12) + i * 12, minutes)}
          rowH={rowH}
          fontSize={fs}
          colWidth={apcol}
          ariaPrev="AM/PM"
          ariaNext="AM/PM"
        />
        {/* centered selection box */}
        <Box
          aria-hidden
          sx={(th) => ({
            position: "absolute",
            left: 6,
            right: 6,
            top: 22 + rowH * 2,
            height: rowH,
            border: `1.5px solid ${th.palette.divider}`,
            borderRadius: 2.5,
            background: th.palette.action.hover,
            pointerEvents: "none",
            zIndex: 0,
          })}
        />
      </Box>
    </Box>
  );

  // ── footer ──
  const footer = (kind: "default" | "time") => (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        alignItems: "center",
        px: 1.75,
        py: 1.25,
        borderTop: 1,
        borderColor: "divider",
        bgcolor: "background.default",
      }}
    >
      <Typography
        sx={{
          flex: 1,
          fontSize: "var(--lh-text-xs)",
          color: "text.secondary",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {displayText ? (
          <>
            {t("datetimePicker.selected")}:{" "}
            <b style={{ color: "var(--mui-palette-text-primary)" }}>{displayText}</b>
          </>
        ) : (
          t("datetimePicker.none")
        )}
      </Typography>
      {kind === "time" ? (
        <>
          <Button color="inherit" size="small" onClick={cancel} sx={{ color: "text.secondary" }}>
            {t("datetimePicker.cancel")}
          </Button>
          <Button variant="contained" size="small" onClick={closePop}>
            {t("datetimePicker.save")}
          </Button>
        </>
      ) : (
        <>
          <Button
            size="small"
            onClick={() => commit(isRange(mode) ? [null, null] : null)}
            sx={{ color: "text.secondary", "&:hover": { color: "secondary.main" } }}
          >
            {t("datetimePicker.clear")}
          </Button>
          {mode !== "range" && (
            <Button
              size="small"
              onClick={() => {
                setView(startOfMonth(new Date()));
                setCalView("day");
                setYearDraft("");
              }}
              sx={{ color: "text.secondary" }}
            >
              {t("datetimePicker.today")}
            </Button>
          )}
          <Button variant="contained" size="small" onClick={closePop}>
            {t("datetimePicker.done")}
          </Button>
        </>
      )}
    </Stack>
  );

  const stepPrev = () => {
    lastArrowClickedRef.current = "prev";
    if (calView === "day") setView(addMonths(view, -1));
    else if (calView === "month")
      setView(new Date(clampYear(view.getFullYear() - 1), view.getMonth(), 1));
    else {
      const nextYear = clampYear(view.getFullYear() - 20);
      setView(new Date(nextYear, view.getMonth(), 1));
      setYearDraft(String(nextYear));
    }
  };

  const stepNext = () => {
    lastArrowClickedRef.current = "next";
    if (calView === "day") setView(addMonths(view, 1));
    else if (calView === "month")
      setView(new Date(clampYear(view.getFullYear() + 1), view.getMonth(), 1));
    else {
      const nextYear = clampYear(view.getFullYear() + 20);
      setView(new Date(nextYear, view.getMonth(), 1));
      setYearDraft(String(nextYear));
    }
  };

  const minBoundYear = minDateTime ? Math.max(MIN_YEAR, minDateTime.getFullYear()) : MIN_YEAR;
  const maxBoundYear = maxDateTime ? Math.min(MAX_YEAR, maxDateTime.getFullYear()) : MAX_YEAR;
  const prevDisabled =
    calView === "month"
      ? yearDisabled(view.getFullYear() - 1)
      : calView === "year"
        ? decadeStart - 1 < minBoundYear
        : false;
  const nextDisabled =
    calView === "month"
      ? yearDisabled(view.getFullYear() + 1)
      : calView === "year"
        ? decadeStart + 20 > maxBoundYear
        : false;

  useEffect(() => {
    if (!open || !lastArrowClickedRef.current) return;
    const which = lastArrowClickedRef.current;
    lastArrowClickedRef.current = null;
    if (which === "prev" && prevDisabled && !nextDisabled) {
      nextArrowRef.current?.focus();
    } else if (which === "next" && nextDisabled && !prevDisabled) {
      prevArrowRef.current?.focus();
    }
  }, [prevDisabled, nextDisabled, open, view]);

  const prevAriaLabel =
    calView === "day"
      ? t("datetimePicker.prevMonth")
      : calView === "month"
        ? t("datetimePicker.prevYear")
        : t("datetimePicker.prevYears");

  const nextAriaLabel =
    calView === "day"
      ? t("datetimePicker.nextMonth")
      : calView === "month"
        ? t("datetimePicker.nextYear")
        : t("datetimePicker.nextYears");

  const nav = (
    <Stack direction="row" sx={{ alignItems: "center", gap: 0.25 }}>
      <IconButton
        ref={prevArrowRef}
        size="small"
        aria-label={prevAriaLabel}
        disabled={prevDisabled}
        onClick={stepPrev}
      >
        <ChevronIcon size={20} sx={{ transform: "rotate(90deg)" }} />
      </IconButton>
      <IconButton
        ref={nextArrowRef}
        size="small"
        aria-label={nextAriaLabel}
        disabled={nextDisabled}
        onClick={stepNext}
      >
        <ChevronIcon size={20} sx={{ transform: "rotate(-90deg)" }} />
      </IconButton>
    </Stack>
  );

  const headerLeft =
    calView === "year" ? (
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, height: 32 }}>
        <ModernTextField
          id={yearInputId}
          inputRef={yearInputRef}
          size="small"
          value={yearDraft}
          onChange={(e) => handleYearInput(e.target.value)}
          placeholder={t("datetimePicker.yearInput")}
          aria-label={t("datetimePicker.yearInput")}
          slotProps={{ htmlInput: { inputMode: "numeric", maxLength: 4 } }}
          sx={{
            width: 72,
            "& .MuiInputBase-root": { height: 32, minHeight: 32 },
            "& .MuiInputBase-input": {
              py: 0,
              px: 1,
              fontSize: "var(--lh-text-sm)",
              fontVariantNumeric: "tabular-nums",
              textAlign: "center",
            },
          }}
        />
        <Typography
          sx={{
            fontSize: "var(--lh-text-xs)",
            fontWeight: 700,
            color: "text.secondary",
            fontVariantNumeric: "tabular-nums",
            whiteSpace: "nowrap",
          }}
        >
          {decadeStart} – {decadeEnd}
        </Typography>
      </Stack>
    ) : (
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.25, height: 32 }}>
        {calView === "day" && (
          <ModernButton
            buttonVariant="ghost"
            size="small"
            onClick={() => {
              focusOnViewChangeRef.current = true;
              setCalView("month");
            }}
            endIcon={<ChevronIcon size={16} />}
            sx={{ height: 32, fontWeight: 800, fontSize: "var(--lh-text-md)", px: 1, minWidth: 0 }}
          >
            {monthLabelFor(view)}
          </ModernButton>
        )}
        <ModernButton
          buttonVariant="ghost"
          size="small"
          onClick={() => {
            focusOnViewChangeRef.current = true;
            setYearDraft(String(view.getFullYear()));
            setCalView("year");
          }}
          endIcon={<ChevronIcon size={16} />}
          sx={(th: Theme) => ({
            height: 32,
            fontWeight: 800,
            fontSize: "var(--lh-text-md)",
            px: 1,
            minWidth: 0,
            ...(calView === "month"
              ? {
                  bgcolor: alpha(th.palette.primary.main, 0.12),
                  color: "primary.main",
                }
              : null),
          })}
        >
          {String(view.getFullYear())}
        </ModernButton>
      </Stack>
    );

  const monthTitle = (m: Date) => (
    <Typography
      sx={{ fontWeight: 800, fontSize: "var(--lh-text-md)", textAlign: "center", flex: 1 }}
    >
      {fmtDate(m, "LLLL yyyy", { locale: dfLocale })}
    </Typography>
  );

  const above = labelPlacement === "above" && !!label;

  return (
    <Box sx={{ width: fullWidth ? "100%" : "auto" }}>
      {above ? (
        <Typography
          component="span"
          id={labelId}
          variant="subtitle2"
          sx={{ display: "block", mb: 0.75, color: error ? "error.main" : "text.primary" }}
        >
          {label}
        </Typography>
      ) : null}
      {/* Trigger */}
      <Box
        onClick={openPop}
        id={id}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-labelledby={labelId ? `${labelId} ${valueId}` : valueId}
        aria-invalid={error || undefined}
        aria-describedby={helperId}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !disabled) {
            e.preventDefault();
            openPop(e as unknown as React.MouseEvent<HTMLElement>);
          }
        }}
        sx={(th) => ({
          position: "relative",
          width: "100%",
          minHeight: size === "small" ? 40 : 48,
          display: "flex",
          alignItems: "center",
          gap: 1.25,
          px: 1.75,
          background: disabled ? th.palette.action.disabledBackground : th.palette.background.paper,
          border: `1.5px solid ${error ? th.palette.error.main : open ? th.palette.primary.main : th.palette.divider}`,
          borderRadius: "var(--lh-radius-xs)",
          cursor: disabled ? "default" : "pointer",
          boxShadow: open ? `0 0 0 3px ${alpha(th.palette.primary.main, 0.12)}` : "none",
          transition: "border-color .12s, box-shadow .12s",
          "&:hover": disabled
            ? {}
            : { borderColor: open ? th.palette.primary.main : th.palette.text.disabled },
        })}
      >
        {label && !above && (
          <>
            <Typography
              component="span"
              id={labelId}
              sx={(th) => ({
                position: "absolute",
                top: 0,
                left: 10,
                transform: "translateY(-50%)",
                px: 0.75,
                background: th.palette.background.paper,
                fontSize: "var(--lh-text-xs)",
                fontWeight: 700,
                color: error ? "error.main" : open ? "primary.main" : "text.secondary",
                pointerEvents: "none",
              })}
            >
              {label}
            </Typography>{" "}
          </>
        )}
        <Box
          id={valueId}
          sx={{
            flex: 1,
            // small: py 1 + 15px line + 1.5px borders measured 44px, over the 40px minHeight
            // that `size="small"` promises — 4px lands the trigger on 40.
            py: size === "small" ? "4px" : 1,
            fontSize: "var(--lh-text-base)",
            fontFamily: "var(--font-body)",
            fontVariantNumeric: "tabular-nums",
            color: displayText ? "text.primary" : "text.secondary",
          }}
        >
          {displayText || ph}
        </Box>
        {mode === "time" ? (
          <ClockIcon size={20} sx={{ color: open ? "primary.main" : "text.secondary" }} />
        ) : (
          <CalendarIcon size={20} sx={{ color: open ? "primary.main" : "text.secondary" }} />
        )}
      </Box>
      {helperText && (
        <Typography
          id={helperId}
          sx={{
            mt: 0.5,
            ml: 0.5,
            fontSize: "var(--lh-text-xs)",
            color: error ? "error.main" : "text.secondary",
          }}
        >
          {helperText}
        </Typography>
      )}

      <Popover
        open={open}
        anchorEl={anchor}
        onClose={closePop}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              borderRadius: "var(--lh-radius-md)",
              border: 1,
              borderColor: "divider",
              overflow: "hidden",
              backgroundImage: "none",
            },
          },
        }}
      >
        {mode === "time" ? (
          <Box sx={{ minWidth: 220 }}>
            {timeBlock(true)}
            {footer("time")}
          </Box>
        ) : mode === "range" ? (
          <Box>
            {/* start ~ end fields */}
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, px: 2, pt: 1.5 }}>
              {[0, 1].map((i) => {
                const d = range[i as 0 | 1];
                const activeF = activeEnd === i;
                return (
                  <Box
                    key={i}
                    component="button"
                    type="button"
                    onClick={() => setActiveEnd(i as 0 | 1)}
                    sx={(th) => ({
                      flex: 1,
                      py: 1,
                      px: 1.25,
                      fontSize: "var(--lh-text-sm)",
                      fontWeight: d ? 700 : 600,
                      fontVariantNumeric: "tabular-nums",
                      textAlign: "center",
                      cursor: "pointer",
                      color: d ? "text.primary" : "text.disabled",
                      background: th.palette.background.paper,
                      border: `1.5px solid ${activeF ? th.palette.primary.main : th.palette.divider}`,
                      borderRadius: "var(--lh-radius-xs)",
                      boxShadow: activeF
                        ? `0 0 0 3px ${alpha(th.palette.primary.main, 0.12)}`
                        : "none",
                    })}
                  >
                    {d
                      ? fmtDate(d, "dd/MM/yyyy", { locale: dfLocale })
                      : t(i === 0 ? "datetimePicker.start" : "datetimePicker.end")}
                  </Box>
                );
              })}
            </Stack>
            {/* dual nav */}
            <Stack
              ref={headerRef}
              direction="row"
              sx={{
                alignItems: "center",
                gap: 0.5,
                px: 2,
                pt: 1.5,
                pb: 0.5,
                height: 50,
                boxSizing: "border-box",
              }}
            >
              {calView === "day" && (
                <IconButton
                  size="small"
                  aria-label={t("datetimePicker.prevYear")}
                  onClick={() => setView(addMonths(view, -12))}
                >
                  <ChevronDoubleIcon size={20} sx={{ transform: "rotate(90deg)" }} />
                </IconButton>
              )}
              <IconButton
                ref={prevArrowRef}
                size="small"
                aria-label={prevAriaLabel}
                disabled={prevDisabled}
                onClick={stepPrev}
              >
                <ChevronIcon size={20} sx={{ transform: "rotate(90deg)" }} />
              </IconButton>
              <Box
                sx={{
                  flex: 1,
                  display: "flex",
                  justifyContent: calView === "year" ? "flex-start" : "center",
                }}
              >
                {headerLeft}
              </Box>
              {calView === "day" && numberOfMonths === 2 && monthTitle(addMonths(view, 1))}
              <IconButton
                ref={nextArrowRef}
                size="small"
                aria-label={nextAriaLabel}
                disabled={nextDisabled}
                onClick={stepNext}
              >
                <ChevronIcon size={20} sx={{ transform: "rotate(-90deg)" }} />
              </IconButton>
              {calView === "day" && (
                <IconButton
                  size="small"
                  aria-label={t("datetimePicker.nextYear")}
                  onClick={() => setView(addMonths(view, 12))}
                >
                  <ChevronDoubleIcon size={20} sx={{ transform: "rotate(-90deg)" }} />
                </IconButton>
              )}
            </Stack>
            {calView === "day" ? (
              <Stack direction="row" divider={<Divider orientation="vertical" flexItem />}>
                {calendarBody(renderMonth(view), false, bodyRef)}
                {numberOfMonths === 2 && calendarBody(renderMonth(addMonths(view, 1)))}
              </Stack>
            ) : calView === "month" ? (
              <Box sx={{ display: "flex", justifyContent: "center" }}>
                {calendarBody(renderMonthGrid(), numberOfMonths === 2, bodyRef)}
              </Box>
            ) : (
              <Box sx={{ display: "flex", justifyContent: "center" }}>
                {calendarBody(renderYearGrid(), numberOfMonths === 2, bodyRef)}
              </Box>
            )}
            {footer("default")}
          </Box>
        ) : (
          <Box>
            <Stack direction="row" sx={{ alignItems: "stretch" }}>
              {showPresets && (
                <Stack
                  sx={{
                    width: 150,
                    py: 1.25,
                    px: 1,
                    borderRight: 1,
                    borderColor: "divider",
                    bgcolor: "background.default",
                    gap: 0.25,
                  }}
                >
                  <Typography
                    sx={{
                      fontFamily: "var(--font-mono)",
                      fontSize: 9,
                      letterSpacing: ".1em",
                      textTransform: "uppercase",
                      color: "text.disabled",
                      px: 1.25,
                      pb: 0.75,
                    }}
                  >
                    {t("datetimePicker.quickPick")}
                  </Typography>
                  {hasRangePresets
                    ? rangePresets!.map((rp) => {
                        const fullKey = rp.labelKey.startsWith("datetimePicker.")
                          ? rp.labelKey
                          : rp.labelKey.startsWith("rangePreset.")
                            ? `datetimePicker.${rp.labelKey}`
                            : `datetimePicker.rangePreset.${rp.labelKey}`;
                        const translated = t(fullKey, undefined);
                        const label = translated !== fullKey ? translated : rp.labelKey;
                        return (
                          <Button
                            key={rp.labelKey}
                            onClick={(e) => {
                              e.stopPropagation();
                              const r = rp.getRange();
                              onRangePreset?.(r, rp);
                              closePop();
                            }}
                            sx={{
                              justifyContent: "flex-start",
                              textTransform: "none",
                              fontSize: "var(--lh-text-sm)",
                              fontWeight: 600,
                              color: "text.secondary",
                              px: 1.25,
                              py: 1,
                              "&:hover": { color: "text.primary", bgcolor: "action.hover" },
                            }}
                          >
                            {label}
                          </Button>
                        );
                      })
                    : presetList
                        .filter(
                          (p) =>
                            mode !== "date" ||
                            !["now", "todayEnd", "tomorrow9"].includes(p.labelKey),
                        )
                        .map((p) => (
                          <Button
                            key={p.labelKey}
                            onClick={() => applyPreset(p)}
                            sx={{
                              justifyContent: "flex-start",
                              textTransform: "none",
                              fontSize: "var(--lh-text-sm)",
                              fontWeight: 600,
                              color: "text.secondary",
                              px: 1.25,
                              py: 1,
                              "&:hover": { color: "text.primary", bgcolor: "action.hover" },
                            }}
                          >
                            {t(`datetimePicker.${p.labelKey}`, undefined) || p.labelKey}
                          </Button>
                        ))}
                </Stack>
              )}
              <Box>
                <Stack
                  ref={headerRef}
                  direction="row"
                  sx={{
                    alignItems: "center",
                    justifyContent: "space-between",
                    px: 2,
                    pt: 1.75,
                    pb: 1,
                    height: 54,
                    boxSizing: "border-box",
                    gap: 1,
                  }}
                >
                  {headerLeft}
                  {nav}
                </Stack>
                {calendarBody(
                  calView === "day"
                    ? renderMonth(view)
                    : calView === "month"
                      ? renderMonthGrid()
                      : renderYearGrid(),
                  false,
                  bodyRef,
                )}
              </Box>
              {mode === "datetime" && <Divider orientation="vertical" flexItem />}
              {mode === "datetime" && timeBlock(false)}
            </Stack>
            {footer("default")}
          </Box>
        )}
      </Popover>
    </Box>
  );
}

function Head({ children }: { children: React.ReactNode }) {
  return (
    <Typography
      sx={{
        textAlign: "center",
        fontFamily: "var(--font-mono)",
        fontSize: 9,
        letterSpacing: ".08em",
        textTransform: "uppercase",
        color: "text.disabled",
      }}
    >
      {children}
    </Typography>
  );
}
