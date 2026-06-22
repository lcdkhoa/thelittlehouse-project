"use client";

import {
  Box,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import type { LearningPost } from "@/utils/get-learning-post";
import { resolveLocale } from "@/utils/resolve-locale";

interface LearningFiltersProps {
  posts: LearningPost[];
  onFilterChange: (filteredPosts: LearningPost[]) => void;
}

export default function LearningFilters({ posts, onFilterChange }: LearningFiltersProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<"date" | "title">("date");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Get all tags from posts
  const allTags = Array.from(new Set(posts.flatMap((post) => post.tags || [])));

  // Handle search and filtering
  const handleFilterChange = () => {
    let filtered = [...posts];

    // Search by title and content
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (post) =>
          resolveLocale(post.title).toLowerCase().includes(query) ||
          resolveLocale(post.excerpt).toLowerCase().includes(query),
      );
    }

    // Filter by tags
    if (selectedTags.length > 0) {
      filtered = filtered.filter((post) => selectedTags.every((tag) => post.tags?.includes(tag)));
    }

    // Sort
    filtered.sort((a, b) => {
      if (sortBy === "date") {
        const dateA = new Date(a.date).getTime();
        const dateB = new Date(b.date).getTime();
        return sortOrder === "asc" ? dateA - dateB : dateB - dateA;
      } else {
        return sortOrder === "asc"
          ? resolveLocale(a.title).localeCompare(resolveLocale(b.title))
          : resolveLocale(b.title).localeCompare(resolveLocale(a.title));
      }
    });

    onFilterChange(filtered);
  };

  return (
    <Box sx={{ mb: 4 }}>
      <Stack spacing={2}>
        <TextField
          fullWidth
          label="Search"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            handleFilterChange();
          }}
        />

        <Box>
          <FormControl fullWidth sx={{ mb: 2 }}>
            <InputLabel>Sort By</InputLabel>
            <Select
              value={sortBy}
              label="Sort By"
              onChange={(e) => {
                setSortBy(e.target.value as "date" | "title");
                handleFilterChange();
              }}
            >
              <MenuItem value="date">Publish Date</MenuItem>
              <MenuItem value="title">Title</MenuItem>
            </Select>
          </FormControl>

          <FormControl fullWidth>
            <InputLabel>Order</InputLabel>
            <Select
              value={sortOrder}
              label="Order"
              onChange={(e) => {
                setSortOrder(e.target.value as "asc" | "desc");
                handleFilterChange();
              }}
            >
              <MenuItem value="asc">Ascending</MenuItem>
              <MenuItem value="desc">Descending</MenuItem>
            </Select>
          </FormControl>
        </Box>

        <Box>
          <Typography variant="subtitle2" gutterBottom>
            Tags:
          </Typography>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
            {allTags.map((tag) => (
              <Chip
                key={tag}
                label={tag}
                onClick={() => {
                  setSelectedTags((prev) =>
                    prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
                  );
                  handleFilterChange();
                }}
                color={selectedTags.includes(tag) ? "primary" : "default"}
                sx={{ m: 0.5 }}
              />
            ))}
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
}
