"use client";

import { Box, Typography } from "@mui/material";

/**
 * INTERIM reading renderer (Phase 3). Renders a minimal block document
 * ({ blocks: [{ type, text, level }] }). The real block schema + a shared
 * editor/player renderer arrive with the WYSIWYG editor in Phase 4, which
 * replaces this. Until then most reading lessons are empty.
 */

interface Block {
  type?: string;
  text?: string;
  level?: number;
}

function extractBlocks(content: unknown): Block[] {
  if (content && typeof content === "object" && Array.isArray((content as { blocks?: unknown }).blocks)) {
    return (content as { blocks: Block[] }).blocks;
  }
  return [];
}

export default function ReadingView({ content }: { content: unknown }) {
  const blocks = extractBlocks(content);

  if (blocks.length === 0) {
    return (
      <Box sx={{ py: 6, textAlign: "center" }}>
        <Typography variant="body2" color="text.secondary">
          Nội dung bài đọc sẽ được biên soạn trong trình soạn thảo (sắp ra mắt).
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 720 }}>
      {blocks.map((block, i) => {
        if (block.type === "heading") {
          const variant = block.level === 1 ? "h2" : block.level === 2 ? "h3" : "h4";
          return (
            <Typography key={i} variant={variant} sx={{ mt: 3, mb: 1 }}>
              {block.text}
            </Typography>
          );
        }
        return (
          <Typography key={i} variant="body1" sx={{ mb: 2 }}>
            {block.text}
          </Typography>
        );
      })}
    </Box>
  );
}
