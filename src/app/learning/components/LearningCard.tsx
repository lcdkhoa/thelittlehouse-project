"use client";

import { AccessTime, Favorite, FavoriteBorder, Share } from "@mui/icons-material";
import { Box, Card, CardMedia, Chip, Tooltip, Typography, useTheme } from "@mui/material";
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
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function LearningCard({ onShare, ...blog }: Props) {
  const theme = useTheme();
  const { toggle, isFavorite } = useFavorites("learning");
  const [isHovered, setIsHovered] = useState(false);
  const favorited = isFavorite(blog.slug);
  const isDark = theme.palette.mode === "dark";

  return (
    <Card
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      component={Link}
      href={blog.slug}
      sx={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        borderRadius: "16px",
        overflow: "hidden",
        textDecoration: "none",
        background: isDark
          ? "linear-gradient(145deg, #161B22 0%, #1a2030 100%)"
          : "linear-gradient(145deg, #FAFBFF 0%, #F0F4FF 100%)",
        border: `1px solid ${isDark ? "#30363D" : "#DDE4F5"}`,
        boxShadow: isDark ? "0 2px 12px rgba(0,0,0,0.25)" : "0 2px 12px rgba(79,70,229,0.07)",
        transition: "all 0.28s cubic-bezier(0.4, 0, 0.2, 1)",
        position: "relative",
        // Top accent (Indigo theme)
        "&::before": {
          content: '""',
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: isHovered ? 4 : 3,
          background: isDark
            ? "linear-gradient(90deg, #A5B4FC 0%, #6366F1 100%)"
            : "linear-gradient(90deg, #4F46E5 0%, #4338CA 100%)",
          zIndex: 2,
          transition: "height 0.25s ease",
        },
        "&:hover": {
          transform: "translateY(-3px)",
          boxShadow: isDark ? "0 12px 32px rgba(0,0,0,0.50)" : "0 8px 28px rgba(79,70,229,0.16)",
          border: `1px solid ${isDark ? "#6366F1" : "#4F46E5"}40`,
        },
      }}
    >
      {/* ─── Cover image ─── */}
      <Box sx={{ position: "relative", height: 180, overflow: "hidden" }}>
        <CardMedia
          component="img"
          image={blog.coverImage}
          alt={blog.title}
          sx={{
            objectFit: "cover",
            width: "100%",
            height: "100%",
            transition: "transform 0.5s cubic-bezier(0.4, 0, 0.2, 1)",
            transform: isHovered ? "scale(1.06)" : "scale(1)",
          }}
        />

        {/* Category badge — top-left of image */}
        {blog.category && (
          <Box sx={{ position: "absolute", top: 10, left: 10, zIndex: 3 }}>
            <Chip
              label={blog.category}
              size="small"
              sx={{
                backgroundColor: isDark ? "rgba(99,102,241,0.8)" : "rgba(79,70,229,0.8)",
                backdropFilter: "blur(8px)",
                color: "#fff",
                fontWeight: 600,
                fontSize: "0.7rem",
                height: 22,
                "& .MuiChip-label": { px: 1 },
              }}
            />
          </Box>
        )}

        {/* Action buttons — top-right of image, visible on hover */}
        <Box
          sx={{
            position: "absolute",
            top: 10,
            right: 10,
            zIndex: 3,
            display: "flex",
            gap: 0.5,
            opacity: isHovered || favorited ? 1 : 0,
            transition: "opacity 0.2s ease",
          }}
        >
          <Tooltip title={favorited ? "Remove from favorites" : "Add to favorites"}>
            <span>
              <IconButtonWrapper
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  toggle(blog.slug);
                }}
                sx={{
                  backgroundColor: "rgba(255,255,255,0.85)",
                  backdropFilter: "blur(6px)",
                  width: 32,
                  height: 32,
                  "&:hover": { backgroundColor: "rgba(255,255,255,0.95)" },
                }}
              >
                {favorited ? (
                  <Favorite sx={{ fontSize: 15, color: "#E53935" }} />
                ) : (
                  <FavoriteBorder sx={{ fontSize: 15, color: "#555" }} />
                )}
              </IconButtonWrapper>
            </span>
          </Tooltip>

          <Tooltip title="Share">
            <span>
              <IconButtonWrapper
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onShare?.(blog.slug);
                }}
                sx={{
                  backgroundColor: "rgba(255,255,255,0.85)",
                  backdropFilter: "blur(6px)",
                  width: 32,
                  height: 32,
                  "&:hover": { backgroundColor: "rgba(255,255,255,0.95)" },
                }}
              >
                <Share sx={{ fontSize: 15, color: "#555" }} />
              </IconButtonWrapper>
            </span>
          </Tooltip>
        </Box>
      </Box>

      {/* ─── Content ─── */}
      <Box
        sx={{
          p: 2.5,
          display: "flex",
          flexDirection: "column",
          flex: 1,
          gap: 1,
        }}
      >
        {/* Meta row: date + read time */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography
            variant="caption"
            sx={{ color: theme.palette.text.secondary, fontSize: "0.75rem" }}
          >
            {formatDate(blog.date)}
          </Typography>
          {blog.readTime && (
            <>
              <Box
                sx={{
                  width: 3,
                  height: 3,
                  borderRadius: "50%",
                  backgroundColor: theme.palette.text.secondary,
                  opacity: 0.4,
                }}
              />
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.3 }}>
                <AccessTime
                  sx={{
                    fontSize: 11,
                    color: theme.palette.text.secondary,
                    opacity: 0.7,
                  }}
                />
                <Typography
                  variant="caption"
                  sx={{
                    color: theme.palette.text.secondary,
                    fontSize: "0.75rem",
                  }}
                >
                  {blog.readTime} min read
                </Typography>
              </Box>
            </>
          )}
        </Box>

        {/* Title */}
        <Typography
          variant="subtitle1"
          component="h3"
          sx={{
            fontWeight: 700,
            fontSize: "0.95rem",
            lineHeight: 1.4,
            color: theme.palette.text.primary,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {blog.title}
        </Typography>

        {/* Excerpt */}
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            fontSize: "0.84rem",
            lineHeight: 1.6,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            flex: 1,
          }}
        >
          {blog.excerpt}
        </Typography>

        {/* Tags */}
        {blog.tags && blog.tags.length > 0 && (
          <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap", mt: "auto" }}>
            {blog.tags.slice(0, 3).map((tag) => (
              <Chip
                key={tag}
                label={`#${tag}`}
                size="small"
                onClick={(e) => e.preventDefault()}
                sx={{
                  fontSize: "0.68rem",
                  height: 20,
                  borderRadius: "6px",
                  borderColor: isDark ? "#30363D" : "#DDE4F5",
                  color: theme.palette.text.secondary,
                  backgroundColor: "transparent",
                  border: `1px solid ${isDark ? "#30363D" : "#DDE4F5"}`,
                  "& .MuiChip-label": { px: 0.8 },
                }}
              />
            ))}
            {blog.tags.length > 3 && (
              <Typography
                variant="caption"
                sx={{
                  color: theme.palette.text.secondary,
                  alignSelf: "center",
                }}
              >
                +{blog.tags.length - 3}
              </Typography>
            )}
          </Box>
        )}
      </Box>
    </Card>
  );
}
