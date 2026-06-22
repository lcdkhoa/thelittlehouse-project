"use client";

import { Box, CircularProgress, Container, Tooltip } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { GA4Event } from "@/components/Analytic/types";
import { logGA4Event } from "@/components/Analytic/utils";
import IconButtonWrapper from "@/components/Buttons/IconButton";
import LearningCard from "./components/LearningCard";
import FeaturedLearningCard from "./components/FeaturedLearningCard";
import EmptyState from "@/components/EmptyState/EmptyState";
import PageHero from "@/components/PageHero/PageHero";
import SearchFilterBar from "@/components/SearchAndFilter/SearchFilterBar";
import type { FilterOption } from "@/components/SearchAndFilter/SearchFilterBar";
import { useContentList } from "@/hooks/useContentList";
import { useFavorites } from "@/hooks/useFavorites";
import type { LearningCardProps } from "@/types/card.types";

export default function LearningPage() {
  const [activeTab, setActiveTab] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const { favorites } = useFavorites("learning");
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load learning cards from the API (DB-backed).
  const { data: LearningCardList, loading } = useContentList<LearningCardProps>("/api/learning");

  // Derive tag filter options from the loaded data.
  const TAG_FILTERS: FilterOption[] = useMemo(
    () =>
      [...new Set(LearningCardList.flatMap((b) => b.tags ?? []))].map((tag) => ({
        label: tag,
        value: tag,
        count: LearningCardList.filter((b) => b.tags?.includes(tag)).length,
      })),
    [LearningCardList],
  );

  const handleTabChange = (_: React.SyntheticEvent, val: number) => {
    setActiveTab(val);
    setSearchQuery("");
    setActiveTags([]);
    logGA4Event(GA4Event.TAB_CHANGE, {
      page: "learning",
      tab: val === 0 ? "all_posts" : "favorites",
    });
  };

  const handleTagToggle = (tag: string) => {
    const isRemoving = activeTags.includes(tag);
    setActiveTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
    logGA4Event(GA4Event.FILTER_TOGGLE, {
      page: "learning",
      filter_type: "tag",
      value: tag,
      action: isRemoving ? "remove" : "add",
    });
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchQuery(value);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (value.trim()) {
      searchTimerRef.current = setTimeout(() => {
        logGA4Event(GA4Event.SEARCH, { page: "learning" });
      }, 800);
    }
  };

  // ─── Filter chain ─────────────────────────────────────────────────────────
  // 1. Tab: All vs Favorites
  const tabFiltered =
    activeTab === 0 ? LearningCardList : LearningCardList.filter((b) => favorites.includes(b.slug));

  // 2. Search
  const searchFiltered = tabFiltered.filter((post) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      post.title.toLowerCase().includes(q) ||
      post.excerpt.toLowerCase().includes(q) ||
      (post.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
      (post.category?.toLowerCase().includes(q) ?? false)
    );
  });

  // 3. Tag filter
  const filtered =
    activeTags.length === 0
      ? searchFiltered
      : searchFiltered.filter((post) => activeTags.every((tag) => post.tags?.includes(tag)));

  // ─── Separate featured posts ──────────────────────────────────────────────
  const featuredPosts = filtered.filter((p) => p.featured);
  const regularPosts = filtered.filter((p) => !p.featured);

  const handleShare = (slug: string) => {
    const url = `${window.location.origin}${slug}`;
    navigator.clipboard.writeText(url).catch(() => {});
    logGA4Event(GA4Event.LEARNING_SHARE_COPY, { slug });
    // TODO: show toast notification
  };

  return (
    <Box sx={{ width: "100%" }}>
      <Container sx={{ width: "100%", maxWidth: "1100px !important", pb: 6 }}>
        {/* ─── Hero ─── */}
        <PageHero
          title="Notes & Deep Dives"
          subtitle="Reflections, insights, and summaries on tech stacks, code structures, and architecture."
        />

        {/* ─── Create new ─── */}
        {LearningCardList.length > 0 && (
          <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 1 }}>
            <Tooltip title="Tạo bài viết mới">
              <Link href="/learning/create" aria-label="Create new article">
                <IconButtonWrapper>
                  <AddIcon sx={{ color: "primary.main" }} />
                </IconButtonWrapper>
              </Link>
            </Tooltip>
          </Box>
        )}

        {/* ─── Search / Filter bar ─── */}
        <SearchFilterBar
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          searchPlaceholder="Search notes..."
          tabs={[
            { label: "All Notes", count: LearningCardList.length },
            {
              label: "Favorites",
              count: favorites.length,
              badgeColor: "error",
            },
          ]}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          filters={TAG_FILTERS}
          activeFilters={activeTags}
          onFilterToggle={handleTagToggle}
        />

        {/* ─── Loading ─── */}
        {loading && (
          <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
            <CircularProgress size={36} thickness={4} />
          </Box>
        )}

        {/* ─── Empty state ─── */}
        {!loading && filtered.length === 0 && (
          <EmptyState
            variant={
              searchQuery.trim() ? "no-results" : activeTab === 1 ? "empty-favorites" : "generic"
            }
            searchQuery={searchQuery}
            action={
              searchQuery.trim() || activeTags.length > 0
                ? {
                    label: "Clear filters",
                    onClick: () => {
                      setSearchQuery("");
                      setActiveTags([]);
                      logGA4Event(GA4Event.CLEAR_FILTERS, { page: "learning" });
                    },
                  }
                : LearningCardList.length === 0
                  ? {
                      label: "Tạo bài viết mới",
                      href: "/learning/create",
                      isCircular: true,
                    }
                  : undefined
            }
          />
        )}

        {/* ─── Featured posts ─── */}
        {featuredPosts.map((post) => (
          <FeaturedLearningCard key={post.id} {...post} onShare={handleShare} />
        ))}

        {/* ─── Regular posts grid ─── */}
        {regularPosts.length > 0 && (
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                sm: "repeat(2, 1fr)",
                lg: "repeat(2, minmax(0, 500px))",
              },
              gap: { xs: 2, md: 3 },
              justifyContent: "center",
              px: { xs: 1, md: 0 },
            }}
          >
            {regularPosts.map((post) => (
              <LearningCard key={post.id} {...post} onShare={handleShare} />
            ))}
          </Box>
        )}
      </Container>
    </Box>
  );
}
