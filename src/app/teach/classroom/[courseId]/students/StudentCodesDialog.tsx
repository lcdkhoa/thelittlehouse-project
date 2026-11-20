"use client";

import {
  Box,
  CircularProgress,
  FormControl,
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { usePathname, useSearchParams } from "next/navigation";
import { useRouter } from "nextjs-toploader/app";
import { useCallback, useEffect, useMemo, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip, { type ChipTone } from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import ModernTabs from "@/components/ModernTabs";
import ModernTextField from "@/components/ModernTextField";
import { CheckIcon, ClipboardCheckIcon, SparkleIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiFetch } from "@/lib/api-fetch";
import {
  planAuto,
  planPaste,
  type CodeContext,
  type PasteRow,
  type PasteStatus,
  type PatternError,
} from "@/lib/student-code";

type Tab = "generate" | "paste";

const statusTone: Record<PasteStatus, ChipTone> = {
  new: "success",
  change: "warning",
  same: "neutral",
  notInClass: "info",
  badFormat: "error",
  badCode: "error",
  duplicateStudent: "error",
  duplicateCode: "error",
  reserved: "error",
  takenByOther: "error",
};

export default function StudentCodesDialog({
  classId,
  classTitle,
}: {
  classId: string;
  classTitle: string;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const codes = searchParams.get("codes");
  const open = codes === "auto" || codes === "paste";
  const [tab, setTab] = useState<Tab>(codes === "paste" ? "paste" : "generate");
  const [ctx, setCtx] = useState<CodeContext | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pattern, setPattern] = useState(() => `${classTitle.replace(/\s+/g, "") || "HS"}-##`);
  const [start, setStart] = useState("1");
  const [order, setOrder] = useState<"name" | "joined">("name");
  const [scope, setScope] = useState<"blank" | "all">("blank");
  const [pasteText, setPasteText] = useState("");

  useEffect(() => {
    if (codes === "auto") setTab("generate");
    else if (codes === "paste") setTab("paste");
  }, [codes]);

  const loadContext = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await apiFetch(`/api/classes/${classId}/student-codes`);
      const body = (await res.json().catch(() => null)) as { data?: CodeContext } | null;
      if (res.ok && body?.data) setCtx(body.data);
      else setLoadError(true);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [classId]);

  useEffect(() => {
    if (!open) return;
    setConflict(false);
    void loadContext();
  }, [open, loadContext]);

  const startValue = start.trim() === "" ? Number.NaN : Number(start);
  const plan = useMemo(() => {
    if (!ctx) return null;
    return planAuto(ctx, { pattern, start: startValue, order, scope });
  }, [ctx, pattern, startValue, order, scope]);

  const pasteResult = useMemo(() => {
    if (!ctx) return null;
    return planPaste(ctx, pasteText);
  }, [ctx, pasteText]);

  const close = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("codes");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }, [pathname, router, searchParams]);

  const save = useCallback(
    async (
      assignments: { userId: string; code: string | null }[],
      kind: "generated" | "assigned",
    ) => {
      if (saving) return;
      setSaving(true);
      try {
        const res = await apiFetch(`/api/classes/${classId}/student-codes`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ assignments }),
        });
        const body = (await res.json().catch(() => null)) as {
          data?: { saved?: number };
          error?: string;
          details?: unknown;
        } | null;
        if (res.status === 409) {
          setConflict(true);
          await loadContext();
          return;
        }
        if (res.ok) {
          snackbar.success(
            t(`teach.class.codes.${kind}`, { n: body?.data?.saved ?? assignments.length }),
          );
          close();
          router.refresh();
          return;
        }
        const errorKey = typeof body?.error === "string" ? body.error : null;
        const translated = errorKey ? t(errorKey) : null;
        snackbar.error(
          translated && translated !== errorKey
            ? translated
            : t("teach.class.codes.errors.saveFailed"),
        );
      } catch {
        snackbar.error(t("errors.network"));
      } finally {
        setSaving(false);
      }
    },
    [classId, close, loadContext, router, saving, snackbar, t],
  );

  const handleGenerate = useCallback(() => {
    if (!plan) return;
    if (!plan.ok) {
      const id = plan.error === "startInvalid" ? "student-code-start" : "student-code-pattern";
      document.getElementById(id)?.focus();
      return;
    }
    if (plan.rows.length === 0) {
      snackbar.info(t("teach.class.codes.nothingToDo"));
      return;
    }
    void save(
      plan.rows.map((row) => ({ userId: row.userId, code: row.newCode })),
      "generated",
    );
  }, [plan, save, snackbar, t]);

  const handleAssign = useCallback(() => {
    if (!pasteResult || !pasteResult.ok) {
      document.getElementById("student-code-paste")?.focus();
      return;
    }
    const assignments = pasteResult.rows
      .filter(
        (row): row is PasteRow & { userId: string } =>
          (row.status === "new" || row.status === "change") && typeof row.userId === "string",
      )
      .map((row) => ({ userId: row.userId, code: row.code }));
    if (assignments.length === 0) {
      document.getElementById("student-code-paste")?.focus();
      return;
    }
    void save(assignments, "assigned");
  }, [pasteResult, save]);

  const planError = plan && !plan.ok ? plan.error : null;
  const patternError: PatternError | "overflow" | null =
    planError && planError !== "startInvalid" ? planError : null;
  const startError = planError === "startInvalid" ? planError : null;
  let patternHelper: string | undefined;
  if (patternError) {
    patternHelper = t(
      `teach.class.codes.errors.${patternError}`,
      plan && !plan.ok && plan.max != null ? { max: plan.max } : undefined,
    );
  } else if (plan?.ok && plan.rows.length > 0) {
    const first = plan.rows[0];
    if (first) {
      const parts = [t("teach.class.codes.firstCode", { code: first.newCode })];
      if (plan.skippedReserved.length > 0) {
        parts.push(t("teach.class.codes.skipped", { codes: plan.skippedReserved.join(", ") }));
      }
      patternHelper = parts.join(" ");
    }
  }

  const renumberCount = plan?.ok
    ? plan.rows.filter((row) => row.oldCode !== row.newCode).length
    : 0;
  const showRenumber = scope === "all" && renumberCount > 0;

  const pasteRows = pasteResult?.ok ? pasteResult.rows : [];
  const n = pasteRows.filter((row) => row.status === "new" || row.status === "change").length;
  const errorStatuses: PasteStatus[] = [
    "badFormat",
    "badCode",
    "duplicateStudent",
    "duplicateCode",
    "reserved",
    "takenByOther",
  ];
  const m = pasteRows.filter(
    (row) => row.status === "notInClass" || errorStatuses.includes(row.status),
  ).length;
  const assignLabel =
    m === 0
      ? t("teach.class.codes.assignButtonNoSkip", { n })
      : t("teach.class.codes.assignButton", { n, m });
  const summary = [
    {
      key: "summaryNew",
      tone: "success" as ChipTone,
      count: pasteRows.filter((row) => row.status === "new").length,
    },
    {
      key: "summaryChange",
      tone: "warning" as ChipTone,
      count: pasteRows.filter((row) => row.status === "change").length,
    },
    {
      key: "summarySame",
      tone: "neutral" as ChipTone,
      count: pasteRows.filter((row) => row.status === "same").length,
    },
    {
      key: "summaryNotInClass",
      tone: "info" as ChipTone,
      count: pasteRows.filter((row) => row.status === "notInClass").length,
    },
    {
      key: "summaryError",
      tone: "error" as ChipTone,
      count: pasteRows.filter(
        (row) => !["new", "change", "same", "notInClass"].includes(row.status),
      ).length,
    },
  ].filter((item) => item.count > 0);

  if (!open) return null;

  return (
    <ModernDialog
      open={open}
      onClose={close}
      showClose
      title={t("teach.class.codes.dialogTitle", { classTitle })}
      maxWidth="md"
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={close}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton
            onClick={tab === "generate" ? handleGenerate : handleAssign}
            startIcon={<CheckIcon size={18} />}
            loading={saving}
            disabled={!ctx || loading}
          >
            {tab === "generate"
              ? t("teach.class.codes.generateButton", { n: plan?.ok ? plan.rows.length : 0 })
              : assignLabel}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={2}>
        {conflict ? (
          <ModernAlert severity="error">{t("teach.class.codes.conflictReload")}</ModernAlert>
        ) : null}
        {loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
            <CircularProgress size={28} />
          </Box>
        ) : loadError ? (
          <ModernAlert severity="error">{t("teach.class.codes.errors.loadFailed")}</ModernAlert>
        ) : ctx ? (
          <>
            <ModernTabs<Tab>
              ariaLabel={t("teach.class.codes.dialogTitle", { classTitle })}
              value={tab}
              onChange={setTab}
              fullWidth
              items={[
                {
                  value: "generate",
                  label: t("teach.class.codes.tabGenerate"),
                  icon: <SparkleIcon size={16} />,
                },
                {
                  value: "paste",
                  label: t("teach.class.codes.tabPaste"),
                  icon: <ClipboardCheckIcon size={16} />,
                },
              ]}
            />
            {tab === "generate" ? (
              <Stack spacing={2}>
                <ModernTextField
                  id="student-code-pattern"
                  label={
                    <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
                      <span>{t("teach.class.codes.pattern")}</span>
                      <ModernHelpTooltip
                        title={
                          <Stack spacing={0.5}>
                            <span>{t("teach.class.codes.patternTip1")}</span>
                            <span>{t("teach.class.codes.patternTip2")}</span>
                            <span>12B2-## → 12B2-01, 12B2-02 … 12B2-99</span>
                            <span>HS### → HS001, HS002 … HS999</span>
                            <span>A1.# → A1.1, A1.2 … A1.9</span>
                          </Stack>
                        }
                      />
                    </Stack>
                  }
                  value={pattern}
                  onChange={(event) => setPattern(event.target.value)}
                  error={Boolean(patternError)}
                  helperText={patternHelper}
                  fullWidth
                />
                <ModernTextField
                  id="student-code-start"
                  type="number"
                  label={t("teach.class.codes.start")}
                  value={start}
                  onChange={(event) => setStart(event.target.value)}
                  error={Boolean(startError)}
                  helperText={
                    startError
                      ? t("teach.class.codes.errors.startInvalid")
                      : t("teach.class.codes.startHelp")
                  }
                  fullWidth
                />
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                    {t("teach.class.codes.orderLabel")}
                  </Typography>
                  <ModernTabs<"name" | "joined">
                    ariaLabel={t("teach.class.codes.orderLabel")}
                    value={order}
                    onChange={setOrder}
                    fullWidth
                    items={[
                      { value: "name", label: t("teach.class.codes.orderName") },
                      { value: "joined", label: t("teach.class.codes.orderJoined") },
                    ]}
                  />
                </Box>
                <FormControl>
                  <FormLabel id="student-code-scope-label">
                    {t("teach.class.codes.scopeLabel")}
                  </FormLabel>
                  <RadioGroup
                    aria-labelledby="student-code-scope-label"
                    value={scope}
                    onChange={(event) => setScope(event.target.value as "blank" | "all")}
                  >
                    <FormControlLabel
                      value="blank"
                      control={<Radio id="student-code-scope-blank" />}
                      label={t("teach.class.codes.scopeBlank", {
                        n: ctx.members.filter((member) => !member.code).length,
                      })}
                    />
                    <FormControlLabel
                      value="all"
                      control={<Radio id="student-code-scope-all" />}
                      label={t("teach.class.codes.scopeAll", { n: ctx.members.length })}
                    />
                  </RadioGroup>
                </FormControl>
                {showRenumber ? (
                  <ModernAlert severity="warning">
                    {t("teach.class.codes.renumberWarning", { n: renumberCount })}
                  </ModernAlert>
                ) : null}
                {plan?.ok && plan.rows.length > 0 ? (
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
                      {t("teach.class.codes.previewTitle")}
                    </Typography>
                    <Box
                      sx={{
                        border: "1px solid",
                        borderColor: "divider",
                        borderRadius: "var(--lh-radius-sm)",
                        maxHeight: 280,
                        overflow: "auto",
                      }}
                    >
                      <Table size="small" stickyHeader>
                        <TableHead>
                          <TableRow>
                            <TableCell>{t("teach.class.codes.colStudent")}</TableCell>
                            <TableCell>{t("teach.class.codes.colCurrent")}</TableCell>
                            <TableCell>{t("teach.class.codes.colNew")}</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {plan.rows.map((row) => (
                            <TableRow key={row.userId}>
                              <TableCell>{row.name}</TableCell>
                              <TableCell>{row.oldCode ?? "—"}</TableCell>
                              <TableCell sx={{ fontFamily: "var(--font-mono)" }}>
                                {row.newCode}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </Box>
                  </Box>
                ) : null}
              </Stack>
            ) : (
              <Stack spacing={2}>
                <ModernTextField
                  id="student-code-paste"
                  label={t("teach.class.codes.pasteLabel")}
                  value={pasteText}
                  onChange={(event) => setPasteText(event.target.value)}
                  multiline
                  minRows={6}
                  fullWidth
                  helperText={
                    pasteResult && !pasteResult.ok
                      ? t("teach.class.codes.errors.tooManyLines")
                      : t("teach.class.codes.pasteHelp")
                  }
                  error={Boolean(pasteResult && !pasteResult.ok)}
                  sx={{ "& textarea": { fontFamily: "var(--font-mono)" } }}
                />
                <ModernAlert severity="info">{t("teach.class.codes.pasteInfo")}</ModernAlert>
                {pasteRows.length > 0 ? (
                  <Box>
                    <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", mb: 1 }}>
                      {summary.map(({ key, tone, count }) => (
                        <ModernChip
                          key={key}
                          tone={tone}
                          label={t(`teach.class.codes.${key}`, { n: count })}
                        />
                      ))}
                    </Stack>
                    <Box
                      sx={{
                        border: "1px solid",
                        borderColor: "divider",
                        borderRadius: "var(--lh-radius-sm)",
                        maxHeight: 280,
                        overflow: "auto",
                      }}
                    >
                      <Table size="small" stickyHeader>
                        <TableHead>
                          <TableRow>
                            <TableCell>{t("teach.class.codes.colLine")}</TableCell>
                            <TableCell>{t("teach.class.codes.colEmail")}</TableCell>
                            <TableCell>{t("teach.class.codes.colNew")}</TableCell>
                            <TableCell>{t("teach.class.codes.colResult")}</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {pasteRows.map((row) => {
                            const member = row.userId
                              ? ctx.members.find((item) => item.userId === row.userId)
                              : undefined;
                            return (
                              <TableRow key={`${row.line}-${row.email}`}>
                                <TableCell>{row.line}</TableCell>
                                <TableCell>
                                  <Box component="span">{row.email}</Box>
                                  {member ? (
                                    <Typography
                                      variant="caption"
                                      color="text.secondary"
                                      component="div"
                                    >
                                      {member.name}
                                    </Typography>
                                  ) : null}
                                </TableCell>
                                <TableCell sx={{ fontFamily: "var(--font-mono)" }}>
                                  {row.code}
                                </TableCell>
                                <TableCell>
                                  <ModernChip
                                    tone={statusTone[row.status]}
                                    label={t(`teach.class.codes.status.${row.status}`, {
                                      line: row.refLine ?? "",
                                      name: row.ownerName ?? "",
                                      old: row.oldCode ?? "",
                                      code: row.code,
                                    })}
                                  />
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </Box>
                  </Box>
                ) : null}
              </Stack>
            )}
          </>
        ) : null}
      </Stack>
    </ModernDialog>
  );
}
