"use client";

import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import { IconButton, Menu, MenuItem, Tooltip } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * hls.js quality selector. Lists each rendition height plus "Auto" (ABR). Reads
 * `hls.levels` after the manifest parses and drives `hls.currentLevel`
 * (-1 = auto). Renders nothing until at least two renditions exist.
 */
export default function QualityMenu({ hls }: { hls: import("hls.js").default | null }) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const [current, setCurrent] = useState(-1);

  useEffect(() => {
    if (!hls) return;
    const sync = () => {
      setLevels(hls.levels.map((l) => l.height));
      setCurrent(hls.autoLevelEnabled ? -1 : hls.currentLevel);
    };
    // hls.js constants are on the instance's constructor, and the event-name
    // string type is only known to the real (dynamically-imported) module —
    // so the emitter methods are typed loosely here rather than pulling in
    // the concrete hls.js types (would defeat the dynamic import elsewhere).
    const Events = (hls.constructor as unknown as { Events: Record<string, string> }).Events;
    const emitter = hls as unknown as {
      on: (event: string, cb: () => void) => void;
      off: (event: string, cb: () => void) => void;
    };
    emitter.on(Events.MANIFEST_PARSED, sync);
    emitter.on(Events.LEVEL_SWITCHED, sync);
    sync();
    return () => {
      emitter.off(Events.MANIFEST_PARSED, sync);
      emitter.off(Events.LEVEL_SWITCHED, sync);
    };
  }, [hls]);

  if (!hls || levels.length < 2) return null;

  const pick = (idx: number) => {
    hls.currentLevel = idx; // -1 = auto
    setCurrent(idx);
    setAnchor(null);
  };

  return (
    <>
      <Tooltip title={t("courses.player.quality")}>
        <IconButton
          size="small"
          onClick={(e) => setAnchor(e.currentTarget)}
          aria-label={t("courses.player.quality")}
        >
          <SettingsOutlinedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        <MenuItem selected={current === -1} onClick={() => pick(-1)}>
          {t("courses.player.qualityAuto")}
        </MenuItem>
        {levels.map((h, i) => (
          <MenuItem key={i} selected={current === i} onClick={() => pick(i)}>
            {h}p
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
