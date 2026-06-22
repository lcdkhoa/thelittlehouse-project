"use client";

import { AccessTime, ArrowForward, Favorite, FavoriteBorder, Share } from "@mui/icons-material";
import { Box, Button, CardMedia, Chip, Tooltip, Typography, useTheme } from "@mui/material";
import Link from "next/link";
import { useState } from "react";
import IconButtonWrapper from "@/components/Buttons/IconButton";
import { useFavorites } from "@/hooks/useFavorites";
import type { LearningCardProps } from "@/types/card.types";

interface Props extends LearningCardProps {
  onShare?: (slug: string) => void;
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export default function FeaturedLearningCard({ onShare, ...blog }: Props) {
  const theme = useTheme();
  const { toggle, isFavorite } = useFavorites("learning");
  const [isHovered, setIsHovered] = useState(false);
  const favorited = isFavorite(blog.slug);
  const isDark = theme.palette.mode === "dark";

  return (
    <Box
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      sx={{
        mb: 4,
        borderRadius: "20px",
        overflow: "hidden",
        border: `1px solid ${isDark ? "#30363D" : "#DDE4F5"}`,
        background: isDark
          ? "linear-gradient(135deg, #161B22 0%, #1a2030 100%)"
          : "linear-gradient(135deg, #F0F4FF 0%, #FAFBFF 100%)",
        boxShadow: isDark ? "0 4px 24px rgba(0,0,0,0.35)" : "0 4px 24px rgba(79,70,229,0.10)",
        transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
        position: "relative",
        // Accent top border (Indigo theme)
        "&::before": {
          content: '""',
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 4,
          background: isDark
            ? "linear-gradient(90deg, #A5B4FC 0%, #6366F1 100%)"
            : "linear-gradient(90deg, #4F46E5 0%, #4338CA 100%)",
          zIndex: 2,
          boxShadow: isHovered
            ? `0 0 16px ${isDark ? "#6366F1" : "#4F46E5"}60`
            : "none",
          transition: "box-shadow 0.3s ease",
        },
        "&:hover": {
          boxShadow: isDark ? "0 16px 48px rgba(0,0,0,0.55)" : "0 12px 40px rgba(79,70,229,0.18)",
          border: `1px solid ${isDark ? "#6366F1" : "#4F46E5"}50`,
        },
        display: { xs: "block", md: "flex" },
        flexDirection: "row",
      }}
    >
      {/* ─── Cover image (left / top) ─── */}
      <Box
        sx={{
          position: "relative",
          width: { xs: "100%", md: "46%" },
          height: { xs: 240, md: "auto" },
          minHeight: { md: 320 },
          flexShrink: 0,
          overflow: "hidden",
        }}
      >
        <CardMedia
          component="img"
          image={blog.coverImage}
          alt={blog.title}
          sx={{
            objectFit: "cover",
            width: "100%",
            height: "100%",
            transition: "transform 0.55s cubic-bezier(0.4, 0, 0.2, 1)",
            transform: isHovered ? "scale(1.05)" : "scale(1)",
          }}
        />

        {/* Gradient overlay on image */}
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            background: isDark
              ? "linear-gradient(180deg, transparent 50%, rgba(13,17,23,0.6) 100%)"
              : "linear-gradient(180deg, transparent 50%, rgba(0,0,0,0.18) 100%)",
          }}
        />

        {/* FEATURED badge */}
        <Box
          sx={{
            position: "absolute",
            top: 16,
            left: 16,
            zIndex: 3,
            px: 1.2,
            py: 0.35,
            borderRadius: "8px",
            background: isDark
              ? "linear-gradient(90deg, #A5B4FC 0%, #6366F1 100%)"
              : "linear-gradient(90deg, #4F46E5 0%, #4338CA 100%)",
            color: isDark ? "#0D1117" : "#fff",
            fontSize: "0.65rem",
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          ✦ Featured
        </Box>
      </Box>

      {/* ─── Content (right / bottom) ─── */}
      <Box
        sx={{
          p: { xs: 3, md: 4 },
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          flex: 1,
          gap: 1.5,
        }}
      >
        {/* Top meta */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.5,
            flexWrap: "wrap",
          }}
        >
          {blog.category && (
            <Chip
              label={blog.category}
              size="small"
              sx={{
                fontSize: "0.72rem",
                fontWeight: 600,
                height: 22,
                backgroundColor: isDark ? "rgba(165,180,252,0.15)" : "rgba(79,70,229,0.15)",
                color: isDark ? "#A5B4FC" : "#4F46E5",
                border: `1px solid ${isDark ? "#6366F1" : "#4F46E5"}30`,
                "& .MuiChip-label": { px: 1 },
              }}
            />
          )}
          <Typography
            variant="caption"
            sx={{ color: theme.palette.text.secondary, fontSize: "0.78rem" }}
          >
            {formatDate(blog.date)}
          </Typography>
          {blog.readTime && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.4 }}>
              <AccessTime
                sx={{
                  fontSize: 12,
                  color: theme.palette.text.secondary,
                  opacity: 0.7,
                }}
              />
              <Typography
                variant="caption"
                sx={{
                  color: theme.palette.text.secondary,
                  fontSize: "0.78rem",
                }}
              >
                {blog.readTime} min read
              </Typography>
            </Box>
          )}
        </Box>

        {/* Title */}
        <Typography
          variant="h5"
          component="h2"
          sx={{
            fontWeight: 700,
            lineHeight: 1.35,
            color: theme.palette.text.primary,
            letterSpacing: "-0.01em",
          }}
        >
          {blog.title}
        </Typography>

        {/* Excerpt */}
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            lineHeight: 1.7,
            fontSize: "0.9rem",
            display: "-webkit-box",
            WebkitLineClamp: 3,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {blog.excerpt}
        </Typography>

        {/* Tags */}
        {blog.tags && blog.tags.length > 0 && (
          <Box sx={{ display: "flex", gap: 0.6, flexWrap: "wrap" }}>
            {blog.tags.slice(0, 4).map((tag) => (
              <Chip
                key={tag}
                label={`#${tag}`}
                size="small"
                sx={{
                  fontSize: "0.7rem",
                  height: 22,
                  borderRadius: "6px",
                  color: theme.palette.text.secondary,
                  backgroundColor: "transparent",
                  border: `1px solid ${isDark ? "#30363D" : "#DDE4F5"}`,
                  "& .MuiChip-label": { px: 0.8 },
                }}
              />
            ))}
          </Box>
        )}

        {/* Actions */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mt: 1 }}>
          <Button
            component={Link}
            href={blog.slug}
            variant="contained"
            endIcon={<ArrowForward sx={{ fontSize: 15 }} />}
            sx={{
              borderRadius: "10px",
              textTransform: "none",
              fontWeight: 600,
              fontSize: "0.875rem",
              px: 2.5,
              py: 1,
              background: isDark
                ? "linear-gradient(90deg, #A5B4FC 0%, #6366F1 100%)"
                : "linear-gradient(90deg, #4F46E5 0%, #4338CA 100%)",
              color: isDark ? "#0D1117" : "#fff",
              boxShadow: isDark
                ? "0 4px 16px rgba(99,102,241,0.3)"
                : "0 4px 16px rgba(79,70,229,0.3)",
              "&:hover": {
                boxShadow: isDark
                  ? "0 6px 20px rgba(99,102,241,0.5)"
                  : "0 6px 20px rgba(79,70,229,0.5)",
              },
            }}
          >
            Read article
          </Button>

          <Tooltip title={favorited ? "Remove from favorites" : "Save"}>
            <span>
              <IconButtonWrapper
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(blog.slug);
                }}
                sx={{
                  border: `1px solid ${isDark ? "#30363D" : "#DDE4F5"}`,
                  width: 38,
                  height: 38,
                  "&:hover": { borderColor: "#E53935" },
                }}
              >
                {favorited ? (
                  <Favorite sx={{ fontSize: 17, color: "#E53935" }} />
                ) : (
                  <FavoriteBorder sx={{ fontSize: 17 }} />
                )}
              </IconButtonWrapper>
            </span>
          </Tooltip>

          <Tooltip title="Share">
            <span>
              <IconButtonWrapper
                onClick={() => onShare?.(blog.slug)}
                sx={{
                  border: `1px solid ${isDark ? "#30363D" : "#DDE4F5"}`,
                  width: 38,
                  height: 38,
                }}
              >
                <Share sx={{ fontSize: 17 }} />
              </IconButtonWrapper>
            </span>
          </Tooltip>
        </Box>

        {blog.author && (
          <Typography variant="caption" sx={{ color: theme.palette.text.secondary, mt: -0.5 }}>
            By {blog.author}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
